import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/prisma.js'
import { authenticate, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { AppError, sendSuccess } from '../../utils/response.js'
import { coordinator } from '../storage/coordinator.service.js'
import { storageNodeClient } from '../storage/nodeClient.js'

const router = Router()
router.use(['/replication', '/recovery'], authenticate)

router.get('/replication/status', async (_req, res, next) => {
  try {
    const [files, pendingJobs, failedJobs, chunksCount, replicasCount] = await Promise.all([
      prisma.file.findMany({
        where: { trashed: false },
        select: { id: true, targetReplicationFactor: true, actualReplicationFactor: true, sizeBytes: true },
      }),
      prisma.replicationJob.count({ where: { status: { in: ['QUEUED', 'PROCESSING'] } } }),
      prisma.replicationJob.count({ where: { status: 'FAILED' } }),
      prisma.chunk.count(),
      prisma.chunkReplica.count(),
    ])

    const fullyReplicated = files.filter((f) => f.actualReplicationFactor >= f.targetReplicationFactor).length
    const underReplicated = files.length - fullyReplicated
    const avgRf = chunksCount > 0 ? Number((replicasCount / chunksCount).toFixed(2)) : 0

    return sendSuccess(res, {
      averageReplicationFactor: avgRf,
      fullyReplicatedFiles: fullyReplicated,
      underReplicatedFiles: underReplicated,
      pendingJobs,
      failedJobs,
      totalChunks: chunksCount,
      totalReplicas: replicasCount,
    })
  } catch (err) {
    return next(err)
  }
})

router.get('/replication/jobs', async (_req, res, next) => {
  try {
    const jobs = await prisma.replicationJob.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    return sendSuccess(res, jobs)
  } catch (err) {
    return next(err)
  }
})

router.post('/replication/repair', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const nodeId = String(req.body.nodeId || 'SYN-NODE-03')
    const job = await coordinator.triggerAutomaticRecovery(nodeId, false)
    return sendSuccess(res, job, 'Replication repair completed')
  } catch (err) {
    return next(err)
  }
})

router.get('/replication/policies', async (_req, res, next) => {
  try {
    const policies = await prisma.storagePolicy.findMany({ orderBy: { replicationFactor: 'asc' } })
    return sendSuccess(res, policies)
  } catch (err) {
    return next(err)
  }
})

const updatePolicySchema = z.object({
  id: z.string().min(1),
  replicationFactor: z.coerce.number().int().min(1).max(4),
  autoHeal: z.boolean().optional(),
})

router.patch('/replication/policies', requireRole('ADMIN'), validateBody(updatePolicySchema), async (req, res, next) => {
  try {
    const updated = await prisma.storagePolicy.update({
      where: { id: req.body.id },
      data: {
        replicationFactor: req.body.replicationFactor,
        ...(req.body.autoHeal !== undefined ? { autoHeal: req.body.autoHeal } : {}),
      },
    })
    return sendSuccess(res, updated, 'Replication policy updated')
  } catch (err) {
    return next(err)
  }
})

// Fault Recovery & Controlled Failure Simulation Routes
router.get('/recovery/status', async (_req, res, next) => {
  try {
    const [failedNodes, recentJobs, underReplicatedFiles] = await Promise.all([
      prisma.storageNode.count({ where: { status: { in: ['OFFLINE', 'SUSPECTED'] } } }),
      prisma.recoveryJob.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
      prisma.file.count({ where: { trashed: false, actualReplicationFactor: { lt: 2 } } }),
    ])
    return sendSuccess(res, { failedNodes, underReplicatedFiles, recentJobs })
  } catch (err) {
    return next(err)
  }
})

router.get('/recovery/events', async (_req, res, next) => {
  try {
    const events = await prisma.recoveryJob.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30,
    })
    return sendSuccess(res, events)
  } catch (err) {
    return next(err)
  }
})

router.post('/recovery/trigger', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const nodeId = String(req.body.nodeId || '')
    if (!nodeId) throw new AppError(400, 'MISSING_NODE_ID', 'nodeId is required')
    const job = await coordinator.triggerAutomaticRecovery(nodeId, false)
    return sendSuccess(res, job, 'Automatic recovery executed')
  } catch (err) {
    return next(err)
  }
})

const simSchema = z.object({
  nodeId: z.string().min(2),
  mode: z.enum(['disconnect', 'corruption', 'restore']),
})

router.post('/recovery/simulations', requireRole('ADMIN'), validateBody(simSchema), async (req, res, next) => {
  try {
    const { nodeId, mode } = req.body
    const node = await prisma.storageNode.findUnique({ where: { id: nodeId } })
    if (!node) throw new AppError(404, 'NODE_NOT_FOUND', 'Storage node not found')

    if (mode === 'disconnect') {
      await prisma.storageNode.update({ where: { id: nodeId }, data: { status: 'OFFLINE' } })
      const job = await coordinator.triggerAutomaticRecovery(nodeId, true)
      return sendSuccess(res, { simulated: 'disconnect', job }, 'Node failure simulated & recovery executed')
    }

    if (mode === 'corruption') {
      const rep = await prisma.chunkReplica.findFirst({ where: { nodeId } })
      if (!rep) {
        return sendSuccess(res, { simulated: 'corruption', message: 'No chunks on target node to test' })
      }
      await storageNodeClient.putChunk(node.endpointUrl, rep.chunkId, Buffer.from('CORRUPTED_BYTES')).catch(() => {})
      await prisma.chunkReplica.update({
        where: { id: rep.id },
        data: { corrupted: true, verified: false },
      })
      const job = await coordinator.triggerAutomaticRecovery(nodeId, true)
      return sendSuccess(res, { simulated: 'corruption', chunkId: rep.chunkId, job }, 'Chunk corruption tested & recovered')
    }

    await prisma.storageNode.update({
      where: { id: nodeId },
      data: { status: 'ONLINE', lastHeartbeatAt: new Date() },
    })
    await coordinator.reconcileReintegratedNode(nodeId)
    return sendSuccess(res, { simulated: 'restore', nodeId }, 'Node restored and reconciled')
  } catch (err) {
    return next(err)
  }
})

export default router
