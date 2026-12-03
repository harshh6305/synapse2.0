import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import {
  decryptBufferAes256Gcm,
  encryptBufferAes256Gcm,
  generateTotpCode,
  generateTotpSecret,
  hashPassword,
  sha256Hex,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
  verifyTotpCode,
} from '../src/utils/crypto.js'

describe('Phase 1 — Foundation, Security & Auth Controls', () => {
  const app = createApp()

  it('serves /health and /metrics Prometheus endpoints', async () => {
    const healthRes = await request(app).get('/health')
    expect(healthRes.status).toBe(200)
    expect(healthRes.body.success).toBe(true)
    expect(healthRes.body.data.service).toBe('synapse-api-backend')

    const metricsRes = await request(app).get('/metrics')
    expect(metricsRes.status).toBe(200)
    expect(metricsRes.text).toContain('synapse_http_requests_total')
  })

  it('returns standardized 404 envelope with requestId', async () => {
    const res = await request(app).get('/api/unknown-endpoint')
    expect(res.status).toBe(404)
    expect(res.body.success).toBe(false)
    expect(res.body.error.code).toBe('NOT_FOUND')
    expect(res.body.error.requestId).toBeTruthy()
  })

  it('enforces Zod input validation on /api/auth/register', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: '123',
    })
    expect(res.status).toBe(400)
    expect(res.body.success).toBe(false)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('rejects unauthenticated access to protected routes and enforces RBAC', async () => {
    const unauth = await request(app).get('/api/auth/me')
    expect(unauth.status).toBe(401)

    const userToken = signAccessToken({
      sub: 'user-1',
      email: 'student@synapse.local',
      role: 'USER',
      sessionId: 'sess-1',
    })
    const forbidden = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${userToken}`)
    expect(forbidden.status).toBe(403)
    expect(forbidden.body.error.code).toBe('FORBIDDEN')
  })

  it('hashes passwords securely, verifies JWTs, TOTP 2FA, and AES-256-GCM encryption', async () => {
    const hash = await hashPassword('StrongPass#2026')
    expect(await verifyPassword('StrongPass#2026', hash)).toBe(true)
    expect(await verifyPassword('WrongPass', hash)).toBe(false)

    const jwt = signAccessToken({
      sub: 'u-99',
      email: 'admin@synapse.local',
      role: 'ADMIN',
      sessionId: 's-99',
    })
    const decoded = verifyAccessToken(jwt)
    expect(decoded.role).toBe('ADMIN')

    const totpSecret = generateTotpSecret()
    const code = generateTotpCode(totpSecret)
    expect(verifyTotpCode(totpSecret, code)).toBe(true)
    expect(verifyTotpCode(totpSecret, '000000')).toBe(false)

    const original = Buffer.from('SYNAPSE distributed chunk payload test')
    const encrypted = encryptBufferAes256Gcm(original, 1)
    expect(encrypted.ciphertext.equals(original)).toBe(false)
    const decrypted = decryptBufferAes256Gcm(
      encrypted.ciphertext,
      encrypted.nonceHex,
      encrypted.authTagHex,
      1
    )
    expect(sha256Hex(decrypted)).toBe(sha256Hex(original))
  })
})

