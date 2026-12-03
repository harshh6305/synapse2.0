import crypto from 'node:crypto'

export interface RingNodeDescriptor {
  id: string
  virtualNodes?: number
  status?: string
  availableStorageBytes?: bigint | number
}

interface VirtualPoint {
  hash: bigint
  nodeId: string
  vnodeIndex: number
}

export class ConsistentHashRing {
  private ring: VirtualPoint[] = []
  private nodes = new Map<string, RingNodeDescriptor>()
  private defaultVirtualNodes: number

  constructor(defaultVirtualNodes = 128) {
    this.defaultVirtualNodes = defaultVirtualNodes
  }

  private hashToBigInt(key: string): bigint {
    const hex = crypto.createHash('sha256').update(key).digest('hex').slice(0, 16)
    return BigInt('0x' + hex)
  }

  public addNode(node: RingNodeDescriptor): void {
    if (this.nodes.has(node.id)) {
      this.removeNode(node.id)
    }
    this.nodes.set(node.id, node)
    const vnodes = node.virtualNodes ?? this.defaultVirtualNodes
    for (let i = 0; i < vnodes; i++) {
      this.ring.push({
        hash: this.hashToBigInt(`${node.id}#vn${i}`),
        nodeId: node.id,
        vnodeIndex: i,
      })
    }
    this.ring.sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0))
  }

  public removeNode(nodeId: string): void {
    this.nodes.delete(nodeId)
    this.ring = this.ring.filter((p) => p.nodeId !== nodeId)
  }

  public clear(): void {
    this.nodes.clear()
    this.ring = []
  }

  public getNodeCount(): number {
    return this.nodes.size
  }

  /**
   * Deterministically selects up to `replicaCount` DISTINCT physical storage nodes
   * for a given chunk/object key.
   */
  public getCandidateNodes(key: string, replicaCount = 2, excludeNodes = new Set<string>()): string[] {
    if (this.ring.length === 0) return []
    const targetHash = this.hashToBigInt(key)

    // Binary search first virtual point >= targetHash
    let lo = 0
    let hi = this.ring.length - 1
    let startIdx = 0
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (this.ring[mid].hash >= targetHash) {
        startIdx = mid
        hi = mid - 1
      } else {
        lo = mid + 1
      }
    }

    const selected: string[] = []
    const seen = new Set<string>()
    for (let offset = 0; offset < this.ring.length && selected.length < replicaCount; offset++) {
      const point = this.ring[(startIdx + offset) % this.ring.length]
      if (excludeNodes.has(point.nodeId) || seen.has(point.nodeId)) continue
      seen.add(point.nodeId)
      selected.push(point.nodeId)
    }

    return selected
  }

  /**
   * Computes minimal chunk migrations when ring topology changes (node added/removed).
   */
  public calculateMigrations(
    chunkIds: string[],
    replicaCount: number,
    nextRing: ConsistentHashRing
  ): { chunkId: string; fromNodes: string[]; toNodes: string[] }[] {
    const migrations: { chunkId: string; fromNodes: string[]; toNodes: string[] }[] = []
    for (const chunkId of chunkIds) {
      const prev = this.getCandidateNodes(chunkId, replicaCount)
      const next = nextRing.getCandidateNodes(chunkId, replicaCount)
      const changed = prev.length !== next.length || prev.some((id, i) => id !== next[i])
      if (changed) {
        migrations.push({ chunkId, fromNodes: prev, toNodes: next })
      }
    }
    return migrations
  }

  public exportSnapshot() {
    return {
      totalPhysicalNodes: this.nodes.size,
      totalVirtualNodes: this.ring.length,
      nodes: Array.from(this.nodes.values()).map((n) => ({
        id: n.id,
        virtualNodes: n.virtualNodes ?? this.defaultVirtualNodes,
        status: n.status ?? 'ONLINE',
      })),
      sampleSegments: this.ring
        .filter((_, idx) => idx % Math.max(1, Math.floor(this.ring.length / 24)) === 0)
        .map((p) => ({
          nodeId: p.nodeId,
          vnodeIndex: p.vnodeIndex,
          angleDegrees: Number(((Number(p.hash >> 48n) / 65535) * 360).toFixed(2)),
        })),
    }
  }
}
