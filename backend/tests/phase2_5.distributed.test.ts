import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { env } from '../src/config/env.js'
import { ConsistentHashRing } from '../src/algorithms/consistentHashRing.js'
import { decodeReedSolomon, encodeReedSolomon } from '../src/algorithms/erasureCoding.js'
import { IntelligentLoadBalancer } from '../src/algorithms/loadBalancer.js'
import { prepareChunkForStorage, restoreChunkFromStorage } from '../src/modules/storage/chunkPipeline.js'
import { StorageNodeHttpClient } from '../src/modules/storage/nodeClient.js'
import { createStorageNodeApp } from '../../storage-node/src/app.js'
import { StorageNodeEngine } from '../../storage-node/src/storageEngine.js'
import { sha256Hex } from '../src/utils/crypto.js'

describe('Phases 2-5 & 9 — Distributed Storage Algorithms & 4-Node Integration', () => {
  const secret = env.INTERNAL_SERVICE_SECRET
  const client = new StorageNodeHttpClient()
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-cluster-test-'))
  const nodeUrls: string[] = []
  const servers: http.Server[] = []

  beforeAll(async () => {
    for (let i = 1; i <= 4; i++) {
      const nodeId = `SYN-NODE-0${i}`
      const dir = path.join(tmpRoot, nodeId)
      const engine = new StorageNodeEngine(nodeId, dir, 1024 * 1024 * 512)
      const app = createStorageNodeApp(engine, secret)
      const server = http.createServer(app)
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
      const addr = server.address() as { port: number }
      nodeUrls.push(`http://127.0.0.1:${addr.port}`)
      servers.push(server)
    }
  })

  afterAll(async () => {
    await Promise.all(servers.map((s) => new Promise<void>((res) => s.close(() => res()))))
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  })

  it('Consistent Hashing Ring places replicas on distinct nodes with minimal migration', () => {
    const ring4 = new ConsistentHashRing(128)
    ;['SYN-NODE-01', 'SYN-NODE-02', 'SYN-NODE-03', 'SYN-NODE-04'].forEach((id) => ring4.addNode({ id }))

    const selected = ring4.getCandidateNodes('chunk-abc-001', 3)
    expect(selected.length).toBe(3)
    expect(new Set(selected).size).toBe(3) // Distinct nodes only

    const ring5 = new ConsistentHashRing(128)
    ;['SYN-NODE-01', 'SYN-NODE-02', 'SYN-NODE-03', 'SYN-NODE-04', 'SYN-NODE-05'].forEach((id) =>
      ring5.addNode({ id })
    )

    const sampleKeys = Array.from({ length: 200 }, (_, i) => `chunk-key-${i}`)
    const migrations = ring4.calculateMigrations(sampleKeys, 1, ring5)
    // Adding 1 node to 4 nodes (~20% keys) must migrate well under 45% (minimal migration property)
    expect(migrations.length).toBeGreaterThan(0)
    expect(migrations.length).toBeLessThan(90)
  })

  it('Intelligent Load Balancer excludes offline nodes and ranks by weighted score', () => {
    const lb = new IntelligentLoadBalancer()
    const nodes = [
      {
        id: 'SYN-NODE-01',
        status: 'ONLINE',
        totalStorageBytes: 1000,
        usedStorageBytes: 200,
        cpuUsagePercent: 20,
        latencyMs: 10,
        activeConnections: 4,
        weight: 3,
      },
      {
        id: 'SYN-NODE-02',
        status: 'OFFLINE',
        totalStorageBytes: 1000,
        usedStorageBytes: 100,
        cpuUsagePercent: 5,
        latencyMs: 5,
        activeConnections: 0,
        weight: 3,
      },
      {
        id: 'SYN-NODE-03',
        status: 'ONLINE',
        totalStorageBytes: 1000,
        usedStorageBytes: 900,
        cpuUsagePercent: 85,
        latencyMs: 40,
        activeConnections: 30,
        weight: 1,
      },
    ]

    const { selectedIds, scores } = lb.selectNodes('RESOURCE_BASED', nodes, 2, 'chunk-1')
    expect(selectedIds).not.toContain('SYN-NODE-02')
    expect(scores[0].nodeId).toBe('SYN-NODE-01')
  })

  it('Compression + AES-256-GCM pipeline restores original bytes and verifies SHA-256', async () => {
    const raw = Buffer.from('SYNAPSE repetitive log line for gzip compression efficiency. '.repeat(40))
    const prepared = await prepareChunkForStorage(raw, 'txt')
    expect(prepared.compressed).toBe(true)
    expect(prepared.encrypted).toBe(true)
    expect(prepared.storedSizeBytes).toBeLessThan(raw.length)

    const restored = await restoreChunkFromStorage(prepared.storedBuffer, {
      originalSha256: prepared.originalSha256,
      compressed: prepared.compressed,
      encrypted: prepared.encrypted,
      encryptionNonce: prepared.encryptionNonce,
      encryptionAuthTag: prepared.encryptionAuthTag,
      encryptionKeyVersion: prepared.encryptionKeyVersion,
    })
    expect(Buffer.compare(restored, raw)).toBe(0)
  })

  it('Reed-Solomon RS(2+2) Erasure Coding reconstructs exact data after losing 2 fragments', () => {
    const original = crypto.randomBytes(8193) // Odd byte length to test padding edge case
    const { shards, originalLength } = encodeReedSolomon(original, 2, 2)
    expect(shards.length).toBe(4)

    // Drop shard 0 and shard 2 (50% fragment loss)
    const degraded: (Buffer | null)[] = [null, shards[1], null, shards[3]]
    const recovered = decodeReedSolomon(degraded, originalLength, 2, 2)
    expect(sha256Hex(recovered)).toBe(sha256Hex(original))
  })

  it('4-Node Cluster: chunks, replicates, survives node stop, and detects/repairs chunk corruption', async () => {
    const filePayload = crypto.randomBytes(128 * 1024)
    const prepared = await prepareChunkForStorage(filePayload, 'bin')
    const chunkId = 'test_distributed_chunk_01'

    // Write RF=2 replicas to Node 1 (port index 0) and Node 2 (port index 1)
    await client.putChunk(nodeUrls[0], chunkId, prepared.storedBuffer)
    await client.putChunk(nodeUrls[1], chunkId, prepared.storedBuffer)

    // Stop Node 1 completely
    await new Promise<void>((resolve) => servers[0].close(() => resolve()))

    // Verify Node 1 is unreachable while Node 2 serves intact encrypted chunk
    await expect(client.getChunk(nodeUrls[0], chunkId)).rejects.toThrow()
    const retrievedFromNode2 = await client.getChunk(nodeUrls[1], chunkId)
    const restored = await restoreChunkFromStorage(retrievedFromNode2, {
      originalSha256: prepared.originalSha256,
      compressed: prepared.compressed,
      encrypted: prepared.encrypted,
      encryptionNonce: prepared.encryptionNonce,
      encryptionAuthTag: prepared.encryptionAuthTag,
      encryptionKeyVersion: prepared.encryptionKeyVersion,
    })
    expect(sha256Hex(restored)).toBe(sha256Hex(filePayload))

    // Replicate surviving chunk onto Node 3 (recovery) & verify Node 4 corruption detection
    await client.putChunk(nodeUrls[2], chunkId, retrievedFromNode2)
    await client.putChunk(nodeUrls[3], chunkId, Buffer.from('CORRUPTED_DATA'))
    const verifyCorrupt = await client.verifyChunk(nodeUrls[3], chunkId, sha256Hex(prepared.storedBuffer))
    expect(verifyCorrupt.data.valid).toBe(false)

    // Repair Node 4 from Node 3 healthy replica
    const healthyCopy = await client.getChunk(nodeUrls[2], chunkId)
    await client.putChunk(nodeUrls[3], chunkId, healthyCopy)
    const verifyFixed = await client.verifyChunk(nodeUrls[3], chunkId, sha256Hex(prepared.storedBuffer))
    expect(verifyFixed.data.valid).toBe(true)
  })
})
