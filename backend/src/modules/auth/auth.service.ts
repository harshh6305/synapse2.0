import { prisma } from '../../config/prisma.js'
import {
  generateSecureToken,
  generateTotpSecret,
  hashPassword,
  sha256Hex,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
  verifyTotpCode,
} from '../../utils/crypto.js'
import { AppError } from '../../utils/response.js'
import { recordAuditEvent } from '../security/audit.service.js'

const MAX_FAILED_ATTEMPTS = 5
const LOCKOUT_MINUTES = 15

export async function registerUser(input: { name: string; email: string; password: string }) {
  const existing = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } })
  if (existing) {
    throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists')
  }

  let userRole = await prisma.role.findUnique({ where: { name: 'USER' } })
  if (!userRole) {
    userRole = await prisma.role.create({
      data: { name: 'USER', description: 'Standard personal & shared workspace storage access' },
    })
  }

  const passwordHash = await hashPassword(input.password)
  const verificationToken = generateSecureToken(24)

  const user = await prisma.user.create({
    data: {
      name: input.name.trim(),
      email: input.email.toLowerCase(),
      passwordHash,
      roleId: userRole.id,
      verificationToken,
    },
    include: { role: true },
  })

  await recordAuditEvent({
    userId: user.id,
    action: 'AUTH_REGISTER',
    resourceId: user.id,
    resource: user.email,
  })

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role.name,
    emailVerified: user.emailVerified,
    verificationToken, // Delivered via email in production SMTP config
  }
}

export async function loginUser(input: {
  email: string
  password: string
  totpCode?: string
  ipAddress?: string
  userAgent?: string
  requestId?: string
}) {
  const email = input.email.toLowerCase()
  const user = await prisma.user.findUnique({
    where: { email },
    include: { role: true },
  })

  if (!user || !user.isActive) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password')
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError(
      423,
      'ACCOUNT_LOCKED',
      `Account temporarily locked until ${user.lockedUntil.toISOString()} due to repeated failed attempts`
    )
  }

  const valid = await verifyPassword(input.password, user.passwordHash)
  if (!valid) {
    const nextAttempts = user.failedLoginAttempts + 1
    const lockUntil =
      nextAttempts >= MAX_FAILED_ATTEMPTS
        ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000)
        : null

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: nextAttempts,
        lockedUntil: lockUntil,
      },
    })

    await recordAuditEvent({
      userId: user.id,
      action: 'AUTH_LOGIN_FAILED',
      resource: email,
      ipAddress: input.ipAddress,
      requestId: input.requestId,
      severity: lockUntil ? 'HIGH' : 'MEDIUM',
      status: 'DENIED',
    })

    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password')
  }

  if (user.twoFactorEnabled) {
    if (!input.totpCode) {
      throw new AppError(403, 'TWO_FACTOR_REQUIRED', 'Two-factor authentication code is required')
    }
    if (!user.twoFactorSecret || !verifyTotpCode(user.twoFactorSecret, input.totpCode)) {
      throw new AppError(401, 'INVALID_2FA_CODE', 'Invalid two-factor verification code')
    }
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: null },
  })

  const session = await prisma.userSession.create({
    data: {
      userId: user.id,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      deviceInfo: input.userAgent?.slice(0, 80) ?? 'API Client',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  })

  const accessToken = signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role.name,
    sessionId: session.id,
  })
  const refreshToken = signRefreshToken(user.id, session.id)

  await prisma.refreshToken.create({
    data: {
      tokenHash: sha256Hex(refreshToken),
      userId: user.id,
      sessionId: session.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  })

  await recordAuditEvent({
    userId: user.id,
    action: 'AUTH_LOGIN_SUCCESS',
    resourceId: session.id,
    resource: email,
    ipAddress: input.ipAddress,
    requestId: input.requestId,
  })

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role.name,
      twoFactorEnabled: user.twoFactorEnabled,
      storageQuotaBytes: user.storageQuotaBytes,
      storageUsedBytes: user.storageUsedBytes,
    },
  }
}

export async function rotateRefreshToken(rawToken: string) {
  let payload: { sub: string; sessionId: string }
  try {
    payload = verifyRefreshToken(rawToken)
  } catch {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired')
  }

  const hash = sha256Hex(rawToken)
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hash },
    include: { user: { include: { role: true } }, session: true },
  })

  if (!stored || stored.revoked || stored.expiresAt < new Date() || stored.session?.revoked) {
    // Token reuse detected -> revoke all session tokens
    if (stored) {
      await prisma.refreshToken.updateMany({
        where: { sessionId: stored.sessionId },
        data: { revoked: true },
      })
    }
    throw new AppError(401, 'REFRESH_TOKEN_REVOKED', 'Refresh token revoked or reused')
  }

  const nextRefresh = signRefreshToken(stored.userId, payload.sessionId)
  const nextHash = sha256Hex(nextRefresh)

  await prisma.$transaction([
    prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revoked: true, replacedBy: nextHash },
    }),
    prisma.refreshToken.create({
      data: {
        tokenHash: nextHash,
        userId: stored.userId,
        sessionId: stored.sessionId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    }),
  ])

  const accessToken = signAccessToken({
    sub: stored.user.id,
    email: stored.user.email,
    role: stored.user.role.name,
    sessionId: payload.sessionId,
  })

  return { accessToken, refreshToken: nextRefresh }
}

export async function logoutSession(sessionId: string, userId: string) {
  await prisma.$transaction([
    prisma.userSession.updateMany({
      where: { id: sessionId, userId },
      data: { revoked: true },
    }),
    prisma.refreshToken.updateMany({
      where: { sessionId, userId },
      data: { revoked: true },
    }),
  ])
}

export async function setupTwoFactor(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found')

  const secret = generateTotpSecret()
  await prisma.user.update({
    where: { id: userId },
    data: { twoFactorSecret: secret },
  })

  const otpauthUrl = `otpauth://totp/SYNAPSE:${encodeURIComponent(user.email)}?secret=${secret}&issuer=SYNAPSE`
  return { secret, otpauthUrl }
}

export async function confirmTwoFactor(userId: string, code: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user || !user.twoFactorSecret) {
    throw new AppError(400, 'TWO_FACTOR_NOT_INITIALIZED', '2FA setup has not been started')
  }
  if (!verifyTotpCode(user.twoFactorSecret, code)) {
    throw new AppError(400, 'INVALID_2FA_CODE', 'Verification code is invalid')
  }
  await prisma.user.update({
    where: { id: userId },
    data: { twoFactorEnabled: true },
  })
  return { twoFactorEnabled: true }
}

export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } })
  if (!user) return { sent: true }

  const rawToken = generateSecureToken(24)
  await prisma.user.update({
    where: { id: user.id },
    data: {
      resetTokenHash: sha256Hex(rawToken),
      resetTokenExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  })
  return { sent: true, resetToken: rawToken }
}

export async function resetPassword(token: string, newPassword: string) {
  const hash = sha256Hex(token)
  const user = await prisma.user.findFirst({
    where: {
      resetTokenHash: hash,
      resetTokenExpiresAt: { gt: new Date() },
    },
  })
  if (!user) {
    throw new AppError(400, 'INVALID_RESET_TOKEN', 'Password reset token is invalid or expired')
  }
  const passwordHash = await hashPassword(newPassword)
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash,
      resetTokenHash: null,
      resetTokenExpiresAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  })
  return { reset: true }
}

export async function verifyEmailToken(token: string) {
  const user = await prisma.user.findFirst({ where: { verificationToken: token } })
  if (!user) {
    throw new AppError(400, 'INVALID_VERIFICATION_TOKEN', 'Verification token is invalid')
  }
  await prisma.user.update({
    where: { id: user.id },
    data: { emailVerified: true, verificationToken: null },
  })
  return { verified: true }
}
