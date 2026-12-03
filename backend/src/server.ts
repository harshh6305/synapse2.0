import http from 'node:http'
import { Server as SocketIOServer } from 'socket.io'
import { createApp } from './app.js'
import { env } from './config/env.js'
import { logger } from './config/logger.js'
import { coordinator } from './modules/storage/coordinator.service.js'
import { verifyAccessToken } from './utils/crypto.js'

const app = createApp()
const server = http.createServer(app)

export const io = new SocketIOServer(server, {
  cors: {
    origin: [env.FRONTEND_URL, 'http://localhost:5173'],
    credentials: true,
  },
})

io.use((socket, next) => {
  const token = socket.handshake.auth?.token as string | undefined
  if (!token) {
    return next(new Error('Unauthorized socket connection'))
  }
  try {
    const payload = verifyAccessToken(token)
    socket.data.user = payload
    return next()
  } catch {
    return next(new Error('Invalid or expired access token'))
  }
})

io.on('connection', (socket) => {
  const user = socket.data.user
  if (user) {
    socket.join(`user:${user.sub}`)
    if (user.role === 'ADMIN') {
      socket.join('admins')
    }
  }
})

coordinator.setEventEmitter((event, payload) => {
  io.to('admins').emit(event, payload)
  if (event === 'node:heartbeat' || event === 'node:online' || event === 'node:offline') {
    io.emit(event, payload)
  }
})

coordinator.startHeartbeatMonitor()

server.listen(env.PORT, () => {
  logger.info('Synapse Backend API & Socket.IO listening', { port: env.PORT, env: env.NODE_ENV })
})
