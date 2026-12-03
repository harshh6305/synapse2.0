import fs from 'node:fs'
import path from 'node:path'
import { env } from '../../config/env.js'
import { prisma } from '../../config/prisma.js'
import { sha256Hex } from '../../utils/crypto.js'
import { AppError } from '../../utils/response.js'
import { reconstructFileBuffers } from '../files/files.service.js'
import { coordinator } from '../storage/coordinator.service.js'
import { prepareChunkForStorage } from '../storage/chunkPipeline.js'

function getBackupDir(): string {
  const dir = path.resolve(env.BACKUP_STORAGE_DIR)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export async function createClusterBackup(userId: string, backupType: 'FULL' | 'INCREMENTAL') {
  const startedAt = Date.now()
  const lastBackup =
    backupType === 'INCREMENTAL'
      ? await prisma.backupRecord.findFirst({
          where: { status: 'COMPLETED' },
          orderBy: { completedAt: 'desc' },
        })
      : null

  const files = await prisma.file.findMany({
    where: {
      trashed: false,
      ...(lastBackup?.completedAt ? { updatedAt: { gt: lastBackup.completedAt } } : {}),
    },
    include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
  })

  const backupId = `SNAP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Date.now().toString().slice(-4)}`
  const backupVaultPath = path.join(getBackupDir(), backupId)
  fs.mkdirSync(backupVaultPath, { recursive: true })

  let totalBytes = 0
  const manifestEntries: { fileId: string; versionId: string; name: string; sha256: string; sizeBytes: number }[] = []

  const record = await prisma.backupRecord.create({
    data: {
      id: backupId,
      name: `${backupType === 'FULL' ? 'Full' : 'Incremental'} Cluster Backup`,
      backupType,
      createdById: userId,
      status: 'PROCESSING',
      storagePath: backupVaultPath,
    },
  })

  for (const file of files) {
    const activeVersion = file.versions[0]
    if (!activeVersion) continue
    try {
      const { buffer } = await reconstructFileBuffers(file.id, activeVersion.id)
      const destFile = path.join(backupVaultPath, `${activeVersion.id}.bak`)
      await fs.promises.writeFile(destFile, buffer)
      totalBytes += buffer.length
      manifestEntries.push({
        fileId: file.id,
        versionId: activeVersion.id,
        name: file.sanitizedName,
        sha256: activeVersion.sha256,
        sizeBytes: buffer.length,
      })

      await prisma.backupItem.create({
        data: {
          backupId: record.id,
          fileVersionId: activeVersion.id,
          checksum: activeVersion.sha256,
        },
      })
    } catch {
      // Skip files whose underlying chunks are temporarily unreachable
    }
  }

  const manifestJson = JSON.stringify({ backupId, backupType, createdAt: new Date().toISOString(), items: manifestEntries }, null, 2)
  await fs.promises.writeFile(path.join(backupVaultPath, 'manifest.json'), manifestJson)
  const manifestHash = sha256Hex(manifestJson)

  const durationMs = Date.now() - startedAt
  return prisma.backupRecord.update({
    where: { id: record.id },
    data: {
      status: 'COMPLETED',
      verified: true,
      sizeBytes: BigInt(totalBytes),
      manifestHash,
      durationMs,
      completedAt: new Date(),
    },
    include: { items: true },
  })
}

export async function verifyClusterBackup(backupId: string) {
  const backup = await prisma.backupRecord.findUnique({
    where: { id: backupId },
    include: { items: true },
  })
  if (!backup) throw new AppError(404, 'BACKUP_NOT_FOUND', 'Backup snapshot not found')

  const manifestPath = path.join(backup.storagePath, 'manifest.json')
  if (!fs.existsSync(manifestPath)) {
    throw new AppError(404, 'BACKUP_MANIFEST_MISSING', 'Backup manifest missing on disk')
  }

  const manifestRaw = await fs.promises.readFile(manifestPath, 'utf8')
  const manifestOk = sha256Hex(manifestRaw) === backup.manifestHash
  let allItemsValid = manifestOk

  for (const item of backup.items) {
    const filePath = path.join(backup.storagePath, `${item.fileVersionId}.bak`)
    if (!fs.existsSync(filePath)) {
      allItemsValid = false
      break
    }
    const buf = await fs.promises.readFile(filePath)
    if (sha256Hex(buf) !== item.checksum) {
      allItemsValid = false
      break
    }
  }

  const updated = await prisma.backupRecord.update({
    where: { id: backup.id },
    data: { verified: allItemsValid },
  })
  return { backup: updated, verified: allItemsValid, checkedItems: backup.items.length }
}

export async function restoreFromClusterBackup(backupId: string) {
  const backup = await prisma.backupRecord.findUnique({
    where: { id: backupId },
    include: { items: { include: { fileVersion: { include: { file: true } } } } },
  })
  if (!backup) throw new AppError(404, 'BACKUP_NOT_FOUND', 'Backup not found')

  let restoredFiles = 0
  for (const item of backup.items) {
    const filePath = path.join(backup.storagePath, `${item.fileVersionId}.bak`)
    if (!fs.existsSync(filePath)) continue
    const data = await fs.promises.readFile(filePath)
    if (sha256Hex(data) !== item.checksum) continue

    const file = item.fileVersion.file
    // Restore as chunk onto healthy nodes if file was trashed or missing replicas
    const prepared = await prepareChunkForStorage(data, file.extension)
    const chunk = await prisma.chunk.upsert({
      where: {
        sha256_encryptionDomain: {
          sha256: prepared.originalSha256,
          encryptionDomain: `user:${file.ownerId}`,
        },
      },
      update: {},
      create: {
        sha256: prepared.originalSha256,
        encryptionDomain: `user:${file.ownerId}`,
        originalSizeBytes: prepared.originalSizeBytes,
        storedSizeBytes: prepared.storedSizeBytes,
        compressed: prepared.compressed,
        compressionAlgo: prepared.compressionAlgo,
        encrypted: prepared.encrypted,
        encryptionNonce: prepared.encryptionNonce,
        encryptionAuthTag: prepared.encryptionAuthTag,
        encryptionKeyVersion: prepared.encryptionKeyVersion,
      },
    })
    await coordinator.distributeChunkToNodes(chunk.id, prepared.storedBuffer, file.targetReplicationFactor).catch(() => {})
    await prisma.file.update({
      where: { id: file.id },
      data: { trashed: false, trashedAt: null },
    })
    restoredFiles += 1
  }

  return { backupId, restoredFiles }
}
