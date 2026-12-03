import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { ConsistentHashRing } from '../backend/src/algorithms/consistentHashRing.js'
import { decodeReedSolomon, encodeReedSolomon } from '../backend/src/algorithms/erasureCoding.js'
import { prepareChunkForStorage, restoreChunkFromStorage } from '../backend/src/modules/storage/chunkPipeline.js'

async function runBenchmarks() {
  const results: Record<string, unknown>[] = []

  // 1. Chunking + Compression + AES-256-GCM Throughput across 1 MiB, 4 MiB, 16 MiB
  for (const sizeMb of [1, 4, 16]) {
    const raw = Buffer.from('SYNAPSE benchmark payload block '.repeat(Math.ceil((sizeMb * 1024 * 1024) / 31))).subarray(
      0,
      sizeMb * 1024 * 1024
    )
    const t0 = performance.now()
    const prepared = await prepareChunkForStorage(raw, 'txt')
    const encodeMs = performance.now() - t0

    const t1 = performance.now()
    await restoreChunkFromStorage(prepared.storedBuffer, {
      originalSha256: prepared.originalSha256,
      compressed: prepared.compressed,
      encrypted: prepared.encrypted,
      encryptionNonce: prepared.encryptionNonce,
      encryptionAuthTag: prepared.encryptionAuthTag,
      encryptionKeyVersion: prepared.encryptionKeyVersion,
    })
    const decodeMs = performance.now() - t1

    results.push({
      benchmark: `Pipeline_${sizeMb}MiB_Text`,
      inputBytes: raw.length,
      storedBytes: prepared.storedSizeBytes,
      compressionRatio: Number((raw.length / prepared.storedSizeBytes).toFixed(2)),
      encodeMs: Number(encodeMs.toFixed(2)),
      decodeMs: Number(decodeMs.toFixed(2)),
      throughputMbps: Number(((sizeMb / (encodeMs / 1000))).toFixed(2)),
    })
  }

  // 2. Consistent Hashing Ring Migration Overhead (4 -> 5 nodes, 1000 chunks)
  const ring4 = new ConsistentHashRing(128)
  const ring5 = new ConsistentHashRing(128)
  ;['N1', 'N2', 'N3', 'N4'].forEach((id) => ring4.addNode({ id }))
  ;['N1', 'N2', 'N3', 'N4', 'N5'].forEach((id) => ring5.addNode({ id }))
  const keys = Array.from({ length: 1000 }, (_, i) => `chunk_${i}`)
  const migrations = ring4.calculateMigrations(keys, 1, ring5)
  results.push({
    benchmark: 'ConsistentHashing_4to5Nodes_1000Chunks',
    migratedKeys: migrations.length,
    migrationPct: Number(((migrations.length / 1000) * 100).toFixed(2)),
  })

  // 3. Reed-Solomon RS(2+2) vs 3x Replication Overhead
  const rsPayload = crypto.randomBytes(256 * 1024)
  const rsStart = performance.now()
  const { shards, originalLength } = encodeReedSolomon(rsPayload, 2, 2)
  const rsEncodeMs = performance.now() - rsStart
  const decStart = performance.now()
  decodeReedSolomon([null, shards[1], null, shards[3]], originalLength, 2, 2)
  const rsDecodeMs = performance.now() - decStart
  results.push({
    benchmark: 'ErasureCoding_RS_2_2_256KiB',
    storageOverheadPct: 100,
    mirror3xOverheadPct: 200,
    encodeMs: Number(rsEncodeMs.toFixed(2)),
    decode2LossMs: Number(rsDecodeMs.toFixed(2)),
  })

  const outDir = path.resolve('docs/benchmarks')
  fs.mkdirSync(outDir, { recursive: true })
  const outJson = path.join(outDir, 'latest-benchmark.json')
  fs.writeFileSync(outJson, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2))
  console.log('Benchmark report saved to:', outJson)
  console.table(results)
}

runBenchmarks().catch((err) => {
  console.error(err)
  process.exit(1)
})
