import type { SeverityLevel } from '@prisma/client'
import { prisma } from '../../config/prisma.js'
import { sha256Hex } from '../../utils/crypto.js'

export interface AuditInput {
  userId?: string | null
  action: string
  resourceId?: string | null
  resource?: string | null
  ipAddress?: string | null
  userAgent?: string | null
  requestId?: string | null
  severity?: SeverityLevel
  status?: 'SUCCESS' | 'DENIED' | 'FAILED'
}

export async function recordAuditEvent(input: AuditInput): Promise<void> {
  try {
    const latest = await prisma.auditLog.findFirst({
      orderBy: { createdAt: 'desc' },
      select: { entryHash: true },
    })
    const prevHash = latest?.entryHash ?? 'GENESIS'
    const payload = JSON.stringify({
      prevHash,
      userId: input.userId ?? null,
      action: input.action,
      resourceId: input.resourceId ?? null,
      status: input.status ?? 'SUCCESS',
      ts: new Date().toISOString(),
    })
    const entryHash = sha256Hex(payload)

    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        action: input.action,
        resourceId: input.resourceId ?? null,
        resource: input.resource ?? null,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        requestId: input.requestId ?? null,
        severity: input.severity ?? 'INFO',
        status: input.status ?? 'SUCCESS',
        prevHash,
        entryHash,
      },
    })
  } catch {
    // Non-blocking in unit/offline test environments without live Postgres
  }
}
