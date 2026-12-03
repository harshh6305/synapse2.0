import { NodeState } from '@prisma/client'
import { ConsistentHashRing } from '../../algorithms/consistentHashRing.js'
import {
  IntelligentLoadBalancer,
  type LoadBalancingAlgorithm,
  type NodeMetricsCandidate,
} from '../../algorithms/loadBalancer.js'
import { env } from '../../config/env.js'
import { logger } from '../../config/logger.js'
import { activeStorageNodesGauge, storedChunksGauge } from '../../config/metrics.js'
import { prisma } from '../../config/prisma.js'
import { AppError } from '../../utils/response.js'
import { storageNodeClient } from './nodeClient.js'

export class DistributedCoordinatorService {
  public readonly hashRing = new ConsistentHashRing(env.VIRTUAL_NODES)
  public readonly loadBalancer = new IntelligentLoadBalancer()
  private heartbeatTimer: NodeJS.Timeout | null = null
  private eventEmitter: ((event: string, payload: unknown) => void) | null = null

  public setEventEmitter(fn: (event: string, payload: unknown) => void) {
    this.eventEmitter = fn
  }

  private emit(event: string, payload: unknown) {
    if (this.eventEmitter) this.eventEmitter(event, payload)
  }

  public async syncRingFromDatabase(): Promise<NodeMetricsCandidate[]> {
    const nodes = await prisma.storageNode.findMany({ orderBy: { id: 'asc' } })
    this.hashRing.clear()
    const candidates: NodeMetricsCandidate[] = []

    for (const n of nodes) {
      if (n.status === 'ONLINE' || n.status === 'DEGRADED') {
        this.hashRing.addNode({
          id: n.id,
          virtualNodes: n.virtualNodes,
          status: n.status,
          availableStorageBytes: n.totalStorageBytes - n.usedStorageBytes,
        })
      }
      candidates.push({
        id: n.id,
        status: n.status,
        totalStorageBytes: Number(n.totalStorageBytes),
        usedStorageBytes: Number(n.usedStorageBytes),
        cpuUsagePercent: n.cpuUsagePercent,
        latencyMs: n.latencyMs,
        activeConnections: n.activeConnections,
        weight: n.weight,
      })
    }

    const onlineCount = nodes.filter((n) => n.status === 'ONLINE' || n.status === 'DEGRADED').length
    activeStorageNodesGauge.set(onlineCount)
    return candidates
  }

  public async getLoadBalancingAlgorithm(): Promise<LoadBalancingAlgorithm> {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: 'load_balancing_algorithm' },
    })
    return (setting?.value as LoadBalancingAlgorithm) || 'RESOURCE_BASED'
  }

  public async setLoadBalancingAlgorithm(algo: LoadBalancingAlgorithm): Promise<void> {
    await prisma.systemSetting.upsert({
      where: { key: 'load_balancing_algorithm' },
      update: { value: algo },
      create: { key: 'load_balancing_algorithm', value: algo },
    })
  }

  public async recordHeartbeat(input: {
    nodeId: string
    endpointUrl?: string
    port?: number
    status: string
    cpuUsage: number
    memoryUsage: number
    availableStorage: number
    usedStorage?: number
    totalStorage?: number
    storedChunks?: number
    activeConnections: number
    latency: number
  }) {
    const existing = await prisma.storageNode.findUnique({ where: { id: input.nodeId } })
    const mappedStatus: NodeState =
      input.status === 'draining'
        ? 'DRAINING'
        : input.cpuUsage > 90
          ? 'DEGRADED'
          : 'ONLINE'

    const totalBytes = BigInt(input.totalStorage ?? (existing ? Number(existing.totalStorageBytes) : 10737418240))
    const usedBytes = BigInt(
      input.usedStorage ?? Math.max(0, Number(totalBytes) - input.availableStorage)
    )

    const wasOffline = existing?.status === 'OFFLINE' || existing?.status === 'SUSPECTED'

    const node = await prisma.storageNode.upsert({
      where: { id: input.nodeId },
      update: {
        status: mappedStatus,
        cpuUsagePercent: input.cpuUsage,
        memoryUsagePercent: input.memoryUsage,
        usedStorageBytes: usedBytes,
        totalStorageBytes: totalBytes,
        activeConnections: input.activeConnections,
        latencyMs: input.latency,
        lastHeartbeatAt: new Date(),
        ...(input.endpointUrl ? { endpointUrl: input.endpointUrl } : {}),
      },
      create: {
        id: input.nodeId,
        name: input.nodeId,
        endpointUrl: input.endpointUrl || `http://localhost:${input.port || 5001}`,
        ipAddress: '127.0.0.1',
        port: input.port || 5001,
        status: mappedStatus,
        cpuUsagePercent: input.cpuUsage,
        memoryUsagePercent: input.memoryUsage,
        usedStorageBytes: usedBytes,
        totalStorageBytes: totalBytes,
        activeConnections: input.activeConnections,
        latencyMs: input.latency,
        lastHeartbeatAt: new Date(),
      },
    })

    await prisma.nodeHeartbeat.create({
      data: {
        nodeId: node.id,
        status: mappedStatus,
        cpuUsage: input.cpuUsage,
        memoryUsage: input.memoryUsage,
        availableStorageBytes: BigInt(Math.max(0, input.availableStorage)),
        activeConnections: input.activeConnections,
        latencyMs: input.latency,
      },
    })

    if (wasOffline) {
      await this.reconcileReintegratedNode(node.id)
      this.emit('node:online', { nodeId: node.id, status: mappedStatus })
    }

    this.emit('node:heartbeat', {
      nodeId: node.id,
      status: mappedStatus,
      cpuUsage: input.cpuUsage,
      memoryUsage: input.memoryUsage,
      latencyMs: input.latency,
      timestamp: new Date().toISOString(),
    })

    await this.syncRingFromDatabase()
    return node
  }

  /**
   * Node Reintegration (Section 10.3):
   * Verifies local inventory on returning node, removes stale/orphaned replicas, reconciles valid replicas.
   */
  public async reconcileReintegratedNode(nodeId: string) {
    const node = await prisma.storageNode.findUnique({ where: { id: nodeId } })
    if (!node) return

    try {
      const localChunks = await storageNodeClient.listChunks(node.endpointUrl)
      const knownReplicas = await prisma.chunkReplica.findMany({
        where: { nodeId },
        include: { chunk: true },
      })
      const knownSet = new Set(knownReplicas.map((r) => r.chunkId))

      for (const local of localChunks) {
        if (!knownSet.has(local.chunkId)) {
          await storageNodeClient.deleteChunk(node.endpointUrl, local.chunkId).catch(() => {})
        }
      }

      for (const rep of knownReplicas) {
        try {
          await storageNodeClient.verifyChunk(node.endpointUrl, rep.chunkId)
          await prisma.chunkReplica.update({
            where: { id: rep.id },
            data: { verified: true, corrupted: false, lastVerifiedAt: new Date() },
          })
        } catch {
          await prisma.chunkReplica.update({
            where: { id: rep.id },
            data: { verified: false, corrupted: true },
          })
        }
      }
      logger.info('Reintegrated storage node reconciled', { nodeId, localCount: localChunks.length })
    } catch (err) {
      logger.warn('Node reintegration reconciliation deferred', {
        nodeId,
        error: err instanceof Error ? err.message : 'unknown',
      })
    }
  }

  /**
   * Heartbeat Monitor (Section 10.1 & 10.2):
   * Detects missed heartbeats (> NODE_TIMEOUT_MS, default 15s) and triggers automatic recovery.
   */
  public startHeartbeatMonitor() {
    if (this.heartbeatTimer) return
    this.heartbeatTimer = setInterval(() => {
      void this.checkNodeTimeouts()
    }, Math.max(3000, env.HEARTBEAT_INTERVAL_MS))
  }

  public stopHeartbeatMonitor() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }

  public async checkNodeTimeouts() {
    try {
      const threshold = new Date(Date.now() - env.NODE_TIMEOUT_MS)
      const staleNodes = await prisma.storageNode.findMany({
        where: {
          status: { in: ['ONLINE', 'DEGRADED'] },
          lastHeartbeatAt: { lt: threshold },
        },
      })

      for (const stale of staleNodes) {
        await prisma.storageNode.update({
          where: { id: stale.id },
          data: { status: 'OFFLINE' },
        })
        this.emit('node:offline', { nodeId: stale.id, detectedAt: new Date().toISOString() })
        logger.warn('Node missed heartbeat timeout, marked OFFLINE', { nodeId: stale.id })
        await this.triggerAutomaticRecovery(stale.id, false)
      }
    } catch (err) {
      logger.warn('Heartbeat timeout check skipped', {
        error: err instanceof Error ? err.message : 'unknown',
      })
    }
  }

  /**
   * Distributes an encrypted/compressed chunk to `targetReplicationFactor` DISTINCT storage nodes.
   * Never silently reduces replication factor.
   */
  public async distributeChunkToNodes(
    chunkId: string,
    payload: Buffer,
    targetReplicationFactor: number
  ): Promise<{ primaryNodeId: string; replicaNodeIds: string[] }> {
    const candidates = await this.syncRingFromDatabase()
    const algo = await this.getLoadBalancingAlgorithm()
    const { selectedIds } = this.loadBalancer.selectNodes(
      algo,
      candidates,
      targetReplicationFactor,
      chunkId,
      this.hashRing,
      payload.length
    )

    if (selectedIds.length < targetReplicationFactor) {
      throw new AppError(
        503,
        'INSUFFICIENT_STORAGE_NODES',
        `Required replication factor ${targetReplicationFactor} cannot be met: only ${selectedIds.length} healthy node(s) available`
      )
    }

    const dbNodes = await prisma.storageNode.findMany({
      where: { id: { in: selectedIds } },
    })
    const nodeMap = new Map(dbNodes.map((n) => [n.id, n]))

    const storedOn: string[] = []
    for (let i = 0; i < selectedIds.length; i++) {
      const nodeId = selectedIds[i]
      const node = nodeMap.get(nodeId)
      if (!node) continue
      await storageNodeClient.putChunk(node.endpointUrl, chunkId, payload)
      storedOn.push(nodeId)
    }

    if (storedOn.length < targetReplicationFactor) {
      throw new AppError(
        503,
        'REPLICATION_FAILED',
        `Only ${storedOn.length}/${targetReplicationFactor} replica acknowledgements received`
      )
    }

    for (let i = 0; i < storedOn.length; i++) {
      const nodeId = storedOn[i]
      await prisma.chunkReplica.upsert({
        where: { chunkId_nodeId: { chunkId, nodeId } },
        update: { isPrimary: i === 0, verified: true, corrupted: false },
        create: { chunkId, nodeId, isPrimary: i === 0, verified: true, corrupted: false },
      })
      await prisma.storageNode.update({
        where: { id: nodeId },
        data: { usedStorageBytes: { increment: BigInt(payload.length) } },
      })
    }

    const chunkTotal = await prisma.chunk.count()
    storedChunksGauge.set(chunkTotal)

    return { primaryNodeId: storedOn[0], replicaNodeIds: storedOn }
  }

  /**
   * Retrieves a stored chunk from healthy replicas with automatic failover if primary is down.
   */
  public async retrieveChunkFromReplicas(chunkId: string): Promise<{ buffer: Buffer; nodeId: string }> {
    const replicas = await prisma.chunkReplica.findMany({
      where: { chunkId, corrupted: false },
      include: { node: true },
      orderBy: [{ isPrimary: 'desc' }],
    })

    const healthy = replicas.filter((r) => r.node.status === 'ONLINE' || r.node.status === 'DEGRADED')
    for (const rep of healthy) {
      try {
        const buffer = await storageNodeClient.getChunk(rep.node.endpointUrl, chunkId)
        return { buffer, nodeId: rep.nodeId }
      } catch (err) {
        logger.warn('Replica read failed, trying next healthy replica', {
          chunkId,
          nodeId: rep.nodeId,
          error: err instanceof Error ? err.message : 'read error',
        })
      }
    }

    throw new AppError(503, 'CHUNK_UNAVAILABLE', `No healthy replica available for chunk ${chunkId}`)
  }

  /**
   * Automatic Fault Recovery (Section 10.2):
   * Finds all chunks hosted on `failedNodeId` that are now under-replicated and copies from surviving healthy replicas.
   */
  public async triggerAutomaticRecovery(failedNodeId: string, isSimulation = false) {
    const startedAt = Date.now()
    const affectedReplicas = await prisma.chunkReplica.findMany({
      where: { nodeId: failedNodeId },
      include: {
        chunk: {
          include: {
            replicas: { include: { node: true } },
            mappings: {
              include: {
                fileVersion: { include: { file: true } },
              },
            },
          },
        },
      },
    })

    const job = await prisma.recoveryJob.create({
      data: {
        failedNodeId,
        status: 'PROCESSING',
        affectedChunks: affectedReplicas.length,
        isSimulation,
      },
    })

    this.emit('recovery:started', { jobId: job.id, failedNodeId, affectedChunks: affectedReplicas.length })

    let recovered = 0
    const unrecoverable: string[] = []
    const candidates = await this.syncRingFromDatabase()

    for (const affected of affectedReplicas) {
      const chunk = affected.chunk
      const maxTargetRf = Math.max(
        env.REPLICATION_FACTOR,
        ...chunk.mappings.map((m) => m.fileVersion.file.targetReplicationFactor)
      )

      const surviving = chunk.replicas.filter(
        (r) =>
          r.nodeId !== failedNodeId &&
          !r.corrupted &&
          (r.node.status === 'ONLINE' || r.node.status === 'DEGRADED')
      )

      if (surviving.length === 0) {
        unrecoverable.push(chunk.id)
        continue
      }

      const existingNodes = new Set(chunk.replicas.filter((r) => r.nodeId !== failedNodeId).map((r) => r.nodeId))
      const eligibleTargets = candidates.filter((c) => !existingNodes.has(c.id))
      const { selectedIds } = this.loadBalancer.selectNodes(
        'RESOURCE_BASED',
        eligibleTargets,
        Math.max(0, maxTargetRf - surviving.length),
        chunk.id
      )

      if (selectedIds.length === 0) {
        continue
      }

      try {
        const sourceBuf = await storageNodeClient.getChunk(surviving[0].node.endpointUrl, chunk.id)
        for (const targetId of selectedIds) {
          const targetNode = await prisma.storageNode.findUnique({ where: { id: targetId } })
          if (!targetNode) continue
          await storageNodeClient.putChunk(targetNode.endpointUrl, chunk.id, sourceBuf)
          await prisma.chunkReplica.upsert({
            where: { chunkId_nodeId: { chunkId: chunk.id, nodeId: targetId } },
            update: { verified: true, corrupted: false },
            create: { chunkId: chunk.id, nodeId: targetId, isPrimary: false, verified: true },
          })
        }
        recovered += 1
        this.emit('recovery:progress', {
          jobId: job.id,
          recovered,
          total: affectedReplicas.length,
        })
      } catch (err) {
        logger.error('Failed to recover chunk replica', {
          chunkId: chunk.id,
          error: err instanceof Error ? err.message : 'unknown',
        })
      }
    }

    const durationMs = Date.now() - startedAt
    const finalStatus = unrecoverable.length > 0 ? 'FAILED' : 'COMPLETED'
    const report =
      unrecoverable.length > 0
        ? `Recovered ${recovered}/${affectedReplicas.length} chunks. Unrecoverable (zero healthy replicas): ${unrecoverable.join(', ')}`
        : `Successfully restored ${recovered} under-replicated chunk(s) in ${durationMs}ms.`

    const completedJob = await prisma.recoveryJob.update({
      where: { id: job.id },
      data: {
        status: finalStatus,
        recoveredChunks: recovered,
        durationMs,
        report,
        completedAt: new Date(),
      },
    })

    this.emit(finalStatus === 'COMPLETED' ? 'recovery:completed' : 'recovery:failed', completedJob)
    return completedJob
  }
}

export const coordinator = new DistributedCoordinatorService()
