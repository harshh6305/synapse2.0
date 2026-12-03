import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { afterAll, describe, expect, it } from 'vitest'
import { createStorageNodeApp } from '../src/app.js'
import { StorageNodeEngine } from '../src/storageEngine.js'

describe('Phase 2 — Independent Storage Node Service', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-node-test-'))
  const secret = 'test-internal-secret-123456'
  const engine = new StorageNodeEngine('SYN-NODE-TEST', tmpDir, 1024 * 1024 * 100)
  const app = createStorageNodeApp(engine, secret)

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('rejects unauthenticated internal requests', async () => {
    const res = await request(app).get('/internal/chunks')
    expect(res.status).toBe(403)
  })

  it('stores, verifies, retrieves, lists, and deletes chunks atomically', async () => {
    const payload = Buffer.from('Synapse binary chunk payload v1')
    const putRes = await request(app)
      .put('/internal/chunks/chunk_001')
      .set('x-synapse-internal-secret', secret)
      .set('Content-Type', 'application/octet-stream')
      .send(payload)

    expect(putRes.status).toBe(201)
    expect(putRes.body.data.sizeBytes).toBe(payload.length)

    const headRes = await request(app)
      .head('/internal/chunks/chunk_001')
      .set('x-synapse-internal-secret', secret)
    expect(headRes.status).toBe(200)

    const verifyRes = await request(app)
      .post('/internal/chunks/chunk_001/verify')
      .set('x-synapse-internal-secret', secret)
      .send({ expectedSha256: putRes.body.data.sha256 })
    expect(verifyRes.status).toBe(200)
    expect(verifyRes.body.data.valid).toBe(true)

    const getRes = await request(app)
      .get('/internal/chunks/chunk_001')
      .set('x-synapse-internal-secret', secret)
    expect(getRes.status).toBe(200)
    expect(Buffer.compare(getRes.body, payload)).toBe(0)

    const delRes = await request(app)
      .delete('/internal/chunks/chunk_001')
      .set('x-synapse-internal-secret', secret)
    expect(delRes.status).toBe(200)
    expect(delRes.body.deleted).toBe(true)
  })

  it('blocks path traversal attempts in chunkId', async () => {
    const res = await request(app)
      .get('/internal/chunks/..%2F..%2Fetc%2Fpasswd')
      .set('x-synapse-internal-secret', secret)
    expect(res.status).toBe(400)
  })
})
