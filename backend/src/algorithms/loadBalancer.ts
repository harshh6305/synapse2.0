import type { ConsistentHashRing } from './consistentHashRing.js'

export type LoadBalancingAlgorithm =
  | 'ROUND_ROBIN'
  | 'WEIGHTED_ROUND_ROBIN'
  | 'LEAST_CONNECTIONS'
  | 'CONSISTENT_HASHING'
  | 'RESOURCE_BASED'

export interface NodeMetricsCandidate {
  id: string
  status: string
  totalStorageBytes: number
  usedStorageBytes: number
  cpuUsagePercent: number
  latencyMs: number
  activeConnections: number
  weight: number
}

export interface ScoredNode {
  nodeId: string
  score: number
  normalizedStorage: number
  normalizedCpuFree: number
  normalizedLatencyFree: number
  healthScore: number
}

export class IntelligentLoadBalancer {
  private rrCursor = 0
  private wrrCursor = 0

  public filterEligibleNodes(nodes: NodeMetricsCandidate[], minRequiredBytes = 0): NodeMetricsCandidate[] {
    return nodes.filter((n) => {
      const available = n.totalStorageBytes - n.usedStorageBytes
      const isHealthy = n.status === 'ONLINE' || n.status === 'DEGRADED'
      return isHealthy && available > minRequiredBytes && available / Math.max(1, n.totalStorageBytes) > 0.03
    })
  }

  /**
   * Weighted Scoring Formula:
   * Node Score = 0.40 * AvailableStorage + 0.30 * (1 - CPU) + 0.20 * (1 - Latency) + 0.10 * HealthScore
   */
  public scoreNodes(candidates: NodeMetricsCandidate[]): ScoredNode[] {
    if (candidates.length === 0) return []

    const availList = candidates.map((c) => Math.max(0, c.totalStorageBytes - c.usedStorageBytes))
    const maxAvail = Math.max(1, ...availList)
    const maxLatency = Math.max(10, ...candidates.map((c) => c.latencyMs))

    return candidates
      .map((c) => {
        const available = Math.max(0, c.totalStorageBytes - c.usedStorageBytes)
        const normalizedStorage = Math.min(1, available / maxAvail)
        const normalizedCpuFree = Math.max(0, Math.min(1, 1 - c.cpuUsagePercent / 100))
        const normalizedLatencyFree = Math.max(0, Math.min(1, 1 - c.latencyMs / maxLatency))
        const healthScore = c.status === 'ONLINE' ? 1.0 : c.status === 'DEGRADED' ? 0.5 : 0.0

        const score =
          0.4 * normalizedStorage +
          0.3 * normalizedCpuFree +
          0.2 * normalizedLatencyFree +
          0.1 * healthScore

        return {
          nodeId: c.id,
          score: Number(score.toFixed(4)),
          normalizedStorage: Number(normalizedStorage.toFixed(4)),
          normalizedCpuFree: Number(normalizedCpuFree.toFixed(4)),
          normalizedLatencyFree: Number(normalizedLatencyFree.toFixed(4)),
          healthScore,
        }
      })
      .sort((a, b) => b.score - a.score)
  }

  public selectNodes(
    algorithm: LoadBalancingAlgorithm,
    allNodes: NodeMetricsCandidate[],
    count: number,
    chunkKey: string,
    hashRing?: ConsistentHashRing,
    minRequiredBytes = 0
  ): { selectedIds: string[]; scores: ScoredNode[] } {
    const eligible = this.filterEligibleNodes(allNodes, minRequiredBytes)
    if (eligible.length === 0) return { selectedIds: [], scores: [] }

    const scores = this.scoreNodes(eligible)
    const targetCount = Math.min(count, eligible.length)

    if (algorithm === 'ROUND_ROBIN') {
      const selected: string[] = []
      for (let i = 0; i < targetCount; i++) {
        selected.push(eligible[(this.rrCursor + i) % eligible.length].id)
      }
      this.rrCursor = (this.rrCursor + 1) % eligible.length
      return { selectedIds: selected, scores }
    }

    if (algorithm === 'WEIGHTED_ROUND_ROBIN') {
      const expanded: string[] = []
      for (const n of eligible) {
        const w = Math.max(1, Math.min(8, n.weight))
        for (let i = 0; i < w; i++) expanded.push(n.id)
      }
      const selected: string[] = []
      for (let offset = 0; offset < expanded.length && selected.length < targetCount; offset++) {
        const id = expanded[(this.wrrCursor + offset) % expanded.length]
        if (!selected.includes(id)) selected.push(id)
      }
      this.wrrCursor = (this.wrrCursor + 1) % expanded.length
      return { selectedIds: selected, scores }
    }

    if (algorithm === 'LEAST_CONNECTIONS') {
      const sorted = [...eligible].sort((a, b) => a.activeConnections - b.activeConnections)
      return { selectedIds: sorted.slice(0, targetCount).map((n) => n.id), scores }
    }

    if (algorithm === 'CONSISTENT_HASHING' && hashRing) {
      const eligibleIds = new Set(eligible.map((e) => e.id))
      const excluded = new Set(allNodes.map((n) => n.id).filter((id) => !eligibleIds.has(id)))
      const candidateIds = hashRing.getCandidateNodes(chunkKey, targetCount, excluded)
      return { selectedIds: candidateIds, scores }
    }

    // Default: RESOURCE_BASED hybrid (hash ring candidates ranked by resource score)
    if (hashRing) {
      const eligibleIds = new Set(eligible.map((e) => e.id))
      const excluded = new Set(allNodes.map((n) => n.id).filter((id) => !eligibleIds.has(id)))
      const ringCandidates = hashRing.getCandidateNodes(chunkKey, Math.max(targetCount + 1, eligible.length), excluded)
      const scoreMap = new Map(scores.map((s) => [s.nodeId, s.score]))
      const ranked = [...ringCandidates].sort((a, b) => (scoreMap.get(b) ?? 0) - (scoreMap.get(a) ?? 0))
      return { selectedIds: ranked.slice(0, targetCount), scores }
    }

    return { selectedIds: scores.slice(0, targetCount).map((s) => s.nodeId), scores }
  }
}
