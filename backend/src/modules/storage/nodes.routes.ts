import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/prisma.js'
import { authenticate, authenticateInternalService, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { AppError, sendSuccess } from '../../utils/response.js'
import { coordinator } from './coordinator.service.js'
import { storageNodeClient } from './nodeClient.js'

const router = Router()

const heartbeatSchema = z.object({
  nodeId: z.string().min(2),
  endpointUrl: z.string().url().optional(),
  port: z.coerce.number().int().positive().optional(),
  status: z.string().default('online'),
  cpuUsage: z.coerce.number().min(0).max(100),
  memoryUsage: z.coerce.number().min(0).max(100),
  availableStorage: z.coerce.number().min(0),
  usedStorage: z.coerce.number().min(0).optional(),
  totalStorage: z.coerce.number().positive().optional(),
  activeConnections: z.coerce.number().int().min(0).default(0),
  latency: z.coerce.number().min(0).default(1),
})

// Internal authenticated endpoints for storage node services
router.post(
  '/nodes/:id/heartbeat',
  authenticateInternalService,
  validateBody(heartbeatSchema),
  async (req, res, next) => {
    try {
      const node = await coordinator.recordHeartbeat({
        ...req.body,
        nodeId: String(req.params.id),
      })
      return sendSuccess(res, node, 'Heartbeat recorded')
    } catch (err) {
      return next(err)
    }
  }
)

router.post('/nodes/register', authenticateInternalService, async (req, res, next) => {
  try {
    const node = await coordinator.recordHeartbeat({
      nodeId: req.body.nodeId,
      endpointUrl: req.body.endpointUrl,
      port: req.body.port || 5001,
      status: 'online',
      cpuUsage: req.body.cpuUsage ?? 10,
      memoryUsage: req.body.memoryUsage ?? 20,
      availableStorage: req.body.availableStorage ?? 10737418240,
      activeConnections: 0,
      latency: 2,
    })
    return sendSuccess(res, node, 'Storage node registered', 201)
  } catch (err) {
    return next(err)
  }
})

// Authenticated Frontend APIs
router.get('/nodes', authenticate, async (_req, res, next) => {
  try {
    const nodes = await prisma.storageNode.findMany({
      include: { _count: { select: { replicas: true } } },
      orderBy: { id: 'asc' },
    })
    return sendSuccess(res, nodes)
  } catch (err) {
    return next(err)
  }
})

router.get('/nodes/:id', authenticate, async (req, res, next) => {
  try {
    const node = await prisma.storageNode.findUnique({
      where: { id: String(req.params.id) },
      include: {
        heartbeats: { orderBy: { recordedAt: 'desc' }, take: 24 },
        _count: { select: { replicas: true } },
      },
    })
    if (!node) throw new AppError(404, 'NODE_NOT_FOUND', 'Storage node not found')
    return sendSuccess(res, node)
  } catch (err) {
    return next(err)
  }
})

router.get('/nodes/:id/metrics', authenticate, async (req, res, next) => {
  try {
    const metrics = await prisma.nodeHeartbeat.findMany({
      where: { nodeId: String(req.params.id) },
      orderBy: { recordedAt: 'desc' },
      take: 30,
    })
    return sendSuccess(res, metrics.reverse())
  } catch (err) {
    return next(err)
  }
})

router.get('/nodes/:id/chunks', authenticate, async (req, res, next) => {
  try {
    const replicas = await prisma.chunkReplica.findMany({
      where: { nodeId: String(req.params.id) },
      include: { chunk: true },
      take: 100,
    })
    return sendSuccess(res, replicas)
  } catch (err) {
    return next(err)
  }
})

router.post('/nodes/:id/drain', authenticate, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const node = await prisma.storageNode.findUnique({ where: { id: String(req.params.id) } })
    if (!node) throw new AppError(404, 'NODE_NOT_FOUND', 'Storage node not found')
    await storageNodeClient.drainNode(node.endpointUrl, true).catch(() => false)
    const updated = await prisma.storageNode.update({
      where: { id: node.id },
      data: { status: 'DRAINING' },
    })
    return sendSuccess(res, updated, `Node ${node.id} set to DRAINING`)
  } catch (err) {
    return next(err)
  }
})

router.post('/nodes/:id/rebalance', authenticate, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const nodeId = String(req.params.id)
    const result = await coordinator.triggerAutomaticRecovery(nodeId, false)
    return sendSuccess(res, result, 'Rebalance triggered')
  } catch (err) {
    return next(err)
  }
})

router.delete('/nodes/:id', authenticate, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const nodeId = String(req.params.id)
    await prisma.storageNode.delete({ where: { id: nodeId } })
    await coordinator.syncRingFromDatabase()
    return sendSuccess(res, { deleted: true, nodeId }, 'Node removed from cluster')
  } catch (err) {
    return next(err)
  }
})

router.get('/network/topology', authenticate, async (_req, res, next) => {
  try {
    const nodes = await prisma.storageNode.findMany({ orderBy: { id: 'asc' } })
    return sendSuccess(res, {
      coordinator: { id: 'coordinator', status: 'ONLINE' },
      storageNodes: nodes,
    })
  } catch (err) {
    return next(err)
  }
})

router.get('/network/hash-ring', authenticate, async (_req, res, next) => {
  try {
    await coordinator.syncRingFromDatabase()
    return sendSuccess(res, coordinator.hashRing.exportSnapshot())
  } catch (err) {
    return next(err)
  }
})

export default router
