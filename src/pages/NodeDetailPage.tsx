import * as React from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { ArrowLeft, Cpu, HardDrive, Server, ShieldCheck } from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useSynapseStore } from '@/store/useSynapseStore'
import { nodesApi, recoveryApi } from '@/services/api/endpoints'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'

const GLASS_TOOLTIP = {
  backgroundColor: 'rgba(255, 255, 255, 0.9)',
  backdropFilter: 'blur(12px)',
  borderRadius: '12px',
  border: '1px solid rgba(255,255,255,0.9)',
  fontSize: '12px',
}

interface MetricRow {
  recordedAt?: string
  timestamp?: string
  createdAt?: string
  cpuUsage?: number
  cpuPercent?: number
  memoryUsage?: number
  ramPercent?: number
  throughputMbps?: number
  latencyMs?: number
}

interface NodeChunkRow {
  id: string
  chunkId: string
  isPrimary?: boolean
  verified?: boolean
  corrupted?: boolean
  chunk?: {
    id: string
    sha256: string
    originalSizeBytes: number
    storedSizeBytes: number
    compressed?: boolean
  }
}

export default function NodeDetailPage() {
  const { nodeId } = useParams<{ nodeId: string }>()
  const navigate = useNavigate()
  const { nodes, backendRole, hydrateWorkspace, addToast } = useSynapseStore()
  const isAdmin = backendRole === 'ADMIN'
  const [toggling, setToggling] = React.useState(false)

  const targetId = nodeId || nodes[0]?.id || ''
  const storeNode = nodes.find((n) => n.id === targetId || n.name === targetId) || nodes[0]

  const nodeQuery = useQuery({
    queryKey: ['node-detail', targetId],
    queryFn: () => nodesApi.get(targetId),
    enabled: Boolean(targetId),
    refetchInterval: 15000,
  })

  const metricsQuery = useQuery({
    queryKey: ['node-metrics', targetId],
    queryFn: () => nodesApi.metrics(targetId),
    enabled: Boolean(targetId),
    refetchInterval: 15000,
  })

  const chunksQuery = useQuery({
    queryKey: ['node-chunks', targetId],
    queryFn: () => nodesApi.chunks(targetId),
    enabled: Boolean(targetId),
  })

  const apiNode =
    (nodeQuery.data as { node?: Record<string, unknown> } | undefined)?.node ??
    (nodeQuery.data as Record<string, unknown> | undefined)
  const nodeName = String(apiNode?.name ?? apiNode?.nodeCode ?? storeNode?.name ?? targetId)
  const rawStatus = String(apiNode?.status ?? storeNode?.status ?? 'offline').toLowerCase()
  const status = rawStatus === 'healthy' ? 'online' : rawStatus
  const ip = String(apiNode?.ipAddress ?? apiNode?.host ?? storeNode?.ip ?? '127.0.0.1')
  const region = String(apiNode?.rackRegion ?? apiNode?.zone ?? storeNode?.region ?? 'Local Cluster')
  const cpuPercent = Number(apiNode?.cpuUsage ?? storeNode?.cpuPercent ?? 0)
  const ramPercent = Number(apiNode?.memoryUsage ?? storeNode?.ramPercent ?? 0)
  const usedGb =
    apiNode?.usedStorageBytes != null
      ? Number((Number(apiNode.usedStorageBytes) / 1024 ** 3).toFixed(2))
      : storeNode?.usedStorageGb ?? 0
  const totalGb =
    apiNode?.totalStorageBytes != null
      ? Number((Number(apiNode.totalStorageBytes) / 1024 ** 3).toFixed(2))
      : storeNode?.totalStorageGb ?? 0
  const uptimeText = storeNode?.uptime ?? '—'

  const rawMetricList: MetricRow[] = Array.isArray(metricsQuery.data)
    ? (metricsQuery.data as MetricRow[])
    : ((metricsQuery.data as { metrics?: MetricRow[] } | undefined)?.metrics ?? [])

  const rawMetrics = rawMetricList.map((m) => ({
    time: new Date(m.recordedAt ?? m.timestamp ?? m.createdAt ?? Date.now()).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
    cpu: Number((m.cpuUsage ?? m.cpuPercent ?? 0).toFixed(1)),
    ram: Number((m.memoryUsage ?? m.ramPercent ?? 0).toFixed(1)),
    throughputMbps: Number((m.throughputMbps ?? 0).toFixed(2)),
    latencyMs: Number(m.latencyMs ?? 0),
  }))

  const nodeChunks: NodeChunkRow[] = Array.isArray(chunksQuery.data)
    ? (chunksQuery.data as NodeChunkRow[])
    : ((chunksQuery.data as { chunks?: NodeChunkRow[] } | undefined)?.chunks ?? [])
  const totalChunksCount = Number(
    (apiNode?._count as { replicas?: number } | undefined)?.replicas ??
      storeNode?.storedChunks ??
      nodeChunks.length
  )

  const handleToggleOffline = async () => {
    if (!targetId) return
    setToggling(true)
    try {
      const mode = status === 'offline' ? 'restore' : 'disconnect'
      await recoveryApi.simulate(targetId, mode)
      await Promise.all([hydrateWorkspace(), nodeQuery.refetch()])
      addToast({
        title: mode === 'restore' ? `${nodeName} restored online` : `${nodeName} marked offline`,
        type: mode === 'restore' ? 'success' : 'warning',
      })
    } catch (err) {
      addToast({
        title: 'Operation failed',
        description: err instanceof Error ? err.message : 'Unable to update node status',
        type: 'error',
      })
    } finally {
      setToggling(false)
    }
  }

  if (!targetId) {
    return (
      <Card>
        <CardContent className="py-16 text-center space-y-2">
          <p className="text-sm font-bold">No Storage Node Selected</p>
          <Button variant="outline" size="sm" onClick={() => navigate('/nodes')}>
            Back to Nodes
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="icon" onClick={() => navigate('/nodes')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
                {nodeName}
              </h1>
              <Badge
                variant={
                  status === 'online'
                    ? 'success'
                    : status === 'degraded'
                      ? 'warning'
                      : 'destructive'
                }
              >
                {status}
              </Badge>
            </div>
            <p className="text-xs text-[#64748B] font-mono">
              {ip} · {region} · Uptime {uptimeText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              disabled={toggling}
              onClick={() => void handleToggleOffline()}
            >
              {status === 'offline' ? 'Bring Online' : 'Simulate Offline'}
            </Button>
          )}
          <Button size="sm" onClick={() => navigate('/recovery')}>
            Fault Recovery Center
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B] flex items-center gap-1.5 font-semibold">
              <Cpu className="h-3.5 w-3.5 text-[#0EA5E9]" /> CPU Load
            </p>
            <p className="mt-1.5 text-2xl font-extrabold">{cpuPercent.toFixed(1)}%</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B] flex items-center gap-1.5 font-semibold">
              <Server className="h-3.5 w-3.5 text-indigo-500" /> Memory Usage
            </p>
            <p className="mt-1.5 text-2xl font-extrabold">{ramPercent.toFixed(1)}%</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B] flex items-center gap-1.5 font-semibold">
              <HardDrive className="h-3.5 w-3.5 text-teal-500" /> Disk Used
            </p>
            <p className="mt-1.5 text-2xl font-extrabold">
              {usedGb} / {totalGb} GB
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-[#64748B] flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Stored Chunks
            </p>
            <p className="mt-1.5 text-2xl font-extrabold">{totalChunksCount.toLocaleString()}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle>CPU & RAM Utilization History</CardTitle>
            <CardDescription>Live heartbeat sampling series from coordinator telemetry</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {rawMetrics.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                No heartbeat metric samples recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={rawMetrics}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} vertical={false} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} unit="%" />
                  <Tooltip contentStyle={GLASS_TOOLTIP} />
                  <Area type="monotone" dataKey="cpu" name="CPU %" stroke="#0EA5E9" fill="#0EA5E9" fillOpacity={0.22} strokeWidth={2} />
                  <Area type="monotone" dataKey="ram" name="RAM %" stroke="#6366F1" fill="#6366F1" fillOpacity={0.14} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Throughput & Latency Telemetry</CardTitle>
            <CardDescription>Real measured coordinator-to-node network profile</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {rawMetrics.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                No throughput samples recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={rawMetrics}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} vertical={false} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip contentStyle={GLASS_TOOLTIP} />
                  <Area type="monotone" dataKey="throughputMbps" name="Throughput (MB/s)" stroke="#10B981" fill="#10B981" fillOpacity={0.18} strokeWidth={2} />
                  <Area type="monotone" dataKey="latencyMs" name="Latency (ms)" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.14} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Hosted Chunk Inventory</CardTitle>
          <CardDescription>Primary and replica blocks persisted on {nodeName}</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {nodeChunks.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#64748B]">
              No chunks currently stored on {nodeName}. Upload files to populate distributed chunks.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-700/60 text-[#64748B]">
                  <th className="pb-2">Chunk ID</th>
                  <th className="pb-2">SHA-256 Digest</th>
                  <th className="pb-2">Role</th>
                  <th className="pb-2">Size</th>
                  <th className="pb-2">Integrity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/70">
                {nodeChunks.map((chk) => (
                  <tr key={chk.id}>
                    <td className="py-2.5 font-mono font-bold text-[#0EA5E9]">
                      {chk.chunkId.slice(0, 12)}
                    </td>
                    <td className="py-2.5 font-mono truncate max-w-[220px]">
                      {chk.chunk?.sha256 ? `${chk.chunk.sha256.slice(0, 20)}...` : '—'}
                    </td>
                    <td className="py-2.5">
                      <Badge variant={chk.isPrimary ? 'default' : 'secondary'}>
                        {chk.isPrimary ? 'Primary' : 'Replica'}
                      </Badge>
                    </td>
                    <td className="py-2.5">
                      {((chk.chunk?.originalSizeBytes ?? 0) / (1024 * 1024)).toFixed(2)} MB
                    </td>
                    <td className="py-2.5">
                      <Badge variant={chk.verified && !chk.corrupted ? 'success' : 'warning'}>
                        {chk.corrupted ? 'CORRUPTED' : chk.verified ? 'VERIFIED' : 'PENDING'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </motion.div>
  )
}
