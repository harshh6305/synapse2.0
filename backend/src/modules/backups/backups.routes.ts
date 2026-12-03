import { Router } from 'express'
import { prisma } from '../../config/prisma.js'
import { authenticate, requireRole } from '../../middleware/auth.js'
import { sendSuccess } from '../../utils/response.js'
import * as backupsService from './backups.service.js'

const router = Router()
router.use('/backups', authenticate)

router.get('/backups', async (_req, res, next) => {
  try {
    const backups = await prisma.backupRecord.findMany({
      orderBy: { startedAt: 'desc' },
      include: { _count: { select: { items: true } } },
    })
    return sendSuccess(res, backups)
  } catch (err) {
    return next(err)
  }
})

router.post('/backups', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const type = req.body.backupType === 'FULL' ? 'FULL' : 'INCREMENTAL'
    const record = await backupsService.createClusterBackup(req.user!.sub, type)
    return sendSuccess(res, record, `${type} backup completed`, 201)
  } catch (err) {
    return next(err)
  }
})

router.post('/backups/:id/verify', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const result = await backupsService.verifyClusterBackup(String(req.params.id))
    return sendSuccess(res, result, result.verified ? 'Backup integrity verified' : 'Backup verification failed')
  } catch (err) {
    return next(err)
  }
})

router.post('/backups/:id/restore', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const result = await backupsService.restoreFromClusterBackup(String(req.params.id))
    return sendSuccess(res, result, 'Backup restoration completed')
  } catch (err) {
    return next(err)
  }
})

export default router
