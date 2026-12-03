import type { NextFunction, Request, Response } from 'express'
import client from 'prom-client'

export const metricsRegistry = new client.Registry()
client.collectDefaultMetrics({ register: metricsRegistry })

export const httpRequestCounter = new client.Counter({
  name: 'synapse_http_requests_total',
  help: 'Total number of HTTP requests handled by Synapse API Gateway',
  labelNames: ['method', 'route', 'status'],
  registers: [metricsRegistry],
})

export const httpRequestDuration = new client.Histogram({
  name: 'synapse_http_request_duration_seconds',
  help: 'HTTP request latency distribution in seconds',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.02, 0.05, 0.1, 0.3, 1, 3],
  registers: [metricsRegistry],
})

export const activeStorageNodesGauge = new client.Gauge({
  name: 'synapse_active_storage_nodes',
  help: 'Number of currently online distributed storage nodes',
  registers: [metricsRegistry],
})

export const storedChunksGauge = new client.Gauge({
  name: 'synapse_stored_chunks_total',
  help: 'Total active content-addressable chunks in cluster',
  registers: [metricsRegistry],
})

export const uploadThroughputGauge = new client.Gauge({
  name: 'synapse_upload_throughput_mbps',
  help: 'Measured upload throughput in MB/s',
  registers: [metricsRegistry],
})

export const downloadThroughputGauge = new client.Gauge({
  name: 'synapse_download_throughput_mbps',
  help: 'Measured download throughput in MB/s',
  registers: [metricsRegistry],
})

export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  const start = process.hrtime.bigint()
  res.on('finish', () => {
    const durationSec = Number(process.hrtime.bigint() - start) / 1e9
    const route = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path
    const labels = {
      method: req.method,
      route,
      status: String(res.statusCode),
    }
    httpRequestCounter.inc(labels)
    httpRequestDuration.observe(labels, durationSec)
  })
  next()
}
