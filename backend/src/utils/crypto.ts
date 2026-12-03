import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'

export interface AccessTokenPayload {
  sub: string
  email: string
  role: 'ADMIN' | 'USER' | 'VIEWER'
  sessionId: string
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12)
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash)
}

export function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex')
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex')
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: '15m' })
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload
}

export function signRefreshToken(sub: string, sessionId: string): string {
  return jwt.sign({ sub, sessionId }, env.JWT_REFRESH_SECRET, { expiresIn: '7d' })
}

export function verifyRefreshToken(token: string): { sub: string; sessionId: string } {
  return jwt.verify(token, env.JWT_REFRESH_SECRET) as { sub: string; sessionId: string }
}

// AES-256-GCM Encryption for Distributed Chunks
function resolveKeyBuffer(keyVersion = 1): Buffer {
  const base = crypto
    .createHash('sha256')
    .update(`${env.ENCRYPTION_KEY}:v${keyVersion}`)
    .digest()
  return base
}

export function encryptBufferAes256Gcm(
  plain: Buffer,
  keyVersion = 1
): { ciphertext: Buffer; nonceHex: string; authTagHex: string; keyVersion: number } {
  const key = resolveKeyBuffer(keyVersion)
  const nonce = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce)
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()])
  const authTag = cipher.getAuthTag()
  return {
    ciphertext: encrypted,
    nonceHex: nonce.toString('hex'),
    authTagHex: authTag.toString('hex'),
    keyVersion,
  }
}

export function decryptBufferAes256Gcm(
  ciphertext: Buffer,
  nonceHex: string,
  authTagHex: string,
  keyVersion = 1
): Buffer {
  const key = resolveKeyBuffer(keyVersion)
  const nonce = Buffer.from(nonceHex, 'hex')
  const authTag = Buffer.from(authTagHex, 'hex')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce)
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()])
}

// Pure Node RFC 6238 TOTP (Base32 + HMAC-SHA1)
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function generateTotpSecret(length = 20): string {
  const bytes = crypto.randomBytes(length)
  let secret = ''
  for (let i = 0; i < bytes.length; i++) {
    secret += BASE32_ALPHABET[bytes[i] % 32]
  }
  return secret
}

function base32ToBuffer(base32: string): Buffer {
  const cleaned = base32.toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = ''
  for (const ch of cleaned) {
    const val = BASE32_ALPHABET.indexOf(ch)
    if (val >= 0) bits += val.toString(2).padStart(5, '0')
  }
  const bytes: number[] = []
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2))
  }
  return Buffer.from(bytes)
}

export function generateTotpCode(secret: string, windowOffset = 0, stepSeconds = 30): string {
  const key = base32ToBuffer(secret)
  const counter = Math.floor(Date.now() / 1000 / stepSeconds) + windowOffset
  const counterBuf = Buffer.alloc(8)
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0)
  counterBuf.writeUInt32BE(counter >>> 0, 4)
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff)
  return String(code % 1_000_000).padStart(6, '0')
}

export function verifyTotpCode(secret: string, token: string): boolean {
  if (!/^\d{6}$/.test(token)) return false
  for (let w = -1; w <= 1; w++) {
    if (generateTotpCode(secret, w) === token) return true
  }
  return false
}
