import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/prisma.js'
import { authenticate, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { sendSuccess } from '../../utils/response.js'
import { garbageCollectOrphanChunks } from '../files/files.service.js'
import { coordinator } from '../storage/coordinator.service.js'

const router = Router()
router.use(['/optimization', '/analytics'], authenticate)

router.get('/optimization/overview', async (_req, res, next) => {
  try {
    const [chunks, dedupRecords, compressionRecords, filesByTier] = await Promise.all([
      prisma.chunk.findMany({ select: { originalSizeBytes: true, storedSizeBytes: true, refCount: true } }),
      prisma.deduplicationRecord.findMany(),
      prisma.compressionRecord.findMany(),
      prisma.file.groupBy({
        by: ['tier'],
        where: { trashed: false },
        _count: { _all: true },
        _sum: { sizeBytes: true },
      }),
    ])

    const logicalBytes = chunks.reduce((acc, c) => acc + c.originalSizeBytes * c.refCount, 0)
    const physicalBytes = chunks.reduce((acc, c) => acc + c.storedSizeBytes, 0)
    const dedupSavedBytes = dedupRecords.reduce((acc, d) => acc + Number(d.savedBytes), 0)
    const compressionSavedBytes = compressionRecords.reduce(
      (acc, c) => acc + Math.max(0, c.originalBytes - c.compressedBytes),
      0
    )

    return sendSuccess(res, {
      logicalBytes,
      physicalBytes,
      dedupSavedBytes,
      compressionSavedBytes,
      dedupHits: dedupRecords.reduce((acc, d) => acc + d.dedupHits, 0),
      tiers: filesByTier,
    })
  } catch (err) {
    return next(err)
  }
})

router.get('/optimization/deduplication', async (_req, res, next) => {
  try {
    const records = await prisma.deduplicationRecord.findMany({
      include: { chunk: { select: { sha256: true, originalSizeBytes: true, refCount: true } } },
    })
    return sendSuccess(res, records)
  } catch (err) {
    return next(err)
  }
})

router.get('/optimization/compression', async (_req, res, next) => {
  try {
    const records = await prisma.compressionRecord.findMany({ take: 100, orderBy: { createdAt: 'desc' } })
    return sendSuccess(res, records)
  } catch (err) {
    return next(err)
  }
})

router.get('/optimization/tiers', async (_req, res, next) => {
  try {
    const [summary, migrations] = await Promise.all([
      prisma.file.groupBy({
        by: ['tier'],
        where: { trashed: false },
        _count: { _all: true },
        _sum: { sizeBytes: true },
      }),
      prisma.storageTier.findMany({ orderBy: { migratedAt: 'desc' }, take: 30 }),
    ])
    return sendSuccess(res, { summary, migrations })
  } catch (err) {
    return next(err)
  }
})

router.post('/optimization/scan', requireRole('ADMIN'), async (_req, res, next) => {
  try {
    const gc = await garbageCollectOrphanChunks()
    return sendSuccess(res, gc, 'Optimization & garbage collection sweep completed')
  } catch (err) {
    return next(err)
  }
})

router.post('/optimization/migrate', requireRole('ADMIN'), async (_req, res, next) => {
  try {
    const cutoffWarm = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const cutoffCold = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)

    const coldCandidates = await prisma.file.findMany({
      where: { trashed: false, tier: { not: 'COLD' }, lastAccessedAt: { lt: cutoffCold } },
    })
    for (const f of coldCandidates) {
      await prisma.$transaction([
        prisma.file.update({ where: { id: f.id }, data: { tier: 'COLD' } }),
        prisma.storageTier.create({
          data: { fileId: f.id, fromTier: f.tier, toTier: 'COLD', reason: 'Inactive > 90 days' },
        }),
      ])
    }

    const warmCandidates = await prisma.file.findMany({
      where: {
        trashed: false,
        tier: 'HOT',
        lastAccessedAt: { lt: cutoffWarm, gte: cutoffCold },
      },
    })
    for (const f of warmCandidates) {
      await prisma.$transaction([
        prisma.file.update({ where: { id: f.id }, data: { tier: 'WARM' } }),
        prisma.storageTier.create({
          data: { fileId: f.id, fromTier: 'HOT', toTier: 'WARM', reason: 'Inactive 30-90 days' },
        }),
      ])
    }

    return sendSuccess(res, {
      migratedToCold: coldCandidates.length,
      migratedToWarm: warmCandidates.length,
    })
  } catch (err) {
    return next(err)
  }
})

router.post('/optimization/rebalance', requireRole('ADMIN'), async (_req, res, next) => {
  try {
    const nodes = await prisma.storageNode.findMany({ where: { status: 'ONLINE' } })
    const overloaded = [...nodes].sort((a, b) => Number(b.usedStorageBytes) - Number(a.usedStorageBytes))[0]
    if (!overloaded) return sendSuccess(res, { rebalanced: false, reason: 'No active nodes' })
    const result = await coordinator.triggerAutomaticRecovery(overloaded.id, false)
    return sendSuccess(res, result, 'Cluster rebalancing completed')
  } catch (err) {
    return next(err)
  }
})

const lbAlgoSchema = z.object({
  algorithm: z.enum([
    'ROUND_ROBIN',
    'WEIGHTED_ROUND_ROBIN',
    'LEAST_CONNECTIONS',
    'CONSISTENT_HASHING',
    'RESOURCE_BASED',
  ]),
})

router.patch('/analytics/load-balancing', requireRole('ADMIN'), validateBody(lbAlgoSchema), async (req, res, next) => {
  try {
    await coordinator.setLoadBalancingAlgorithm(req.body.algorithm)
    return sendSuccess(res, { algorithm: req.body.algorithm }, 'Load balancing algorithm updated')
  } catch (err) {
    return next(err)
  }
})

export default router
