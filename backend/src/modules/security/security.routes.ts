import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/prisma.js'
import { authenticate, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { AppError, sendSuccess } from '../../utils/response.js'
import { reconstructFileBuffers } from '../files/files.service.js'
import { scanBufferWithClamAV } from './clamav.service.js'

const router = Router()
router.use(['/security', '/audit-logs'], authenticate)

router.get('/security/overview', async (_req, res, next) => {
  try {
    const [openThreats, quarantinedFiles, encryptedFiles, totalFiles, recentEvents] = await Promise.all([
      prisma.securityEvent.count({ where: { status: { in: ['OPEN', 'INVESTIGATING'] } } }),
      prisma.file.count({ where: { scanStatus: 'QUARANTINED' } }),
      prisma.file.count({ where: { trashed: false, encrypted: true } }),
      prisma.file.count({ where: { trashed: false } }),
      prisma.securityEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
    ])

    const encryptionCoveragePct = totalFiles > 0 ? Number(((encryptedFiles / totalFiles) * 100).toFixed(1)) : 100
    return sendSuccess(res, {
      openThreats,
      quarantinedFiles,
      encryptionCoveragePct,
      totalFiles,
      recentEvents,
    })
  } catch (err) {
    return next(err)
  }
})

router.get('/security/events', requireRole('ADMIN'), async (_req, res, next) => {
  try {
    const events = await prisma.securityEvent.findMany({
      include: {
        user: { select: { name: true, email: true } },
        file: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    })
    return sendSuccess(res, events)
  } catch (err) {
    return next(err)
  }
})

const patchEventSchema = z.object({
  status: z.enum(['OPEN', 'INVESTIGATING', 'MITIGATED', 'RESOLVED']),
})

router.patch('/security/events/:id', requireRole('ADMIN'), validateBody(patchEventSchema), async (req, res, next) => {
  try {
    const updated = await prisma.securityEvent.update({
      where: { id: String(req.params.id) },
      data: {
        status: req.body.status,
        ...(req.body.status === 'RESOLVED' ? { resolvedAt: new Date() } : {}),
      },
    })
    return sendSuccess(res, updated, 'Security event updated')
  } catch (err) {
    return next(err)
  }
})

router.post('/security/scan/:fileId', async (req, res, next) => {
  try {
    const fileId = String(req.params.fileId)
    const file = await prisma.file.findUnique({ where: { id: fileId } })
    if (!file) throw new AppError(404, 'FILE_NOT_FOUND', 'File not found')
    if (req.user!.role !== 'ADMIN' && file.ownerId !== req.user!.sub) {
      throw new AppError(403, 'FORBIDDEN', 'Unauthorized')
    }

    const { buffer } = await reconstructFileBuffers(fileId)
    const scanRes = await scanBufferWithClamAV(buffer)

    const updated = await prisma.file.update({
      where: { id: fileId },
      data: { scanStatus: scanRes.status },
    })

    if (scanRes.status === 'QUARANTINED') {
      await prisma.securityEvent.create({
        data: {
          eventType: 'MALWARE_DETECTED',
          severity: 'CRITICAL',
          userId: req.user!.sub,
          fileId,
          detectionReason: scanRes.reason || 'ClamAV malware signature detected',
        },
      })
    }

    return sendSuccess(res, { file: updated, scanResult: scanRes })
  } catch (err) {
    return next(err)
  }
})

router.get('/security/sessions', async (req, res, next) => {
  try {
    const sessions = await prisma.userSession.findMany({
      where: { userId: req.user!.sub, revoked: false, expiresAt: { gt: new Date() } },
      orderBy: { lastActiveAt: 'desc' },
    })
    return sendSuccess(res, sessions)
  } catch (err) {
    return next(err)
  }
})

router.delete('/security/sessions/:id', async (req, res, next) => {
  try {
    const sessionId = String(req.params.id)
    await prisma.$transaction([
      prisma.userSession.updateMany({
        where: { id: sessionId, ...(req.user!.role === 'ADMIN' ? {} : { userId: req.user!.sub }) },
        data: { revoked: true },
      }),
      prisma.refreshToken.updateMany({
        where: { sessionId },
        data: { revoked: true },
      }),
    ])
    return sendSuccess(res, { revoked: true })
  } catch (err) {
    return next(err)
  }
})

router.get('/audit-logs', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1))
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)))
    const where = req.user!.role === 'ADMIN' ? {} : { userId: req.user!.sub }

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: { user: { select: { name: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.auditLog.count({ where }),
    ])

    return sendSuccess(res, { items: logs, total, page, limit })
  } catch (err) {
    return next(err)
  }
})

export default router
