import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const SAFE_CHUNK_ID = /^[a-zA-Z0-9_-]{3,128}$/

export class StorageNodeEngine {
  public readonly nodeId: string
  public readonly storageDir: string
  public readonly capacityBytes: number
  public draining = false
  public activeConnections = 0

  constructor(nodeId: string, storageDir: string, capacityBytes = 10 * 1024 * 1024 * 1024) {
    this.nodeId = nodeId
    this.storageDir = path.resolve(storageDir)
    this.capacityBytes = capacityBytes
    fs.mkdirSync(this.storageDir, { recursive: true })
  }

  private resolveChunkPath(chunkId: string): string {
    if (!SAFE_CHUNK_ID.test(chunkId)) {
      throw new Error('INVALID_CHUNK_ID')
    }
    const target = path.resolve(this.storageDir, `${chunkId}.bin`)
    if (!target.startsWith(this.storageDir + path.sep)) {
      throw new Error('PATH_TRAVERSAL_BLOCKED')
    }
    return target
  }

  public async putChunk(chunkId: string, data: Buffer, expectedSha256?: string) {
    if (this.draining) {
      throw new Error('NODE_DRAINING')
    }
    const actualHash = crypto.createHash('sha256').update(data).digest('hex')
    if (expectedSha256 && actualHash !== expectedSha256) {
      throw new Error('CHECKSUM_MISMATCH')
    }

    const finalPath = this.resolveChunkPath(chunkId)
    const tmpPath = `${finalPath}.tmp.${crypto.randomBytes(6).toString('hex')}`
    await fs.promises.writeFile(tmpPath, data)
    await fs.promises.rename(tmpPath, finalPath)

    return {
      chunkId,
      sizeBytes: data.length,
      sha256: actualHash,
      nodeId: this.nodeId,
    }
  }

  public async getChunk(chunkId: string): Promise<Buffer> {
    const target = this.resolveChunkPath(chunkId)
    return fs.promises.readFile(target)
  }

  public async headChunk(chunkId: string): Promise<{ exists: boolean; sizeBytes: number }> {
    try {
      const target = this.resolveChunkPath(chunkId)
      const stat = await fs.promises.stat(target)
      return { exists: true, sizeBytes: stat.size }
    } catch {
      return { exists: false, sizeBytes: 0 }
    }
  }

  public async deleteChunk(chunkId: string): Promise<boolean> {
    const target = this.resolveChunkPath(chunkId)
    try {
      await fs.promises.unlink(target)
      return true
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw err
    }
  }

  public async verifyChunk(chunkId: string, expectedSha256?: string) {
    const data = await this.getChunk(chunkId)
    const actualSha256 = crypto.createHash('sha256').update(data).digest('hex')
    const valid = expectedSha256 ? actualSha256 === expectedSha256 : true
    return {
      chunkId,
      valid,
      actualSha256,
      sizeBytes: data.length,
    }
  }

  public async listChunks(): Promise<{ chunkId: string; sizeBytes: number }[]> {
    const entries = await fs.promises.readdir(this.storageDir, { withFileTypes: true })
    const results: { chunkId: string; sizeBytes: number }[] = []
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith('.bin')) {
        const stat = await fs.promises.stat(path.join(this.storageDir, entry.name))
        results.push({
          chunkId: entry.name.replace(/\.bin$/, ''),
          sizeBytes: stat.size,
        })
      }
    }
    return results
  }

  public async getMetrics() {
    const chunks = await this.listChunks()
    const usedBytes = chunks.reduce((acc, c) => acc + c.sizeBytes, 0)
    const availableBytes = Math.max(0, this.capacityBytes - usedBytes)
    const loadAvg = os.loadavg()[0] || 0.25
    const cpuCount = os.cpus().length || 1
    const cpuUsage = Math.min(99, Math.round((loadAvg / cpuCount) * 100))
    const totalMem = os.totalmem()
    const freeMem = os.freemem()
    const memoryUsage = Math.round(((totalMem - freeMem) / totalMem) * 100)

    return {
      nodeId: this.nodeId,
      status: this.draining ? 'draining' : 'online',
      cpuUsage,
      memoryUsage,
      capacityBytes: this.capacityBytes,
      usedBytes,
      availableStorage: availableBytes,
      storedChunks: chunks.length,
      activeConnections: this.activeConnections,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    }
  }
}
