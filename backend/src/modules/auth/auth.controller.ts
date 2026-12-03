import type { NextFunction, Request, Response } from 'express'
import { env } from '../../config/env.js'
import { prisma } from '../../config/prisma.js'
import { AppError, sendSuccess } from '../../utils/response.js'
import * as authService from './auth.service.js'

const REFRESH_COOKIE_NAME = 'synapse_refresh_token'

function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  })
}

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.registerUser(req.body)
    return sendSuccess(res, result, 'Registration successful', 201)
  } catch (err) {
    return next(err)
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.loginUser({
      ...req.body,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      requestId: req.requestId,
    })
    setRefreshCookie(res, result.refreshToken)
    return sendSuccess(
      res,
      { accessToken: result.accessToken, user: result.user },
      'Signed in successfully'
    )
  } catch (err) {
    return next(err)
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction) {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken
    if (!rawToken) {
      throw new AppError(401, 'MISSING_REFRESH_TOKEN', 'No refresh token provided')
    }
    const result = await authService.rotateRefreshToken(rawToken)
    setRefreshCookie(res, result.refreshToken)
    return sendSuccess(res, { accessToken: result.accessToken }, 'Token refreshed')
  } catch (err) {
    return next(err)
  }
}

export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    if (req.user) {
      await authService.logoutSession(req.user.sessionId, req.user.sub)
    }
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' })
    return sendSuccess(res, { loggedOut: true }, 'Logged out successfully')
  } catch (err) {
    return next(err)
  }
}

export async function forgotPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.requestPasswordReset(req.body.email)
    return sendSuccess(res, result, 'Password reset processed')
  } catch (err) {
    return next(err)
  }
}

export async function resetPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.resetPassword(req.body.token, req.body.newPassword)
    return sendSuccess(res, result, 'Password reset completed')
  } catch (err) {
    return next(err)
  }
}

export async function verifyEmail(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.verifyEmailToken(req.body.token)
    return sendSuccess(res, result, 'Email verified')
  } catch (err) {
    return next(err)
  }
}

export async function setup2FA(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.setupTwoFactor(req.user!.sub)
    return sendSuccess(res, result, '2FA secret generated')
  } catch (err) {
    return next(err)
  }
}

export async function verify2FA(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.confirmTwoFactor(req.user!.sub, req.body.code)
    return sendSuccess(res, result, 'Two-factor authentication enabled')
  } catch (err) {
    return next(err)
  }
}

export async function me(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.sub },
      include: { role: true },
    })
    if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found')
    return sendSuccess(res, {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role.name,
      emailVerified: user.emailVerified,
      twoFactorEnabled: user.twoFactorEnabled,
      storageQuotaBytes: user.storageQuotaBytes,
      storageUsedBytes: user.storageUsedBytes,
      aiConsentGranted: user.aiConsentGranted,
    })
  } catch (err) {
    return next(err)
  }
}
