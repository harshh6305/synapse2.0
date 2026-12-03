import zlib from 'node:zlib'
import { promisify } from 'node:util'
import { env } from '../../config/env.js'
import {
  decryptBufferAes256Gcm,
  encryptBufferAes256Gcm,
  sha256Hex,
} from '../../utils/crypto.js'

const gzipAsync = promisify(zlib.gzip)
const gunzipAsync = promisify(zlib.gunzip)

const NON_COMPRESSIBLE_EXTENSIONS = new Set([
  'zip',
  'gz',
  'tar',
  'rar',
  '7z',
  'mp4',
  'mov',
  'mkv',
  'mp3',
  'aac',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'woff2',
])

export function isCompressible(extension: string): boolean {
  return !NON_COMPRESSIBLE_EXTENSIONS.has(extension.toLowerCase().replace(/^\./, ''))
}

export interface PreparedChunkPayload {
  originalSha256: string
  originalSizeBytes: number
  storedBuffer: Buffer
  storedSizeBytes: number
  compressed: boolean
  compressionAlgo: string | null
  encrypted: boolean
  encryptionNonce: string | null
  encryptionAuthTag: string | null
  encryptionKeyVersion: number
}

/**
 * Storage Pipeline:
 * Original Chunk -> SHA-256 Hash -> (Caller checks Dedup) -> Compression -> AES-256-GCM Encryption
 */
export async function prepareChunkForStorage(
  rawChunk: Buffer,
  extension: string,
  options?: { enableCompression?: boolean; enableEncryption?: boolean; keyVersion?: number }
): Promise<PreparedChunkPayload> {
  const originalSha256 = sha256Hex(rawChunk)
  const originalSizeBytes = rawChunk.length

  let working = rawChunk
  let compressed = false
  let compressionAlgo: string | null = null

  const useCompression = options?.enableCompression ?? env.ENABLE_COMPRESSION
  if (useCompression && isCompressible(extension) && rawChunk.length > 128) {
    const gz = await gzipAsync(rawChunk, { level: zlib.constants.Z_DEFAULT_COMPRESSION })
    if (gz.length < rawChunk.length) {
      working = gz
      compressed = true
      compressionAlgo = 'gzip'
    }
  }

  let encrypted = false
  let encryptionNonce: string | null = null
  let encryptionAuthTag: string | null = null
  const keyVersion = options?.keyVersion ?? 1

  const useEncryption = options?.enableEncryption ?? env.ENABLE_ENCRYPTION
  if (useEncryption) {
    const enc = encryptBufferAes256Gcm(working, keyVersion)
    working = enc.ciphertext
    encrypted = true
    encryptionNonce = enc.nonceHex
    encryptionAuthTag = enc.authTagHex
  }

  return {
    originalSha256,
    originalSizeBytes,
    storedBuffer: working,
    storedSizeBytes: working.length,
    compressed,
    compressionAlgo,
    encrypted,
    encryptionNonce,
    encryptionAuthTag,
    encryptionKeyVersion: keyVersion,
  }
}

/**
 * Retrieval Pipeline:
 * Stored Chunk -> Decrypt (AES-256-GCM) -> Decompress (gzip) -> Verify Original SHA-256
 */
export async function restoreChunkFromStorage(
  storedBuffer: Buffer,
  meta: {
    originalSha256: string
    compressed: boolean
    encrypted: boolean
    encryptionNonce: string | null
    encryptionAuthTag: string | null
    encryptionKeyVersion: number
  }
): Promise<Buffer> {
  let working = storedBuffer

  if (meta.encrypted) {
    if (!meta.encryptionNonce || !meta.encryptionAuthTag) {
      throw new Error('MISSING_ENCRYPTION_METADATA')
    }
    working = decryptBufferAes256Gcm(
      working,
      meta.encryptionNonce,
      meta.encryptionAuthTag,
      meta.encryptionKeyVersion
    )
  }

  if (meta.compressed) {
    working = await gunzipAsync(working)
  }

  const actualSha = sha256Hex(working)
  if (actualSha !== meta.originalSha256) {
    throw new Error(`CHUNK_INTEGRITY_MISMATCH: expected ${meta.originalSha256}, got ${actualSha}`)
  }

  return working
}
