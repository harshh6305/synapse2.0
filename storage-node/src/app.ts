import express from 'express'
import helmet from 'helmet'
import type { StorageNodeEngine } from './storageEngine.js'

export function createStorageNodeApp(engine: StorageNodeEngine, internalSecret: string) {
  const app = express()
  app.use(helmet())

  app.use((req, res, next) => {
    engine.activeConnections += 1
    res.on('finish', () => {
      engine.activeConnections = Math.max(0, engine.activeConnections - 1)
    })
    next()
  })

  // Public health check returns minimal status only
  app.get('/internal/health', (_req, res) => {
    res.json({
      success: true,
      nodeId: engine.nodeId,
      status: engine.draining ? 'draining' : 'online',
      timestamp: new Date().toISOString(),
    })
  })

  // Authenticate all internal chunk and control APIs
  app.use('/internal', (req, res, next) => {
    if (req.headers['x-synapse-internal-secret'] !== internalSecret) {
      return res.status(403).json({ success: false, error: 'FORBIDDEN_INTERNAL_API' })
    }
    return next()
  })

  app.put(
    '/internal/chunks/:chunkId',
    express.raw({ type: 'application/octet-stream', limit: '64mb' }),
    async (req, res) => {
      try {
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '')
        const expectedSha = req.headers['x-chunk-sha256'] as string | undefined
        const result = await engine.putChunk(String(req.params.chunkId), buf, expectedSha)
        return res.status(201).json({ success: true, data: result })
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'UPLOAD_FAILED'
        const status = msg === 'INVALID_CHUNK_ID' || msg === 'PATH_TRAVERSAL_BLOCKED' ? 400 : 500
        return res.status(status).json({ success: false, error: msg })
      }
    }
  )

  app.get('/internal/chunks/:chunkId', async (req, res) => {
    try {
      const buf = await engine.getChunk(String(req.params.chunkId))
      res.setHeader('Content-Type', 'application/octet-stream')
      return res.send(buf)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'NOT_FOUND'
      const status = msg === 'INVALID_CHUNK_ID' ? 400 : 404
      return res.status(status).json({ success: false, error: msg })
    }
  })

  app.head('/internal/chunks/:chunkId', async (req, res) => {
    try {
      const info = await engine.headChunk(String(req.params.chunkId))
      if (!info.exists) return res.status(404).end()
      res.setHeader('Content-Length', String(info.sizeBytes))
      return res.status(200).end()
    } catch {
      return res.status(400).end()
    }
  })

  app.delete('/internal/chunks/:chunkId', async (req, res) => {
    try {
      const deleted = await engine.deleteChunk(String(req.params.chunkId))
      return res.json({ success: true, deleted })
    } catch {
      return res.status(400).json({ success: false, error: 'INVALID_CHUNK_ID' })
    }
  })

  app.post('/internal/chunks/:chunkId/verify', express.json(), async (req, res) => {
    try {
      const result = await engine.verifyChunk(
        String(req.params.chunkId),
        req.body?.expectedSha256 as string | undefined
      )
      return res.json({ success: true, data: result })
    } catch {
      return res.status(404).json({ success: false, error: 'CHUNK_NOT_FOUND' })
    }
  })

  app.get('/internal/chunks', async (_req, res) => {
    const chunks = await engine.listChunks()
    return res.json({ success: true, data: chunks })
  })

  app.get('/internal/metrics', async (_req, res) => {
    const metrics = await engine.getMetrics()
    return res.json({ success: true, data: metrics })
  })

  app.post('/internal/node/drain', express.json(), (req, res) => {
    engine.draining = req.body?.drain !== false
    return res.json({ success: true, nodeId: engine.nodeId, draining: engine.draining })
  })

  return app
}
