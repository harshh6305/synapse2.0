import { Router } from 'express'
import { env } from '../../config/env.js'
import { prisma } from '../../config/prisma.js'
import { authenticate } from '../../middleware/auth.js'
import { sendSuccess } from '../../utils/response.js'
import { coordinator } from '../storage/coordinator.service.js'

const router = Router()
router.use(['/analytics', '/notifications'], authenticate)

router.get('/analytics/dashboard', async (req, res, next) => {
  try {
    const [files, nodes, chunks, dedupRecords] = await Promise.all([
      prisma.file.findMany({
        where: { trashed: false, ...(req.user!.role === 'ADMIN' ? {} : { ownerId: req.user!.sub }) },
        select: { sizeBytes: true, category: true },
      }),
      prisma.storageNode.findMany({ orderBy: { id: 'asc' } }),
      prisma.chunk.findMany({ select: { originalSizeBytes: true, storedSizeBytes: true, refCount: true } }),
      prisma.deduplicationRecord.findMany(),
    ])

    const totalStorageBytes = nodes.reduce((acc, n) => acc + Number(n.totalStorageBytes), 0)
    const usedStorageBytes = nodes.reduce((acc, n) => acc + Number(n.usedStorageBytes), 0)
    const activeNodes = nodes.filter((n) => n.status === 'ONLINE' || n.status === 'DEGRADED').length
    const avgLatencyMs =
      activeNodes > 0
        ? Number(
            (
              nodes
                .filter((n) => n.status === 'ONLINE' || n.status === 'DEGRADED')
                .reduce((acc, n) => acc + n.latencyMs, 0) / activeNodes
            ).toFixed(1)
          )
        : 0
    const dedupSavingsBytes = dedupRecords.reduce((acc, d) => acc + Number(d.savedBytes), 0)
    const availabilityPct = nodes.length > 0 ? Number(((activeNodes / nodes.length) * 100).toFixed(2)) : 0

    return sendSuccess(res, {
      totalStorageBytes,
      usedStorageBytes,
      totalFiles: files.length,
      activeNodes,
      totalNodes: nodes.length,
      availabilityPercent: availabilityPct,
      dedupSavingsBytes,
      avgLatencyMs,
      totalChunks: chunks.length,
    })
  } catch (err) {
    return next(err)
  }
})

router.get('/analytics/storage', async (_req, res, next) => {
  try {
    const grouped = await prisma.file.groupBy({
      by: ['category'],
      where: { trashed: false },
      _sum: { sizeBytes: true },
      _count: { _all: true },
    })
    return sendSuccess(res, grouped)
  } catch (err) {
    return next(err)
  }
})

router.get('/analytics/network', async (_req, res, next) => {
  try {
    const metrics = await prisma.systemMetric.findMany({
      orderBy: { recordedAt: 'desc' },
      take: 48,
    })
    return sendSuccess(res, metrics.reverse())
  } catch (err) {
    return next(err)
  }
})

router.get('/analytics/performance', async (_req, res, next) => {
  try {
    const heartbeats = await prisma.nodeHeartbeat.findMany({
      orderBy: { recordedAt: 'desc' },
      take: 60,
    })
    return sendSuccess(res, heartbeats.reverse())
  } catch (err) {
    return next(err)
  }
})

router.get('/analytics/load-balancing', async (_req, res, next) => {
  try {
    const algorithm = await coordinator.getLoadBalancingAlgorithm()
    const candidates = await coordinator.syncRingFromDatabase()
    const eligible = coordinator.loadBalancer.filterEligibleNodes(candidates)
    const scores = coordinator.loadBalancer.scoreNodes(eligible)
    return sendSuccess(res, { algorithm, nodes: candidates, scores })
  } catch (err) {
    return next(err)
  }
})

router.get('/analytics/forecast', async (_req, res, next) => {
  try {
    const history = await prisma.systemMetric.findMany({
      orderBy: { recordedAt: 'asc' },
      take: 90,
    })

    if (history.length < 3) {
      return sendSuccess(res, {
        status: 'INSUFFICIENT_DATA',
        message: 'At least 3 historical daily storage observations are required for Linear Regression forecasting.',
        historicalCount: history.length,
        predictions: [],
      })
    }

    const totalCapacityBytes = (await prisma.storageNode.findMany()).reduce(
      (acc, n) => acc + Number(n.totalStorageBytes),
      0
    )

    const aiRes = await fetch(`${env.AI_SERVICE_URL}/forecast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        history: history.map((h) => ({
          timestamp: h.recordedAt.toISOString(),
          usedBytes: Number(h.physicalBytes),
        })),
        totalCapacityBytes,
      }),
      signal: AbortSignal.timeout(10_000),
    })

    if (!aiRes.ok) {
      return sendSuccess(res, { status: 'AI_SERVICE_UNAVAILABLE', historicalCount: history.length, predictions: [] })
    }

    const forecast = await aiRes.json()
    return sendSuccess(res, forecast)
  } catch (err) {
    return next(err)
  }
})

router.get('/notifications', async (req, res, next) => {
  try {
    const list = await prisma.notification.findMany({
      where: { userId: req.user!.sub },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    return sendSuccess(res, list)
  } catch (err) {
    return next(err)
  }
})

router.patch('/notifications/:id/read', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { id: String(req.params.id), userId: req.user!.sub },
      data: { read: true },
    })
    return sendSuccess(res, { read: true })
  } catch (err) {
    return next(err)
  }
})

router.post('/notifications/read-all', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.user!.sub, read: false },
      data: { read: true },
    })
    return sendSuccess(res, { readAll: true })
  } catch (err) {
    return next(err)
  }
})

export default router
