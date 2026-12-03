import { env } from './env.js'

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 } as const

function shouldLog(level: keyof typeof LEVELS): boolean {
  return LEVELS[level] >= LEVELS[env.LOG_LEVEL]
}

export const logger = {
  debug: (msg: string, meta?: Record<string, unknown>) => {
    if (shouldLog('debug')) console.debug(JSON.stringify({ level: 'debug', msg, ...meta, ts: new Date().toISOString() }))
  },
  info: (msg: string, meta?: Record<string, unknown>) => {
    if (shouldLog('info')) console.info(JSON.stringify({ level: 'info', msg, ...meta, ts: new Date().toISOString() }))
  },
  warn: (msg: string, meta?: Record<string, unknown>) => {
    if (shouldLog('warn')) console.warn(JSON.stringify({ level: 'warn', msg, ...meta, ts: new Date().toISOString() }))
  },
  error: (msg: string, meta?: Record<string, unknown>) => {
    if (shouldLog('error')) console.error(JSON.stringify({ level: 'error', msg, ...meta, ts: new Date().toISOString() }))
  },
}
