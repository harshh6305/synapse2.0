import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Router } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { env } from '../../config/env.js'
import { prisma } from '../../config/prisma.js'
import { authenticate, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { generateSecureToken, hashPassword, sha256Hex, verifyPassword } from '../../utils/crypto.js'
import { AppError, sendSuccess } from '../../utils/response.js'
import { recordAuditEvent } from '../security/audit.service.js'
import * as filesService from './files.service.js'

const uploadTmpDir = path.join(os.tmpdir(), 'synapse-uploads')
fs.mkdirSync(uploadTmpDir, { recursive: true })

const upload = multer({
  dest: uploadTmpDir,
  limits: { fileSize: env.MAX_FILE_SIZE_MB * 1024 * 1024 },
})

const router = Router()

async function checkFileAccess(fileId: string, userId: string, role: string) {
  const file = await prisma.file.findUnique({
    where: { id: fileId },
    include: { permissions: true },
  })
  if (!file) throw new AppError(404, 'FILE_NOT_FOUND', 'File not found')
  if (role === 'ADMIN' || file.ownerId === userId) return file
  const perm = file.permissions.find((p) => p.userId === userId)
  if (!perm) throw new AppError(403, 'FORBIDDEN', 'You do not have access to this file')
  return file
}

// Public shared token resolution (supports password protection, expiration, revocation & quarantine checks)
router.get('/shared/link/:token', async (req, res, next) => {
  try {
    const tokenHash = sha256Hex(String(req.params.token))
    const share = await prisma.fileShare.findUnique({
      where: { tokenHash },
      include: { file: true },
    })
    if (!share || share.revoked || share.file.trashed || share.file.scanStatus === 'QUARANTINED') {
      throw new AppError(404, 'SHARE_UNAVAILABLE', 'Share link is invalid, revoked, or quarantined')
    }
    if (share.expiresAt && share.expiresAt < new Date()) {
      throw new AppError(410, 'SHARE_EXPIRED', 'Share link has expired')
    }
    if (share.passwordHash) {
      const provided = String(req.headers['x-share-password'] || req.query.password || '')
      if (!provided || !(await verifyPassword(provided, share.passwordHash))) {
        throw new AppError(401, 'SHARE_PASSWORD_REQUIRED', 'Valid share password required')
      }
    }

    await prisma.fileShare.update({
      where: { id: share.id },
      data: { accessCount: { increment: 1 } },
    })

    const { buffer } = await filesService.reconstructFileBuffers(share.fileId)
    res.setHeader('Content-Disposition', `attachment; filename="${share.file.sanitizedName}"`)
    res.setHeader('Content-Type', share.file.mimeType)
    return res.send(buffer)
  } catch (err) {
    return next(err)
  }
})

router.use(['/files', '/folders', '/shares'], authenticate)

router.get('/files', async (req, res, next) => {
  try {
    const trashed = req.query.trashed === 'true'
    const favorite = req.query.favorite === 'true' ? true : undefined
    const folderId = req.query.folderId ? String(req.query.folderId) : undefined

    const files = await prisma.file.findMany({
      where: {
        ...(req.user!.role === 'ADMIN' ? {} : { ownerId: req.user!.sub }),
        trashed,
        ...(favorite !== undefined ? { favorite } : {}),
        ...(folderId !== undefined ? { folderId } : {}),
      },
      include: {
        owner: { select: { name: true, email: true } },
        versions: { orderBy: { versionNumber: 'desc' }, take: 5 },
      },
      orderBy: { updatedAt: 'desc' },
    })
    return sendSuccess(res, files)
  } catch (err) {
    return next(err)
  }
})

router.post(
  '/files/upload',
  requireRole('ADMIN', 'USER'),
  upload.single('file'),
  async (req, res, next) => {
    const tempPath = req.file?.path
    try {
      if (!req.file) throw new AppError(400, 'MISSING_FILE', 'No file uploaded')
      const result = await filesService.processDistributedUploadFromFilePath({
        userId: req.user!.sub,
        filePath: req.file.path,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        folderId: req.body.folderId || null,
        replicationFactor: req.body.replicationFactor ? Number(req.body.replicationFactor) : undefined,
      })
      return sendSuccess(res, result, 'File uploaded and distributed across storage nodes', 201)
    } catch (err) {
      return next(err)
    } finally {
      if (tempPath) await fs.promises.unlink(tempPath).catch(() => {})
    }
  }
)

// Resumable Multipart Upload Endpoints
router.post('/files/uploads/init', requireRole('ADMIN', 'USER'), async (req, res, next) => {
  try {
    const { fileName, mimeType, totalSizeBytes, folderId } = req.body
    const totalParts = Math.max(1, Math.ceil(Number(totalSizeBytes) / env.CHUNK_SIZE_BYTES))
    const session = await prisma.uploadSession.create({
      data: {
        userId: req.user!.sub,
        fileName: filesService.sanitizeFilename(fileName || 'upload.bin'),
        mimeType: mimeType || 'application/octet-stream',
        totalSizeBytes: BigInt(totalSizeBytes || 0),
        chunkSizeBytes: env.CHUNK_SIZE_BYTES,
        totalParts,
        folderId: folderId || null,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    })
    return sendSuccess(res, session, 'Upload session initialized', 201)
  } catch (err) {
    return next(err)
  }
})

router.put(
  '/files/uploads/:id/parts/:partNumber',
  requireRole('ADMIN', 'USER'),
  upload.single('part'),
  async (req, res, next) => {
    try {
      const session = await prisma.uploadSession.findUnique({ where: { id: String(req.params.id) } })
      if (!session || session.userId !== req.user!.sub) {
        throw new AppError(404, 'UPLOAD_SESSION_NOT_FOUND', 'Upload session not found')
      }
      if (!req.file) throw new AppError(400, 'MISSING_PART', 'Part payload missing')

      const partNum = Number(req.params.partNumber)
      const partDest = path.join(uploadTmpDir, `${session.id}.part.${partNum}`)
      await fs.promises.rename(req.file.path, partDest)
      const buf = await fs.promises.readFile(partDest)
      const partRecord = await prisma.uploadSessionPart.upsert({
        where: { sessionId_partNumber: { sessionId: session.id, partNumber: partNum } },
        update: { sizeBytes: buf.length, sha256: sha256Hex(buf) },
        create: { sessionId: session.id, partNumber: partNum, sizeBytes: buf.length, sha256: sha256Hex(buf) },
      })
      return sendSuccess(res, partRecord, `Part ${partNum} uploaded`)
    } catch (err) {
      return next(err)
    }
  }
)

router.post('/files/uploads/:id/complete', requireRole('ADMIN', 'USER'), async (req, res, next) => {
  const assembledPath = path.join(uploadTmpDir, `${String(req.params.id)}.assembled`)
  try {
    const session = await prisma.uploadSession.findUnique({
      where: { id: String(req.params.id) },
      include: { parts: { orderBy: { partNumber: 'asc' } } },
    })
    if (!session || session.userId !== req.user!.sub) {
      throw new AppError(404, 'UPLOAD_SESSION_NOT_FOUND', 'Upload session not found')
    }

    const writeStream = fs.createWriteStream(assembledPath)
    let totalSize = 0
    for (const p of session.parts) {
      const partPath = path.join(uploadTmpDir, `${session.id}.part.${p.partNumber}`)
      const buf = await fs.promises.readFile(partPath)
      writeStream.write(buf)
      totalSize += buf.length
      await fs.promises.unlink(partPath).catch(() => {})
    }
    await new Promise<void>((resolve) => writeStream.end(resolve))

    const result = await filesService.processDistributedUploadFromFilePath({
      userId: req.user!.sub,
      filePath: assembledPath,
      originalName: session.fileName,
      mimeType: session.mimeType,
      sizeBytes: totalSize,
      folderId: session.folderId,
    })

    await prisma.uploadSession.update({ where: { id: session.id }, data: { status: 'COMPLETED' } })
    return sendSuccess(res, result, 'Multipart upload finalized', 201)
  } catch (err) {
    return next(err)
  } finally {
    await fs.promises.unlink(assembledPath).catch(() => {})
  }
})

router.delete('/files/uploads/:id', requireRole('ADMIN', 'USER'), async (req, res, next) => {
  try {
    await prisma.uploadSession.updateMany({
      where: { id: String(req.params.id), userId: req.user!.sub },
      data: { status: 'CANCELLED' },
    })
    return sendSuccess(res, { cancelled: true })
  } catch (err) {
    return next(err)
  }
})

router.get('/files/:id', async (req, res, next) => {
  try {
    const file = await checkFileAccess(String(req.params.id), req.user!.sub, req.user!.role)
    return sendSuccess(res, file)
  } catch (err) {
    return next(err)
  }
})

router.get('/files/:id/download', async (req, res, next) => {
  try {
    await checkFileAccess(String(req.params.id), req.user!.sub, req.user!.role)
    const { file, buffer } = await filesService.reconstructFileBuffers(String(req.params.id))
    await recordAuditEvent({
      userId: req.user!.sub,
      action: 'FILE_DOWNLOAD',
      resourceId: file.id,
      resource: file.sanitizedName,
      ipAddress: req.ip,
    })
    res.setHeader('Content-Disposition', `attachment; filename="${file.sanitizedName}"`)
    res.setHeader('Content-Type', file.mimeType)
    return res.send(buffer)
  } catch (err) {
    return next(err)
  }
})

router.get('/files/:id/preview', async (req, res, next) => {
  try {
    await checkFileAccess(String(req.params.id), req.user!.sub, req.user!.role)
    const { file, buffer } = await filesService.reconstructFileBuffers(String(req.params.id))
    const isText = file.mimeType.startsWith('text/') || ['txt', 'csv', 'json', 'md'].includes(file.extension)
    return sendSuccess(res, {
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      textPreview: isText ? buffer.toString('utf8', 0, 16384) : null,
      sizeBytes: file.sizeBytes,
    })
  } catch (err) {
    return next(err)
  }
})

router.patch('/files/:id', requireRole('ADMIN', 'USER'), async (req, res, next) => {
  try {
    const file = await checkFileAccess(String(req.params.id), req.user!.sub, req.user!.role)
    const updated = await prisma.file.update({
      where: { id: file.id },
      data: {
        ...(req.body.name ? { name: req.body.name, sanitizedName: filesService.sanitizeFilename(req.body.name) } : {}),
        ...(req.body.favorite !== undefined ? { favorite: Boolean(req.body.favorite) } : {}),
        ...(req.body.folderId !== undefined ? { folderId: req.body.folderId } : {}),
      },
    })
    return sendSuccess(res, updated, 'File updated')
  } catch (err) {
    return next(err)
  }
})

router.delete('/files/:id', requireRole('ADMIN', 'USER'), async (req, res, next) => {
  try {
    const file = await checkFileAccess(String(req.params.id), req.user!.sub, req.user!.role)
    const permanent = req.query.permanent === 'true'

    if (permanent) {
      const versions = await prisma.fileVersion.findMany({
        where: { fileId: file.id },
        include: { chunkMappings: true },
      })
      const chunkIds = versions.flatMap((v) => v.chunkMappings.map((m) => m.chunkId))
      await prisma.file.delete({ where: { id: file.id } })
      for (const cid of chunkIds) {
        await prisma.chunk.updateMany({ where: { id: cid }, data: { refCount: { decrement: 1 } } })
      }
      await prisma.user.update({
        where: { id: file.ownerId },
        data: { storageUsedBytes: { decrement: file.sizeBytes } },
      })
      await filesService.garbageCollectOrphanChunks()
      return sendSuccess(res, { deleted: true, permanent: true })
    }

    const trashed = await prisma.file.update({
      where: { id: file.id },
      data: { trashed: true, trashedAt: new Date() },
    })
    return sendSuccess(res, trashed, 'Moved to Recycle Bin')
  } catch (err) {
    return next(err)
  }
})

router.post('/files/:id/restore', requireRole('ADMIN', 'USER'), async (req, res, next) => {
  try {
    const file = await checkFileAccess(String(req.params.id), req.user!.sub, req.user!.role)
    const restored = await prisma.file.update({
      where: { id: file.id },
      data: { trashed: false, trashedAt: null },
    })
    return sendSuccess(res, restored, 'File restored from Recycle Bin')
  } catch (err) {
    return next(err)
  }
})

router.get('/files/:id/chunks', async (req, res, next) => {
  try {
    const file = await checkFileAccess(String(req.params.id), req.user!.sub, req.user!.role)
    if (!file.currentVersionId) return sendSuccess(res, [])
    const mappings = await prisma.fileChunkMapping.findMany({
      where: { fileVersionId: file.currentVersionId },
      orderBy: { sequenceIndex: 'asc' },
      include: { chunk: { include: { replicas: true } } },
    })
    return sendSuccess(res, mappings)
  } catch (err) {
    return next(err)
  }
})

router.get('/files/:id/versions', async (req, res, next) => {
  try {
    const file = await checkFileAccess(String(req.params.id), req.user!.sub, req.user!.role)
    const versions = await prisma.fileVersion.findMany({
      where: { fileId: file.id },
      orderBy: { versionNumber: 'desc' },
      include: { modifiedBy: { select: { name: true, email: true } } },
    })
    return sendSuccess(res, versions)
  } catch (err) {
    return next(err)
  }
})

router.post('/files/:id/versions/:versionId/restore', requireRole('ADMIN', 'USER'), async (req, res, next) => {
  try {
    const file = await checkFileAccess(String(req.params.id), req.user!.sub, req.user!.role)
    const targetVer = await prisma.fileVersion.findFirst({
      where: { id: String(req.params.versionId), fileId: file.id },
    })
    if (!targetVer) throw new AppError(404, 'VERSION_NOT_FOUND', 'Target version not found')
    const updated = await prisma.file.update({
      where: { id: file.id },
      data: { currentVersionId: targetVer.id, sizeBytes: targetVer.sizeBytes, sha256: targetVer.sha256 },
    })
    return sendSuccess(res, updated, `Restored to version v${targetVer.versionNumber}`)
  } catch (err) {
    return next(err)
  }
})

// Sharing Routes
const createShareSchema = z.object({
  permission: z.enum(['VIEWER', 'DOWNLOAD', 'EDITOR']).default('VIEWER'),
  password: z.string().min(4).optional(),
  expiresInHours: z.coerce.number().int().positive().optional(),
})

router.post('/files/:id/share', requireRole('ADMIN', 'USER'), validateBody(createShareSchema), async (req, res, next) => {
  try {
    const file = await checkFileAccess(String(req.params.id), req.user!.sub, req.user!.role)
    if (file.scanStatus === 'QUARANTINED') {
      throw new AppError(423, 'FILE_QUARANTINED', 'Quarantined files cannot be shared')
    }

    const rawToken = generateSecureToken(24)
    const tokenHash = sha256Hex(rawToken)
    const passwordHash = req.body.password ? await hashPassword(req.body.password) : null
    const expiresAt = req.body.expiresInHours
      ? new Date(Date.now() + req.body.expiresInHours * 3600 * 1000)
      : null

    const share = await prisma.fileShare.create({
      data: {
        fileId: file.id,
        createdById: req.user!.sub,
        tokenHash,
        permission: req.body.permission,
        passwordHash,
        expiresAt,
      },
    })

    return sendSuccess(
      res,
      {
        shareId: share.id,
        shareUrl: `${env.BACKEND_URL}/api/shared/link/${rawToken}`,
        token: rawToken,
        permission: share.permission,
        expiresAt: share.expiresAt,
      },
      'Share link generated',
      201
    )
  } catch (err) {
    return next(err)
  }
})

router.get('/files/:id/shares', async (req, res, next) => {
  try {
    const file = await checkFileAccess(String(req.params.id), req.user!.sub, req.user!.role)
    const shares = await prisma.fileShare.findMany({
      where: { fileId: file.id, revoked: false },
      orderBy: { createdAt: 'desc' },
    })
    return sendSuccess(res, shares)
  } catch (err) {
    return next(err)
  }
})

router.delete('/shares/:id', requireRole('ADMIN', 'USER'), async (req, res, next) => {
  try {
    await prisma.fileShare.updateMany({
      where: { id: String(req.params.id), createdById: req.user!.sub },
      data: { revoked: true },
    })
    return sendSuccess(res, { revoked: true })
  } catch (err) {
    return next(err)
  }
})

// Folders Routes
router.get('/folders', async (req, res, next) => {
  try {
    const folders = await prisma.folder.findMany({
      where: { ownerId: req.user!.sub, trashed: false },
      orderBy: { name: 'asc' },
    })
    return sendSuccess(res, folders)
  } catch (err) {
    return next(err)
  }
})

router.post('/folders', requireRole('ADMIN', 'USER'), async (req, res, next) => {
  try {
    const name = filesService.sanitizeFilename(String(req.body.name || 'New Folder'))
    const folder = await prisma.folder.create({
      data: {
        name,
        parentId: req.body.parentId || null,
        ownerId: req.user!.sub,
      },
    })
    return sendSuccess(res, folder, 'Folder created', 201)
  } catch (err) {
    return next(err)
  }
})

router.patch('/folders/:id', requireRole('ADMIN', 'USER'), async (req, res, next) => {
  try {
    const folder = await prisma.folder.updateMany({
      where: { id: String(req.params.id), ownerId: req.user!.sub },
      data: { name: filesService.sanitizeFilename(String(req.body.name || 'Folder')) },
    })
    return sendSuccess(res, folder)
  } catch (err) {
    return next(err)
  }
})

router.delete('/folders/:id', requireRole('ADMIN', 'USER'), async (req, res, next) => {
  try {
    await prisma.folder.updateMany({
      where: { id: String(req.params.id), ownerId: req.user!.sub },
      data: { trashed: true, trashedAt: new Date() },
    })
    return sendSuccess(res, { deleted: true })
  } catch (err) {
    return next(err)
  }
})

export default router
