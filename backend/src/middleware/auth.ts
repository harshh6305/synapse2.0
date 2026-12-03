import type { NextFunction, Request, Response } from 'express'
import { env } from '../config/env.js'
import { verifyAccessToken } from '../utils/crypto.js'
import { AppError } from '../utils/response.js'

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header'))
  }

  const token = header.slice(7).trim()
  try {
    req.user = verifyAccessToken(token)
    return next()
  } catch {
    return next(new AppError(401, 'TOKEN_EXPIRED_OR_INVALID', 'Access token is invalid or expired'))
  }
}

export function requireRole(...allowedRoles: ('ADMIN' | 'USER' | 'VIEWER')[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'))
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(403, 'FORBIDDEN', `Operation requires role: ${allowedRoles.join(' or ')}`)
      )
    }
    return next()
  }
}

export function authenticateInternalService(req: Request, _res: Response, next: NextFunction) {
  const secret = req.headers['x-synapse-internal-secret']
  if (secret !== env.INTERNAL_SERVICE_SECRET) {
    return next(new AppError(403, 'INVALID_INTERNAL_SECRET', 'Internal service authentication failed'))
  }
  return next()
}
