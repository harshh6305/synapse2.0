import { Queue } from 'bullmq'
import { Redis } from 'ioredis'
import { env } from '../config/env.js'

let sharedConnection: Redis | null = null

export function getRedisConnection(): Redis {
  if (!sharedConnection) {
    sharedConnection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true })
  }
  return sharedConnection
}

export const QUEUE_NAMES = [
  'file-scanning',
  'replication',
  'recovery',
  'rebalancing',
  'compression',
  'storage-migration',
  'garbage-collection',
  'ocr-processing',
  'ai-summarization',
  'embedding-generation',
  'backup-creation',
  'backup-verification',
  'notification-delivery',
  'forecast-generation',
] as const

export type SynapseQueueName = (typeof QUEUE_NAMES)[number]

const queueCache = new Map<SynapseQueueName, Queue>()

export function getQueue(name: SynapseQueueName): Queue {
  let q = queueCache.get(name)
  if (!q) {
    q = new Queue(name, {
      connection: getRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 200,
        removeOnFail: 200,
      },
    })
    queueCache.set(name, q)
  }
  return q
}
