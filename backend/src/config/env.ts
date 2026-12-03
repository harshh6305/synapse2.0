import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'
import { z } from 'zod'

const localEnv = path.resolve(process.cwd(), '.env')
const rootEnv = path.resolve(process.cwd(), '../.env')
if (fs.existsSync(localEnv)) {
  dotenv.config({ path: localEnv })
} else if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv })
} else {
  dotenv.config()
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  DATABASE_URL: z
    .string()
    .default('mongodb://127.0.0.1:27017/synapse'),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('synapse-dev-access-secret-change-in-production-32bytes'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('synapse-dev-refresh-secret-change-in-production-32bytes'),
  INTERNAL_SERVICE_SECRET: z
    .string()
    .min(16)
    .default('synapse-dev-internal-secret-change-in-production'),
  ENCRYPTION_KEY: z
    .string()
    .min(32)
    .default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),

  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default('gemini-2.5-flash'),
  GEMINI_EMBEDDING_MODEL: z.string().optional().default('text-embedding-004'),

  AI_ENABLED: z
    .string()
    .transform((v) => v === 'true')
    .default('false'),
  AI_SERVICE_URL: z.string().default('http://localhost:8000'),

  CHUNK_SIZE_BYTES: z.coerce.number().int().positive().default(4 * 1024 * 1024),
  REPLICATION_FACTOR: z.coerce.number().int().min(1).max(4).default(2),
  HEARTBEAT_INTERVAL_MS: z.coerce.number().int().positive().default(5000),
  NODE_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  VIRTUAL_NODES: z.coerce.number().int().min(16).max(1024).default(128),
  MAX_FILE_SIZE_MB: z.coerce.number().int().positive().default(1024),

  ENABLE_DEDUPLICATION: z
    .string()
    .transform((v) => v !== 'false')
    .default('true'),
  ENABLE_COMPRESSION: z
    .string()
    .transform((v) => v !== 'false')
    .default('true'),
  ENABLE_ENCRYPTION: z
    .string()
    .transform((v) => v !== 'false')
    .default('true'),
  ENABLE_MALWARE_SCAN: z
    .string()
    .transform((v) => v === 'true')
    .default('false'),
  CLAMAV_HOST: z.string().default('localhost'),
  CLAMAV_PORT: z.coerce.number().int().default(3310),

  FRONTEND_URL: z.string().default('http://localhost:5173'),
  BACKEND_URL: z.string().default('http://localhost:5000'),
  BACKUP_STORAGE_DIR: z.string().default('./backups-vault'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors)
  process.exit(1)
}

export const env = parsed.data

if (env.NODE_ENV === 'production') {
  const insecureDefaults = [
    env.JWT_ACCESS_SECRET.includes('dev-access'),
    env.JWT_REFRESH_SECRET.includes('dev-refresh'),
    env.INTERNAL_SERVICE_SECRET.includes('dev-internal'),
    env.ENCRYPTION_KEY.startsWith('0123456789abcdef'),
  ]
  if (insecureDefaults.some(Boolean)) {
    throw new Error('Production startup aborted: default development secrets detected in environment.')
  }
}
