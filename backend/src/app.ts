import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import swaggerUi from 'swagger-ui-express'
import { env } from './config/env.js'
import { metricsMiddleware, metricsRegistry } from './config/metrics.js'
import { prisma } from './config/prisma.js'
import { openApiSpec } from './config/swagger.js'
import { errorHandler } from './middleware/errorHandler.js'
import { apiRateLimiter } from './middleware/rateLimiter.js'
import { requestIdMiddleware } from './middleware/requestId.js'
import aiRoutes from './modules/ai/ai.routes.js'
import analyticsRoutes from './modules/analytics/analytics.routes.js'
import authRoutes from './modules/auth/auth.routes.js'
import backupsRoutes from './modules/backups/backups.routes.js'
import filesRoutes from './modules/files/files.routes.js'
import optimizationRoutes from './modules/optimization/optimization.routes.js'
import replicationRoutes from './modules/replication/replication.routes.js'
import securityRoutes from './modules/security/security.routes.js'
import nodesRoutes from './modules/storage/nodes.routes.js'
import usersRoutes from './modules/users/users.routes.js'
import { sendError, sendSuccess } from './utils/response.js'

export function createApp() {
  const app = express()

  app.use(requestIdMiddleware)
  app.use(helmet())
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true)
        const allowed = [env.FRONTEND_URL, 'http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173']
        if (
          allowed.includes(origin) ||
          (env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
        ) {
          return cb(null, true)
        }
        return cb(new Error('Not allowed by CORS'))
      },
      credentials: true,
    })
  )
  app.use(cookieParser())
  app.use(express.json({ limit: '10mb' }))
  app.use(express.urlencoded({ extended: true }))
  app.use(metricsMiddleware)
  app.use('/api', apiRateLimiter)

  // Health, Readiness & Prometheus Endpoints
  app.get('/health', (_req, res) => {
    return sendSuccess(res, {
      status: 'up',
      service: 'synapse-api-backend',
      timestamp: new Date().toISOString(),
    })
  })

  app.get('/ready', async (req, res) => {
    try {
      await prisma.$runCommandRaw({ ping: 1 })
      return sendSuccess(res, { status: 'ready', mongodb: 'connected' })
    } catch {
      return sendError(req, res, 503, 'DEPENDENCY_UNAVAILABLE', 'MongoDB is not reachable')
    }
  })

  app.get('/metrics', async (_req, res) => {
    res.set('Content-Type', metricsRegistry.contentType)
    res.end(await metricsRegistry.metrics())
  })

  // OpenAPI / Swagger
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec))
  app.get('/api/openapi.json', (_req, res) => res.json(openApiSpec))

  // API Modules
  app.use('/api/auth', authRoutes)
  app.use('/api/users', usersRoutes)
  app.use('/api', filesRoutes)
  app.use('/api', nodesRoutes)
  app.use('/api', replicationRoutes)
  app.use('/api', optimizationRoutes)
  app.use('/api', backupsRoutes)
  app.use('/api', securityRoutes)
  app.use('/api', analyticsRoutes)
  app.use('/api', aiRoutes)

  // Standardized 404
  app.use((req, res) => {
    return sendError(req, res, 404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`)
  })

  app.use(errorHandler)
  return app
}
