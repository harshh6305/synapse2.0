import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'
import { logger } from '../config/logger.js'
import { AppError, sendError } from '../utils/response.js'

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return sendError(req, res, err.statusCode, err.code, err.message, err.details)
  }

  if (err instanceof ZodError) {
    return sendError(req, res, 400, 'VALIDATION_ERROR', 'Request validation failed', err.flatten().fieldErrors)
  }

  const message = err instanceof Error ? err.message : 'Internal server error'
  logger.error('Unhandled API exception', { requestId: req.requestId, path: req.path, message })
  return sendError(req, res, 500, 'INTERNAL_SERVER_ERROR', 'An unexpected server error occurred')
}
