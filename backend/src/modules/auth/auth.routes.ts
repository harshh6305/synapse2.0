import { Router } from 'express'
import { authenticate } from '../../middleware/auth.js'
import { authRateLimiter } from '../../middleware/rateLimiter.js'
import { validateBody } from '../../middleware/validate.js'
import * as controller from './auth.controller.js'
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verify2FASchema,
  verifyEmailSchema,
} from './auth.schema.js'

const router = Router()

router.post('/register', authRateLimiter, validateBody(registerSchema), controller.register)
router.post('/login', authRateLimiter, validateBody(loginSchema), controller.login)
router.post('/refresh', controller.refresh)
router.post('/logout', authenticate, controller.logout)
router.post('/forgot-password', authRateLimiter, validateBody(forgotPasswordSchema), controller.forgotPassword)
router.post('/reset-password', authRateLimiter, validateBody(resetPasswordSchema), controller.resetPassword)
router.post('/verify-email', validateBody(verifyEmailSchema), controller.verifyEmail)
router.post('/2fa/setup', authenticate, controller.setup2FA)
router.post('/2fa/verify', authenticate, validateBody(verify2FASchema), controller.verify2FA)
router.get('/me', authenticate, controller.me)

export default router
