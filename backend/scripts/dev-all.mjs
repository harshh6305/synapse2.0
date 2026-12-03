import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import dotenv from 'dotenv'

const backendDir = path.resolve(import.meta.dirname, '..')
const rootDir = path.resolve(backendDir, '..')
const storageNodeDir = path.resolve(rootDir, 'storage-node')

const rootEnvPath = path.join(rootDir, '.env')
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath })
}

// Rewrite Docker service hostnames to localhost when running directly on host via npm run dev
const hostEnv = { ...process.env }
if (hostEnv.REDIS_URL?.includes('//redis:')) {
  hostEnv.REDIS_URL = hostEnv.REDIS_URL.replace('//redis:', '//127.0.0.1:')
}
if (hostEnv.AI_SERVICE_URL?.includes('//ai-service:')) {
  hostEnv.AI_SERVICE_URL = hostEnv.AI_SERVICE_URL.replace('//ai-service:', '//127.0.0.1:')
}

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const sock = net.createConnection({ port, host })
    sock.setTimeout(1000)
    sock.on('connect', () => {
      sock.destroy()
      resolve(true)
    })
    sock.on('timeout', () => {
      sock.destroy()
      resolve(false)
    })
    sock.on('error', () => resolve(false))
  })
}

async function waitForPort(port, label, timeoutMs = 30000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await isPortOpen(port)) return true
    await new Promise((r) => setTimeout(r, 1000))
  }
  console.warn(`[SYNAPSE] Timed out waiting for ${label} on port ${port}`)
  return false
}

async function ensureInfra() {
  const redisUp = await isPortOpen(6379)

  if (!redisUp) {
    console.log('[SYNAPSE] Starting Redis container via Docker Compose...')
    const res = spawnSync('docker', ['compose', 'up', '-d', 'redis'], {
      cwd: rootDir,
      stdio: 'inherit',
      shell: true,
    })
    if (res.status !== 0) {
      console.error('[SYNAPSE] Could not start Redis automatically. Ensure Docker Desktop is running.')
    } else {
      await waitForPort(6379, 'Redis')
    }
  }

  const dbUrl = hostEnv.DATABASE_URL || ''
  if (!dbUrl || dbUrl.includes('USERNAME:PASSWORD@CLUSTER')) {
    console.warn('[SYNAPSE] Set your MongoDB Atlas connection string in .env (DATABASE_URL) before signing in.')
    return
  }

  console.log('[SYNAPSE] Syncing Prisma schema to MongoDB Atlas & seeding dev accounts...')
  spawnSync('npx', ['prisma', 'db', 'push', '--skip-generate'], {
    cwd: backendDir,
    env: hostEnv,
    stdio: 'inherit',
    shell: true,
  })
  spawnSync('npx', ['tsx', 'prisma/seed.ts'], {
    cwd: backendDir,
    env: hostEnv,
    stdio: 'inherit',
    shell: true,
  })
}

const children = []

function launch(name, command, args, cwd, extraEnv = {}) {
  const proc = spawn(command, args, {
    cwd,
    env: { ...hostEnv, ...extraEnv },
    stdio: 'inherit',
    shell: true,
  })
  proc.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[${name}] exited with code ${code}`)
    }
  })
  children.push(proc)
  return proc
}

function shutdown() {
  console.log('\n[SYNAPSE] Shutting down backend and storage nodes...')
  for (const c of children) {
    try {
      c.kill('SIGTERM')
    } catch {
      // ignore
    }
  }
  process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

async function main() {
  await ensureInfra()

  // Start all 4 independent Storage Nodes (ports 5001..5004)
  for (let i = 1; i <= 4; i++) {
    const nodeId = `SYN-NODE-0${i}`
    const port = String(5000 + i)
    launch(nodeId, 'npx', ['tsx', 'src/server.ts'], storageNodeDir, {
      NODE_ID: nodeId,
      PORT: port,
      STORAGE_DIR: path.join(storageNodeDir, 'data', nodeId),
      COORDINATOR_URL: 'http://127.0.0.1:5000',
      NODE_ENDPOINT: `http://127.0.0.1:${port}`,
      INTERNAL_SERVICE_SECRET: hostEnv.INTERNAL_SERVICE_SECRET || 'synapse-dev-internal-secret-change-in-production',
    })
  }

  // Start BullMQ background worker
  launch('worker', 'npx', ['tsx', 'src/jobs/worker.ts'], backendDir)

  // Start Express Coordinator API + Socket.IO (port 5000)
  console.log('[SYNAPSE] Starting API Backend on http://localhost:5000 (Swagger: /api/docs)')
  launch('api-backend', 'npx', ['tsx', 'watch', 'src/server.ts'], backendDir)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
