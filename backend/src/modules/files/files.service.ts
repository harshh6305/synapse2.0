import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { env } from '../../config/env.js'
import { prisma } from '../../config/prisma.js'
import { sha256Hex } from '../../utils/crypto.js'
import { AppError } from '../../utils/response.js'
import { recordAuditEvent } from '../security/audit.service.js'
import { detectSensitiveDlpPatterns, scanBufferWithClamAV } from '../security/clamav.service.js'
import { prepareChunkForStorage, restoreChunkFromStorage } from '../storage/chunkPipeline.js'
import { coordinator } from '../storage/coordinator.service.js'
import { storageNodeClient } from '../storage/nodeClient.js'

export function sanitizeFilename(name: string): string {
  return path.basename(name).replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 180) || 'untitled.bin'
}

export function inferCategory(mimeType: string, ext: string): string {
  if (mimeType.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) return 'Images'
  if (mimeType.startsWith('video/') || ['mp4', 'mov', 'mkv', 'webm'].includes(ext)) return 'Videos'
  if (mimeType.startsWith('audio/') || ['mp3', 'wav', 'flac', 'ogg'].includes(ext)) return 'Audio'
  if (['zip', 'gz', 'tar', 'rar', '7z'].includes(ext)) return 'Archives'
  if (['ts', 'tsx', 'js', 'py', 'json', 'sql', 'md'].includes(ext)) return 'Code'
  if (['pdf', 'docx', 'doc', 'txt', 'csv', 'pptx', 'xlsx'].includes(ext)) return 'Documents'
  return 'Other'
}

export async function processDistributedUploadFromFilePath(params: {
  userId: string
  filePath: string
  originalName: string
  mimeType: string
  sizeBytes: number
  folderId?: string | null
  replicationFactor?: number
  onProgress?: (pct: number) => void
}) {
  const user = await prisma.user.findUnique({ where: { id: params.userId } })
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'Uploader account not found')

  if (params.sizeBytes > env.MAX_FILE_SIZE_MB * 1024 * 1024) {
    throw new AppError(413, 'FILE_TOO_LARGE', `File exceeds max limit of ${env.MAX_FILE_SIZE_MB} MB`)
  }

  if (user.storageUsedBytes + BigInt(params.sizeBytes) > user.storageQuotaBytes) {
    throw new AppError(413, 'QUOTA_EXCEEDED', 'Insufficient storage quota remaining')
  }

  const sanitized = sanitizeFilename(params.originalName)
  const ext = path.extname(sanitized).replace(/^\./, '').toLowerCase() || 'bin'
  const targetRf = params.replicationFactor ?? env.REPLICATION_FACTOR
  const encryptionDomain = `user:${params.userId}`

  // Compute full file SHA-256 via streaming without loading entire file into memory
  const fileHash = crypto.createHash('sha256')
  const chunkEntries: { chunkId: string; sequenceIndex: number }[] = []
  let sequenceIndex = 0
  let bytesProcessed = 0
  let dlpSample = ''

  const stream = fs.createReadStream(params.filePath, { highWaterMark: env.CHUNK_SIZE_BYTES })

  // Malware scan on initial header/stream sample when small or via stream
  const firstSampleBufs: Buffer[] = []
  let sampleBytes = 0

  for await (const raw of stream) {
    const chunkBuf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)
    fileHash.update(chunkBuf)
    if (sampleBytes < 5 * 1024 * 1024) {
      firstSampleBufs.push(chunkBuf)
      sampleBytes += chunkBuf.length
    }
    if (dlpSample.length < 16384 && ['txt', 'csv', 'json', 'md', 'log'].includes(ext)) {
      dlpSample += chunkBuf.toString('utf8', 0, Math.min(chunkBuf.length, 16384))
    }

    const chunkSha = sha256Hex(chunkBuf)
    const existingChunk = env.ENABLE_DEDUPLICATION
      ? await prisma.chunk.findUnique({
          where: { sha256_encryptionDomain: { sha256: chunkSha, encryptionDomain } },
          include: { replicas: true },
        })
      : null

    let chunkId: string

    if (existingChunk && existingChunk.replicas.length >= targetRf) {
      // Content-based deduplication hit inside same user encryption domain
      chunkId = existingChunk.id
      await prisma.chunk.update({
        where: { id: chunkId },
        data: { refCount: { increment: 1 } },
      })
      await prisma.deduplicationRecord.upsert({
        where: { chunkId },
        update: {
          dedupHits: { increment: 1 },
          savedBytes: { increment: BigInt(chunkBuf.length) },
        },
        create: {
          chunkId,
          dedupHits: 1,
          savedBytes: BigInt(chunkBuf.length),
        },
      })
    } else {
      const prepared = await prepareChunkForStorage(chunkBuf, ext)
      const createdChunk = await prisma.chunk.create({
        data: {
          sha256: prepared.originalSha256,
          encryptionDomain,
          originalSizeBytes: prepared.originalSizeBytes,
          storedSizeBytes: prepared.storedSizeBytes,
          compressed: prepared.compressed,
          compressionAlgo: prepared.compressionAlgo,
          encrypted: prepared.encrypted,
          encryptionNonce: prepared.encryptionNonce,
          encryptionAuthTag: prepared.encryptionAuthTag,
          encryptionKeyVersion: prepared.encryptionKeyVersion,
          refCount: 1,
        },
      })
      chunkId = createdChunk.id

      if (prepared.compressed && prepared.compressionAlgo) {
        await prisma.compressionRecord.create({
          data: {
            chunkId,
            algorithm: prepared.compressionAlgo,
            originalBytes: prepared.originalSizeBytes,
            compressedBytes: prepared.storedSizeBytes,
            ratio: Number((prepared.originalSizeBytes / Math.max(1, prepared.storedSizeBytes)).toFixed(3)),
          },
        })
      }

      await coordinator.distributeChunkToNodes(chunkId, prepared.storedBuffer, targetRf)
    }

    chunkEntries.push({ chunkId, sequenceIndex })
    sequenceIndex += 1
    bytesProcessed += chunkBuf.length
    if (params.onProgress && params.sizeBytes > 0) {
      params.onProgress(Math.min(99, Math.round((bytesProcessed / params.sizeBytes) * 100)))
    }
  }

  const fullFileSha256 = fileHash.digest('hex')
  const scanRes = await scanBufferWithClamAV(Buffer.concat(firstSampleBufs))
  const dlpMatches = dlpSample ? detectSensitiveDlpPatterns(dlpSample) : []

  const created = await prisma.$transaction(async (tx) => {
    const file = await tx.file.create({
      data: {
        name: params.originalName,
        sanitizedName: sanitized,
        mimeType: params.mimeType,
        extension: ext,
        category: inferCategory(params.mimeType, ext),
        sizeBytes: BigInt(params.sizeBytes),
        sha256: fullFileSha256,
        ownerId: params.userId,
        folderId: params.folderId ?? null,
        targetReplicationFactor: targetRf,
        actualReplicationFactor: targetRf,
        scanStatus: scanRes.status,
        encrypted: env.ENABLE_ENCRYPTION,
      },
    })

    const version = await tx.fileVersion.create({
      data: {
        fileId: file.id,
        versionNumber: 1,
        sizeBytes: BigInt(params.sizeBytes),
        sha256: fullFileSha256,
        modifiedById: params.userId,
        changeNote: 'Initial distributed upload',
      },
    })

    if (chunkEntries.length > 0) {
      await tx.fileChunkMapping.createMany({
        data: chunkEntries.map((ce) => ({
          fileVersionId: version.id,
          chunkId: ce.chunkId,
          sequenceIndex: ce.sequenceIndex,
        })),
      })
    }

    const updatedFile = await tx.file.update({
      where: { id: file.id },
      data: { currentVersionId: version.id },
      include: { versions: true },
    })

    await tx.user.update({
      where: { id: params.userId },
      data: { storageUsedBytes: { increment: BigInt(params.sizeBytes) } },
    })

    if (scanRes.status === 'QUARANTINED' || dlpMatches.length > 0) {
      await tx.securityEvent.create({
        data: {
          eventType: scanRes.status === 'QUARANTINED' ? 'MALWARE_DETECTED' : 'DLP_SENSITIVE_DATA',
          severity: scanRes.status === 'QUARANTINED' ? 'CRITICAL' : 'MEDIUM',
          userId: params.userId,
          fileId: file.id,
          detectionReason:
            scanRes.status === 'QUARANTINED'
              ? scanRes.reason || 'ClamAV signature triggered'
              : `DLP patterns detected: ${dlpMatches.join(', ')}`,
        },
      })
    }

    return updatedFile
  }, { maxWait: 15000, timeout: 60000 })

  await recordAuditEvent({
    userId: params.userId,
    action: 'FILE_UPLOAD_COMPLETE',
    resourceId: created.id,
    resource: created.sanitizedName,
    severity: scanRes.status === 'QUARANTINED' ? 'CRITICAL' : 'INFO',
  })

  return { file: created, chunksCount: chunkEntries.length, dlpMatches }
}

/**
 * Reconstructs file by retrieving chunks in bounded parallel batches, decrypting, decompressing,
 * and verifying both chunk-level and full-file SHA-256 digests.
 */
export async function reconstructFileBuffers(fileId: string, versionId?: string) {
  const file = await prisma.file.findUnique({ where: { id: fileId } })
  if (!file || file.trashed) {
    throw new AppError(404, 'FILE_NOT_FOUND', 'File not found')
  }
  if (file.scanStatus === 'QUARANTINED') {
    throw new AppError(423, 'FILE_QUARANTINED', 'File is quarantined due to security detection and cannot be downloaded')
  }

  const targetVersionId = versionId || file.currentVersionId
  if (!targetVersionId) {
    throw new AppError(404, 'VERSION_NOT_FOUND', 'No active file version found')
  }

  const version = await prisma.fileVersion.findUnique({
    where: { id: targetVersionId },
    include: {
      chunkMappings: {
        orderBy: { sequenceIndex: 'asc' },
        include: { chunk: true },
      },
    },
  })
  if (!version) throw new AppError(404, 'VERSION_NOT_FOUND', 'File version not found')

  const orderedBuffers: Buffer[] = new Array(version.chunkMappings.length)
  const concurrency = 3

  for (let i = 0; i < version.chunkMappings.length; i += concurrency) {
    const batch = version.chunkMappings.slice(i, i + concurrency)
    await Promise.all(
      batch.map(async (mapping, offset) => {
        const { buffer } = await coordinator.retrieveChunkFromReplicas(mapping.chunkId)
        const restored = await restoreChunkFromStorage(buffer, {
          originalSha256: mapping.chunk.sha256,
          compressed: mapping.chunk.compressed,
          encrypted: mapping.chunk.encrypted,
          encryptionNonce: mapping.chunk.encryptionNonce,
          encryptionAuthTag: mapping.chunk.encryptionAuthTag,
          encryptionKeyVersion: mapping.chunk.encryptionKeyVersion,
        })
        orderedBuffers[i + offset] = restored
      })
    )
  }

  const reconstructed = Buffer.concat(orderedBuffers)
  const actualHash = sha256Hex(reconstructed)
  if (actualHash !== version.sha256) {
    throw new AppError(500, 'FILE_CHECKSUM_MISMATCH', 'Reconstructed file failed end-to-end SHA-256 verification')
  }

  await prisma.file.update({
    where: { id: file.id },
    data: { lastAccessedAt: new Date() },
  })

  return { file, version, buffer: reconstructed }
}

/**
 * Garbage Collection: removes unreferenced physical chunks from storage nodes when refCount <= 0.
 */
export async function garbageCollectOrphanChunks() {
  const orphans = await prisma.chunk.findMany({
    where: { refCount: { lte: 0 } },
    include: { replicas: { include: { node: true } } },
  })

  let deletedCount = 0
  for (const chk of orphans) {
    for (const rep of chk.replicas) {
      await storageNodeClient.deleteChunk(rep.node.endpointUrl, chk.id).catch(() => false)
    }
    await prisma.chunk.delete({ where: { id: chk.id } })
    deletedCount += 1
  }
  return { deletedCount }
}
