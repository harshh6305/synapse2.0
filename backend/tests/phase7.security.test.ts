import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { detectSensitiveDlpPatterns, scanBufferWithClamAV } from '../src/modules/security/clamav.service.js'
import { sanitizeFilename } from '../src/modules/files/files.service.js'
import { signAccessToken } from '../src/utils/crypto.js'

describe('Phase 7 — Security, RBAC, DLP & Malware Scanner Controls', () => {
  const app = createApp()

  it('prevents VIEWER role from uploading files or accessing admin endpoints', async () => {
    const viewerToken = signAccessToken({
      sub: 'viewer-1',
      email: 'viewer@synapse.local',
      role: 'VIEWER',
      sessionId: 'sess-v1',
    })

    const uploadAttempt = await request(app)
      .post('/api/files/upload')
      .set('Authorization', `Bearer ${viewerToken}`)
    expect(uploadAttempt.status).toBe(403)
    expect(uploadAttempt.body.error.code).toBe('FORBIDDEN')

    const secEventsAttempt = await request(app)
      .get('/api/security/events')
      .set('Authorization', `Bearer ${viewerToken}`)
    expect(secEventsAttempt.status).toBe(403)
  })

  it('blocks normal USER from triggering admin recovery or node drain', async () => {
    const userToken = signAccessToken({
      sub: 'user-2',
      email: 'student@synapse.local',
      role: 'USER',
      sessionId: 'sess-u2',
    })

    const drainRes = await request(app)
      .post('/api/nodes/SYN-NODE-01/drain')
      .set('Authorization', `Bearer ${userToken}`)
    expect(drainRes.status).toBe(403)

    const simRes = await request(app)
      .post('/api/recovery/simulations')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ nodeId: 'SYN-NODE-01', mode: 'disconnect' })
    expect(simRes.status).toBe(403)
  })

  it('rejects invalid JWT tokens cleanly', async () => {
    const res = await request(app)
      .get('/api/files')
      .set('Authorization', 'Bearer invalid.jwt.token')
    expect(res.status).toBe(401)
    expect(res.body.error.code).toBe('TOKEN_EXPIRED_OR_INVALID')
  })

  it('sanitizes dangerous filenames against path traversal', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd')
    expect(sanitizeFilename('..\\..\\secret<script>.pdf')).toBe('secret_script_.pdf')
  })

  it('detects sensitive DLP patterns and never fabricates CLEAN when ClamAV is disabled', async () => {
    const dlp = detectSensitiveDlpPatterns('token=ghp_1234567890abcdef1234567890')
    expect(dlp).toContain('API_KEY_OR_SECRET')

    const scan = await scanBufferWithClamAV(Buffer.from('normal test payload'))
    expect(scan.status).toBe('PENDING')
  })
})
