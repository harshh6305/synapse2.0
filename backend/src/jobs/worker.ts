import { Worker } from 'bullmq'
import { logger } from '../config/logger.js'
import { garbageCollectOrphanChunks } from '../modules/files/files.service.js'
import { coordinator } from '../modules/storage/coordinator.service.js'
import { getRedisConnection, QUEUE_NAMES } from './queues.js'

const connection = getRedisConnection()
const workers: Worker[] = []

for (const queueName of QUEUE_NAMES) {
  const worker = new Worker(
    queueName,
    async (job) => {
      logger.info('Executing BullMQ background job', { queueName, jobId: job.id, data: job.data })
      if (queueName === 'recovery' && job.data?.failedNodeId) {
        return coordinator.triggerAutomaticRecovery(String(job.data.failedNodeId), Boolean(job.data.isSimulation))
      }
      if (queueName === 'garbage-collection') {
        return garbageCollectOrphanChunks()
      }
      return { processed: true, queueName, jobId: job.id }
    },
    { connection, concurrency: 3 }
  )

  worker.on('failed', (job, err) => {
    logger.error('Background job failed', { queueName, jobId: job?.id, error: err.message })
  })

  workers.push(worker)
}

async function shutdown() {
  logger.info('Gracefully shutting down Synapse BullMQ workers...')
  await Promise.all(workers.map((w) => w.close()))
  await connection.quit()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown())
process.on('SIGTERM', () => void shutdown())

logger.info('Synapse Background Workers active', { queues: QUEUE_NAMES.length })
