import 'dotenv/config'
import { createStorageNodeApp } from './app.js'
import { StorageNodeEngine } from './storageEngine.js'

const NODE_ID = process.env.NODE_ID || 'SYN-NODE-01'
const PORT = Number(process.env.PORT || 5001)
const STORAGE_DIR = process.env.STORAGE_DIR || `./data/${NODE_ID}`
const CAPACITY_BYTES = Number(process.env.STORAGE_CAPACITY_BYTES || 10 * 1024 * 1024 * 1024)
const INTERNAL_SECRET =
  process.env.INTERNAL_SERVICE_SECRET || 'synapse-dev-internal-secret-change-in-production'
const COORDINATOR_URL = process.env.COORDINATOR_URL || 'http://localhost:5000'
const NODE_ENDPOINT = process.env.NODE_ENDPOINT || `http://localhost:${PORT}`
const HEARTBEAT_INTERVAL_MS = Number(process.env.HEARTBEAT_INTERVAL_MS || 5000)

const engine = new StorageNodeEngine(NODE_ID, STORAGE_DIR, CAPACITY_BYTES)
const app = createStorageNodeApp(engine, INTERNAL_SECRET)

async function sendHeartbeat() {
  try {
    const start = Date.now()
    const metrics = await engine.getMetrics()
    await fetch(`${COORDINATOR_URL}/api/nodes/${NODE_ID}/heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-synapse-internal-secret': INTERNAL_SECRET,
      },
      body: JSON.stringify({
        nodeId: NODE_ID,
        endpointUrl: NODE_ENDPOINT,
        port: PORT,
        status: metrics.status,
        cpuUsage: metrics.cpuUsage,
        memoryUsage: metrics.memoryUsage,
        availableStorage: metrics.availableStorage,
        usedStorage: metrics.usedBytes,
        totalStorage: metrics.capacityBytes,
        storedChunks: metrics.storedChunks,
        activeConnections: metrics.activeConnections,
        latency: Math.max(1, Date.now() - start),
        timestamp: metrics.timestamp,
      }),
    })
  } catch {
    // Coordinator might still be starting; retry on next heartbeat tick
  }
}

app.listen(PORT, () => {
  console.log(`[${NODE_ID}] Storage Node listening on port ${PORT} -> ${STORAGE_DIR}`)
  void sendHeartbeat()
  setInterval(() => void sendHeartbeat(), HEARTBEAT_INTERVAL_MS)
})
