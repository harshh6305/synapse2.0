import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { RefreshCw, Scale } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useSynapseStore } from '@/store/useSynapseStore'
import { analyticsApi, nodesApi } from '@/services/api/endpoints'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'

type Algorithm =
  | 'round-robin'
  | 'least-connections'
  | 'weighted'
  | 'consistent-hashing'
  | 'intelligent'

const ALGO_OPTIONS: { id: Algorithm; backendKey: string; label: string; summary: string }[] = [
  { id: 'round-robin', backendKey: 'ROUND_ROBIN', label: 'Round Robin', summary: 'Sequential cyclic distribution across active nodes.' },
  { id: 'least-connections', backendKey: 'LEAST_CONNECTIONS', label: 'Least Connections', summary: 'Routes to the node with fewest active streams.' },
  { id: 'weighted', backendKey: 'WEIGHTED', label: 'Weighted Round Robin', summary: 'Distributes proportionally to node capacity & weight.' },
  { id: 'consistent-hashing', backendKey: 'CONSISTENT_HASHING', label: 'Consistent Hashing', summary: 'Maps object keys onto a 360° virtual node hash ring.' },
  {
    id: 'intelligent',
    backendKey: 'RESOURCE_BASED',
    label: 'Intelligent Resource-Based',
    summary: 'Scores CPU, RAM, latency, and free storage dynamically.',
  },
]

const GLASS_TOOLTIP = {
  backgroundColor: 'rgba(255, 255, 255, 0.9)',
  backdropFilter: 'blur(12px)',
  borderRadius: '12px',
  border: '1px solid rgba(255,255,255,0.9)',
  fontSize: '12px',
}

interface LbNodeRow {
  id: string
  nodeCode?: string
  name?: string
  cpuUsage?: number
  memoryUsage?: number
  activeStreams?: number
  latencyMs?: number
  freeGb?: number
  storedChunks?: number
  suitabilityScore?: number
}

export default function LoadBalancingPage() {
  const { nodes, backendRole, addToast } = useSynapseStore()
  const isAdmin = backendRole === 'ADMIN'
  const activeNodes = nodes.filter((n) => n.status !== 'offline')
  const [updatingAlgo, setUpdatingAlgo] = React.useState(false)

  const lbQuery = useQuery({
    queryKey: ['analytics-lb'],
    queryFn: () => analyticsApi.loadBalancing(),
    refetchInterval: 10000,
  })

  const ringQuery = useQuery({
    queryKey: ['hash-ring'],
    queryFn: () => nodesApi.hashRing(),
    refetchInterval: 15000,
  })

  const lbData = (lbQuery.data ?? {}) as {
    algorithm?: string
    nodes?: LbNodeRow[]
  }

  const activeAlgoId: Algorithm = React.useMemo(() => {
    const raw = (lbData.algorithm || 'RESOURCE_BASED').toUpperCase()
    return (
      ALGO_OPTIONS.find((a) => a.backendKey === raw || a.id.toUpperCase() === raw)?.id ||
      'intelligent'
    )
  }, [lbData.algorithm])

  const handleSelectAlgorithm = async (opt: (typeof ALGO_OPTIONS)[number]) => {
    if (!isAdmin) {
      addToast({ title: 'Administrator role required to change routing policy', type: 'warning' })
      return
    }
    setUpdatingAlgo(true)
    try {
      await analyticsApi.setLoadBalancingAlgorithm(opt.backendKey)
      await lbQuery.refetch()
      addToast({ title: `Routing strategy set to ${opt.label}`, type: 'success' })
    } catch (err) {
      addToast({
        title: 'Failed to update routing strategy',
        description: err instanceof Error ? err.message : 'Unable to update policy',
        type: 'error',
      })
    } finally {
      setUpdatingAlgo(false)
    }
  }

  const telemetryByNode = lbData.nodes ?? []

  const chartData = nodes.map((n) => {
    const match = telemetryByNode.find((t) => t.id === n.id || t.nodeCode === n.name)
    return {
      name: n.name,
      chunks: Number(match?.storedChunks ?? n.storedChunks),
      connections: Number(match?.activeStreams ?? n.activeConnections),
    }
  })

  const ringSlots = ((ringQuery.data as { ring?: Array<{ nodeId: string; vnodeCount?: number }> } | undefined)?.ring ?? [])

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
              Intelligent Load Balancing
            </h1>
            <Badge variant="info">
              {ALGO_OPTIONS.find((a) => a.id === activeAlgoId)?.label}
            </Badge>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Live coordinator request-routing algorithm, consistent hash ring state, and node suitability scores.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void Promise.all([lbQuery.refetch(), ringQuery.refetch()])}
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#0EA5E9]" />
          Refresh Telemetry
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {ALGO_OPTIONS.map((opt) => {
          const active = activeAlgoId === opt.id
          return (
            <button
              key={opt.id}
              disabled={updatingAlgo}
              onClick={() => void handleSelectAlgorithm(opt)}
              className={`text-left p-4 transition-all ${
                active
                  ? 'synapse-card border-sky-400/70 ring-2 ring-sky-400/30 bg-sky-500/10'
                  : 'synapse-neu hover:-translate-y-0.5'
              }`}
            >
              <div className="flex items-center justify-between">
                <Scale className={`h-4 w-4 ${active ? 'text-[#0EA5E9]' : 'text-[#64748B]'}`} />
                {active && <Badge variant="default">Active</Badge>}
              </div>
              <p className="mt-2.5 text-xs font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
                {opt.label}
              </p>
              <p className="mt-1 text-[11px] text-[#64748B] leading-snug">{opt.summary}</p>
            </button>
          )
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Consistent Hashing Ring</CardTitle>
            <CardDescription>
              {activeNodes.length} active nodes · {ringSlots.length} ring entries registered
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center">
            {activeNodes.length === 0 ? (
              <div className="py-16 text-xs text-[#64748B]">
                No online storage nodes on the hash ring.
              </div>
            ) : (
              <svg viewBox="0 0 260 260" className="w-60 h-60">
                <defs>
                  <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#38BDF8" />
                    <stop offset="100%" stopColor="#0284C7" />
                  </linearGradient>
                </defs>
                <circle
                  cx="130"
                  cy="130"
                  r="92"
                  fill="none"
                  stroke="#94A3B8"
                  strokeOpacity="0.45"
                  strokeWidth="3.5"
                  strokeDasharray="6 4"
                />
                <circle cx="130" cy="130" r="36" fill="#0EA5E9" fillOpacity="0.14" stroke="#38BDF8" strokeWidth="1.5" />
                <text x="130" y="126" textAnchor="middle" className="fill-[#0284C7] dark:fill-sky-300 text-[10px] font-bold">
                  HASH RING
                </text>
                <text x="130" y="140" textAnchor="middle" className="fill-[#64748B] text-[9px]">
                  {activeNodes.length} active
                </text>

                {activeNodes.map((node, idx) => {
                  const angle = (idx / activeNodes.length) * Math.PI * 2 - Math.PI / 2
                  const x = 130 + 92 * Math.cos(angle)
                  const y = 130 + 92 * Math.sin(angle)
                  return (
                    <g key={node.id}>
                      <line
                        x1="130"
                        y1="130"
                        x2={x}
                        y2={y}
                        stroke="#0EA5E9"
                        strokeOpacity={0.5}
                        strokeWidth={1.5}
                      />
                      <circle
                        cx={x}
                        cy={y}
                        r={15}
                        fill={node.status === 'degraded' ? '#F59E0B' : 'url(#ringGrad)'}
                      />
                      <text x={x} y={y + 3} textAnchor="middle" className="fill-white text-[9px] font-bold">
                        N{idx + 1}
                      </text>
                    </g>
                  )
                })}
              </svg>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Node Workload Distribution</CardTitle>
            <CardDescription>Live stored chunk count and active coordinator streams</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {chartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                No storage nodes reporting workload metrics yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip contentStyle={GLASS_TOOLTIP} />
                  <Legend />
                  <Bar dataKey="chunks" name="Stored Chunks" fill="#0EA5E9" radius={[8, 8, 0, 0]} />
                  <Bar dataKey="connections" name="Active Streams" fill="#94A3B8" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Node Suitability & Routing Telemetry</CardTitle>
          <CardDescription>Measured resource posture evaluated by the coordinator</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {nodes.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B]">
              No storage nodes registered in coordinator telemetry.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-700/60 text-[#64748B]">
                  <th className="pb-2.5 font-semibold">Node</th>
                  <th className="pb-2.5 font-semibold">Stored Chunks</th>
                  <th className="pb-2.5 font-semibold">Active Streams</th>
                  <th className="pb-2.5 font-semibold">CPU</th>
                  <th className="pb-2.5 font-semibold">Latency</th>
                  <th className="pb-2.5 font-semibold">Storage Free</th>
                  <th className="pb-2.5 font-semibold">Suitability Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/70">
                {nodes.map((n) => {
                  const match = telemetryByNode.find((t) => t.id === n.id || t.nodeCode === n.name)
                  const freeGb = Math.max(0, Number((n.totalStorageGb - n.usedStorageGb).toFixed(2)))
                  const freePct = n.totalStorageGb > 0 ? (freeGb / n.totalStorageGb) * 100 : 0
                  const score =
                    n.status === 'offline'
                      ? 0
                      : Math.round(
                          match?.suitabilityScore ??
                            Math.max(10, Math.min(99, 100 - n.cpuPercent * 0.35 - n.latencyMs * 0.8 + freePct * 0.25))
                        )
                  return (
                    <tr key={n.id} className="hover:bg-sky-500/5">
                      <td className="py-3 font-bold">{n.name}</td>
                      <td className="py-3 font-mono">{n.storedChunks.toLocaleString()}</td>
                      <td className="py-3">{Number(match?.activeStreams ?? n.activeConnections)}</td>
                      <td className="py-3">{n.cpuPercent.toFixed(1)}%</td>
                      <td className="py-3">{n.latencyMs} ms</td>
                      <td className="py-3">{freeGb} GB</td>
                      <td className="py-3">
                        <Badge variant={score >= 75 ? 'success' : score >= 50 ? 'warning' : 'destructive'}>
                          {score} / 100
                        </Badge>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </motion.div>
  )
}
