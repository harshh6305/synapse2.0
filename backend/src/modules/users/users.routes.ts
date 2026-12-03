import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/prisma.js'
import { authenticate, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { AppError, sendSuccess } from '../../utils/response.js'

const router = Router()

router.use(authenticate)

const updateProfileSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  aiConsentGranted: z.boolean().optional(),
})

router.patch('/profile', validateBody(updateProfileSchema), async (req, res, next) => {
  try {
    const user = await prisma.user.update({
      where: { id: req.user!.sub },
      data: req.body,
      select: {
        id: true,
        name: true,
        email: true,
        aiConsentGranted: true,
        storageQuotaBytes: true,
        storageUsedBytes: true,
      },
    })
    return sendSuccess(res, user, 'Profile updated')
  } catch (err) {
    return next(err)
  }
})

router.get('/', requireRole('ADMIN'), async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      include: { role: true },
      orderBy: { createdAt: 'desc' },
    })
    return sendSuccess(
      res,
      users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role.name,
        emailVerified: u.emailVerified,
        twoFactorEnabled: u.twoFactorEnabled,
        isActive: u.isActive,
        storageQuotaBytes: u.storageQuotaBytes,
        storageUsedBytes: u.storageUsedBytes,
        createdAt: u.createdAt,
      }))
    )
  } catch (err) {
    return next(err)
  }
})

const adminUpdateUserSchema = z.object({
  role: z.enum(['ADMIN', 'USER', 'VIEWER']).optional(),
  storageQuotaBytes: z.coerce.number().int().positive().optional(),
  isActive: z.boolean().optional(),
})

router.patch(
  '/:id',
  requireRole('ADMIN'),
  validateBody(adminUpdateUserSchema),
  async (req, res, next) => {
    try {
      const userId = String(req.params.id)
      const target = await prisma.user.findUnique({ where: { id: userId } })
      if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'User not found')

      let roleId = target.roleId
      if (req.body.role) {
        const r = await prisma.role.findUnique({ where: { name: req.body.role } })
        if (!r) throw new AppError(400, 'INVALID_ROLE', 'Unknown role')
        roleId = r.id
      }

      const updated = await prisma.user.update({
        where: { id: userId },
        data: {
          roleId,
          ...(req.body.storageQuotaBytes !== undefined
            ? { storageQuotaBytes: BigInt(req.body.storageQuotaBytes) }
            : {}),
          ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
        },
        include: { role: true },
      })

      return sendSuccess(res, {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role.name,
        isActive: updated.isActive,
        storageQuotaBytes: updated.storageQuotaBytes,
      })
    } catch (err) {
      return next(err)
    }
  }
)

export default router
