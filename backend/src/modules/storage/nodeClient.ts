import { env } from '../../config/env.js'

export class StorageNodeHttpClient {
  private headers(extra?: Record<string, string>) {
    return {
      'x-synapse-internal-secret': env.INTERNAL_SERVICE_SECRET,
      ...extra,
    }
  }

  public async putChunk(endpointUrl: string, chunkId: string, payload: Buffer, sha256?: string) {
    const res = await fetch(`${endpointUrl}/internal/chunks/${encodeURIComponent(chunkId)}`, {
      method: 'PUT',
      headers: this.headers({
        'Content-Type': 'application/octet-stream',
        ...(sha256 ? { 'x-chunk-sha256': sha256 } : {}),
      }),
      body: new Uint8Array(payload),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) {
      throw new Error(`Node PUT failed (${res.status}) on ${endpointUrl}`)
    }
    return (await res.json()) as { success: boolean; data: { chunkId: string; sizeBytes: number; sha256: string } }
  }

  public async getChunk(endpointUrl: string, chunkId: string): Promise<Buffer> {
    const res = await fetch(`${endpointUrl}/internal/chunks/${encodeURIComponent(chunkId)}`, {
      method: 'GET',
      headers: this.headers(),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) {
      throw new Error(`Node GET failed (${res.status}) on ${endpointUrl}`)
    }
    const ab = await res.arrayBuffer()
    return Buffer.from(ab)
  }

  public async verifyChunk(endpointUrl: string, chunkId: string, expectedSha256?: string) {
    const res = await fetch(`${endpointUrl}/internal/chunks/${encodeURIComponent(chunkId)}/verify`, {
      method: 'POST',
      headers: this.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expectedSha256 }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) {
      throw new Error(`Node VERIFY failed (${res.status})`)
    }
    return (await res.json()) as { success: boolean; data: { valid: boolean; actualSha256: string } }
  }

  public async deleteChunk(endpointUrl: string, chunkId: string) {
    const res = await fetch(`${endpointUrl}/internal/chunks/${encodeURIComponent(chunkId)}`, {
      method: 'DELETE',
      headers: this.headers(),
      signal: AbortSignal.timeout(10_000),
    })
    return res.ok
  }

  public async listChunks(endpointUrl: string): Promise<{ chunkId: string; sizeBytes: number }[]> {
    const res = await fetch(`${endpointUrl}/internal/chunks`, {
      method: 'GET',
      headers: this.headers(),
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) throw new Error(`Node LIST failed (${res.status})`)
    const json = (await res.json()) as { data: { chunkId: string; sizeBytes: number }[] }
    return json.data
  }

  public async drainNode(endpointUrl: string, drain = true) {
    const res = await fetch(`${endpointUrl}/internal/node/drain`, {
      method: 'POST',
      headers: this.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ drain }),
      signal: AbortSignal.timeout(8_000),
    })
    return res.ok
  }
}

export const storageNodeClient = new StorageNodeHttpClient()
