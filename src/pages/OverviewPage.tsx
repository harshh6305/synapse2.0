import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  Activity,
  Bot,
  Calendar,
  Cpu,
  Database,
  Eye,
  FileText,
  FolderPlus,
  Gauge,
  HardDrive,
  Layers,
  Network,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { aiApi, analyticsApi } from '@/services/api/endpoints'
import { useSynapseStore } from '@/store/useSynapseStore'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { Input } from '@/components/ui/Input'
import { formatBytes, formatRelativeTime } from '@/lib/utils'
import type { StorageNode } from '@/types/synapse'

const GLASS_TOOLTIP_STYLE = {
  backgroundColor: 'rgba(255, 255, 255, 0.9)',
  backdropFilter: 'blur(14px)',
  borderRadius: '14px',
  border: '1px solid rgba(255, 255, 255, 0.9)',
  boxShadow: '0 10px 28px -6px rgba(15, 23, 42, 0.14)',
  fontSize: '12px',
  color: '#0F172A',
}

const CATEGORY_COLORS: Record<string, string> = {
  Documents: '#0EA5E9',
  Images: '#38BDF8',
  Videos: '#6366F1',
  Audio: '#14B8A6',
  Archives: '#F59E0B',
  Code: '#8B5CF6',
  Other: '#94A3B8',
}

export default function OverviewPage() {
  const navigate = useNavigate()
  const {
    files,
    nodes,
    auditLogs,
    lastSyncTime,
    setUploadModalOpen,
    createFolder,
    backendRole,
    hydrateWorkspace,
  } = useSynapseStore()

  const [perfMetric, setPerfMetric] = React.useState<'throughput' | 'latency'>('throughput')
  const [folderModalOpen, setFolderModalOpen] = React.useState(false)
  const [newFolderName, setNewFolderName] = React.useState('')
  const [selectedPreviewNode, setSelectedPreviewNode] = React.useState<StorageNode | null>(null)

  const dashboardQuery = useQuery({
    queryKey: ['analytics-dashboard'],
    queryFn: () => analyticsApi.dashboard(),
  })
  const storageQuery = useQuery({
    queryKey: ['analytics-storage'],
    queryFn: () => analyticsApi.storage(),
  })
  const networkQuery = useQuery({
    queryKey: ['analytics-network'],
    queryFn: () => analyticsApi.network(),
  })
  const insightsQuery = useQuery({
    queryKey: ['ai-insights'],
    queryFn: () => aiApi.insights(),
  })

  const dash = dashboardQuery.data
  const totalStorageBytes = Number(dash?.totalStorageBytes ?? 0)
  const usedStorageBytes = Number(dash?.usedStorageBytes ?? 0)
  const availableBytes = Math.max(0, totalStorageBytes - usedStorageBytes)

  const storageBreakdown = React.useMemo(() => {
    const rows = (storageQuery.data || []).map((g: any) => ({
      name: g.category || 'Other',
      valueBytes: Number(g._sum?.sizeBytes || 0),
      color: CATEGORY_COLORS[g.category] || '#94A3B8',
    }))
    if (availableBytes > 0) {
      rows.push({ name: 'Available', valueBytes: availableBytes, color: '#CBD5E1' })
    }
    return rows
  }, [storageQuery.data, availableBytes])

  const networkSeries = React.useMemo(() => {
    return (networkQuery.data || []).map((m: any) => ({
      time: new Date(m.recordedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      throughput: Number(m.throughputMbps || 0),
      latency: Number(m.avgLatencyMs || 0),
    }))
  }, [networkQuery.data])

  const recentFiles = files.filter((f) => !f.trashed && !f.isFolder).slice(0, 6)
  const insights = insightsQuery.data || []

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  const activeNodesCount = dash?.activeNodes ?? nodes.filter((n) => n.status === 'online' || n.status === 'degraded').length
  const totalNodesCount = dash?.totalNodes ?? nodes.length

  const kpis = [
    {
      label: 'Total Storage',
      value: formatBytes(totalStorageBytes),
      context: `${totalNodesCount} registered node(s)`,
      icon: HardDrive,
    },
    {
      label: 'Used Storage',
      value: formatBytes(usedStorageBytes),
      context: `${formatBytes(availableBytes)} free`,
      icon: Database,
    },
    {
      label: 'Total Files',
      value: String(dash?.totalFiles ?? files.filter((f) => !f.trashed && !f.isFolder).length),
      context: `${dash?.totalChunks ?? 0} stored chunk(s)`,
      icon: FileText,
    },
    {
      label: 'Active Nodes',
      value: `${activeNodesCount}/${totalNodesCount}`,
      context: 'Live heartbeat status',
      icon: Server,
    },
    {
      label: 'Cluster Availability',
      value: totalNodesCount > 0 ? `${dash?.availabilityPercent ?? 0}%` : '0%',
      context: 'Measured node readiness',
      icon: ShieldCheck,
    },
    {
      label: 'Deduplication Savings',
      value: formatBytes(Number(dash?.dedupSavingsBytes ?? 0)),
      context: 'SHA-256 chunk pooling',
      icon: Layers,
    },
    {
      label: 'Network Throughput',
      value: networkSeries.length > 0 ? `${networkSeries[networkSeries.length - 1].throughput} MB/s` : '0 MB/s',
      context: networkSeries.length > 0 ? 'Measured I/O' : 'No transfer samples yet',
      icon: Activity,
    },
    {
      label: 'Average Latency',
      value: `${dash?.avgLatencyMs ?? 0} ms`,
      context: 'Mean node RTT',
      icon: Gauge,
    },
  ]

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newFolderName.trim()) return
    await createFolder(newFolderName.trim(), null)
    setNewFolderName('')
    setFolderModalOpen(false)
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      className="space-y-6"
    >
      <div className="relative overflow-hidden synapse-card p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-sky-400/20 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
              Welcome to Synapse
            </h1>
            <Badge variant="info">{backendRole} Session</Badge>
          </div>
          <p className="text-sm text-[#475569] dark:text-[#94A3B8] max-w-2xl">
            Manage your files, monitor distributed infrastructure, and optimize your storage intelligently.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5 synapse-surface px-2.5 py-1">
              <Calendar className="h-3.5 w-3.5 text-[#0EA5E9]" />
              {todayFormatted}
            </span>
            <button
              onClick={() => {
                void hydrateWorkspace()
                void dashboardQuery.refetch()
                void storageQuery.refetch()
                void networkQuery.refetch()
                void insightsQuery.refetch()
              }}
              className="inline-flex items-center gap-1.5 synapse-surface px-2.5 py-1 hover:text-[#0EA5E9]"
            >
              <RefreshCw className="h-3.5 w-3.5 text-emerald-500" />
              Last synchronized: {lastSyncTime}
            </button>
          </div>
        </div>

        <div className="relative flex flex-wrap items-center gap-2.5 shrink-0">
          {backendRole !== 'VIEWER' && (
            <>
              <Button onClick={() => setUploadModalOpen(true)}>
                <Upload className="h-4 w-4" />
                Upload Files
              </Button>
              <Button variant="outline" onClick={() => setFolderModalOpen(true)}>
                <FolderPlus className="h-4 w-4 text-[#0EA5E9]" />
                Create Folder
              </Button>
            </>
          )}
          <Button variant="secondary" onClick={() => navigate('/topology')}>
            <Network className="h-4 w-4 text-[#0EA5E9]" />
            View Infrastructure
          </Button>
        </div>
      </div>

      {/* 8 Live KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi, index) => {
          const Icon = kpi.icon
          return (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: index * 0.03 }}
              whileHover={{ y: -2 }}
            >
              <Card className="h-full hover:border-sky-300/80 dark:hover:border-sky-400/25">
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="synapse-neu flex h-10 w-10 items-center justify-center text-[#0EA5E9]">
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="mt-3.5">
                    <p className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">{kpi.label}</p>
                    <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
                      {kpi.value}
                    </p>
                    <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">{kpi.context}</p>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )
        })}
      </div>

      {/* Storage Overview + Network Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-5">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Storage Overview</CardTitle>
              <CardDescription>Measured cluster capacity breakdown</CardDescription>
            </div>
            <Button variant="secondary" size="sm" onClick={() => navigate('/optimization')}>
              Optimize
            </Button>
          </CardHeader>
          <CardContent>
            {storageBreakdown.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-xs text-[#64748B]">
                No storage capacity data reported yet.
              </div>
            ) : (
              <>
                <div className="relative h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={storageBreakdown}
                        dataKey="valueBytes"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={66}
                        outerRadius={94}
                        paddingAngle={3}
                        stroke="rgba(255,255,255,0.6)"
                        strokeWidth={1.5}
                      >
                        {storageBreakdown.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: number) => [formatBytes(val), 'Size']}
                        contentStyle={GLASS_TOOLTIP_STYLE}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <div className="synapse-neu flex h-24 w-24 flex-col items-center justify-center rounded-full px-2">
                      <span className="text-xs font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
                        {formatBytes(usedStorageBytes)}
                      </span>
                      <span className="text-[10px] font-semibold text-[#64748B]">
                        of {formatBytes(totalStorageBytes)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                  {storageBreakdown.map((item) => (
                    <div key={item.name} className="synapse-surface flex items-center justify-between px-2.5 py-1.5">
                      <span className="flex items-center gap-2 text-[#475569] dark:text-[#94A3B8] truncate">
                        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                        {item.name}
                      </span>
                      <span className="font-bold">{formatBytes(item.valueBytes)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="flex-col sm:flex-row sm:items-center sm:justify-between gap-3 space-y-0">
            <div>
              <CardTitle>Network Performance</CardTitle>
              <CardDescription>Measured cluster throughput and RTT latency</CardDescription>
            </div>
            <div className="flex items-center gap-1.5 synapse-surface p-1">
              {(['throughput', 'latency'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setPerfMetric(m)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition-all ${
                    perfMetric === m
                      ? 'bg-white dark:bg-slate-800 text-[#0284C7] dark:text-sky-300 shadow-neu-raised dark:shadow-neu-raised-dark'
                      : 'text-[#64748B]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {networkSeries.length === 0 ? (
              <div className="h-72 flex items-center justify-center text-xs text-[#64748B] synapse-surface">
                Insufficient network telemetry samples recorded yet.
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={networkSeries} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94A3B8" strokeOpacity={0.22} vertical={false} />
                    <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={GLASS_TOOLTIP_STYLE} />
                    {perfMetric === 'throughput' ? (
                      <Area
                        type="monotone"
                        dataKey="throughput"
                        name="Throughput (MB/s)"
                        stroke="#0EA5E9"
                        strokeWidth={2.5}
                        fill="#0EA5E9"
                        fillOpacity={0.22}
                      />
                    ) : (
                      <Area
                        type="monotone"
                        dataKey="latency"
                        name="Latency (ms)"
                        stroke="#F59E0B"
                        strokeWidth={2.5}
                        fill="#F59E0B"
                        fillOpacity={0.2}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Distributed Network Preview + AI Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Distributed Network Preview</CardTitle>
              <CardDescription>Live status of registered storage nodes</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate('/topology')}>
              Open Full Topology
            </Button>
          </CardHeader>
          <CardContent>
            <div className="synapse-surface p-4 sm:p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg mx-auto">
                <div className="synapse-card flex items-center gap-3 p-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-[#0284C7] text-white shadow-sm">
                    <Cpu className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold">Storage Coordinator</p>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                      Connected
                    </p>
                  </div>
                </div>
                <div className="synapse-card flex items-center gap-3 p-3">
                  <div className="synapse-neu flex h-9 w-9 items-center justify-center text-indigo-500">
                    <Database className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold">PostgreSQL Metadata</p>
                    <p className="text-[11px] text-[#64748B]">{dash?.totalChunks ?? 0} Chunks Indexed</p>
                  </div>
                </div>
              </div>

              <div className="my-3 flex justify-center">
                <div className="h-5 w-0.5 rounded-full bg-gradient-to-b from-sky-400 to-sky-200/40" />
              </div>

              {nodes.length === 0 ? (
                <p className="text-xs text-center text-[#64748B] py-4">
                  No storage nodes registered yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                  {nodes.map((node) => {
                    const pct =
                      node.totalStorageGb > 0
                        ? Math.round((node.usedStorageGb / node.totalStorageGb) * 100)
                        : 0
                    const dotColor =
                      node.status === 'online'
                        ? 'bg-emerald-500'
                        : node.status === 'degraded'
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                    return (
                      <button
                        key={node.id}
                        onClick={() => setSelectedPreviewNode(node)}
                        className="text-left synapse-neu p-3.5 hover:-translate-y-0.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold">{node.name}</span>
                          <span className={`h-2.5 w-2.5 rounded-full ${dotColor}`} />
                        </div>
                        <p className="mt-1 text-[11px] text-[#64748B] font-mono">{node.ip}</p>
                        <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-900 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-sky-400 to-[#0284C7]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[11px] font-semibold text-[#64748B]">
                          <span>{pct}% disk</span>
                          <span>{node.latencyMs} ms</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2.5">
              <div className="synapse-neu flex h-8 w-8 items-center justify-center text-[#0EA5E9]">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>System & AI Insights</CardTitle>
                <CardDescription>Computed from measured cluster metrics</CardDescription>
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => navigate('/ai-assistant')}>
              <Bot className="h-3.5 w-3.5 text-[#0EA5E9]" />
              Ask AI
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {insights.length === 0 ? (
              <div className="synapse-surface p-4 text-xs text-[#64748B]">
                No capacity warnings or under-replication advisories detected.
              </div>
            ) : (
              insights.map((insight: any) => (
                <div
                  key={insight.id}
                  className="rounded-xl border border-white/80 dark:border-slate-700/40 border-l-4 border-l-[#0EA5E9] bg-white/55 dark:bg-slate-950/45 p-3"
                >
                  <p className="text-xs font-bold">{insight.title}</p>
                  <p className="mt-1 text-[11px] text-[#64748B]">{insight.description}</p>
                  <button
                    onClick={() => navigate(insight.actionRoute || '/')}
                    className="mt-1.5 text-[11px] font-bold text-[#0284C7] hover:underline"
                  >
                    Inspect →
                  </button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Files + Audit Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="xl:col-span-8">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent Files</CardTitle>
              <CardDescription>Latest files persisted in PostgreSQL & storage nodes</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate('/files')}>
              View All Files
            </Button>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {recentFiles.length === 0 ? (
              <div className="synapse-surface p-6 text-center text-xs text-[#64748B]">
                No files uploaded yet. Click "Upload Files" to store your first distributed object.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200/70 dark:border-slate-700/60 text-[#64748B]">
                    <th className="pb-2.5 font-semibold">File Name</th>
                    <th className="pb-2.5 font-semibold">Category</th>
                    <th className="pb-2.5 font-semibold">Size</th>
                    <th className="pb-2.5 font-semibold">Modified</th>
                    <th className="pb-2.5 font-semibold">Replication</th>
                    <th className="pb-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/70">
                  {recentFiles.map((file) => (
                    <tr key={file.id} className="hover:bg-sky-500/5">
                      <td className="py-3 pr-3 font-semibold max-w-[220px] truncate">{file.name}</td>
                      <td className="py-3 pr-3 text-[#64748B]">{file.category}</td>
                      <td className="py-3 pr-3 font-mono text-[11px]">{formatBytes(file.sizeBytes)}</td>
                      <td className="py-3 pr-3 text-[#64748B]">{formatRelativeTime(file.modifiedAt)}</td>
                      <td className="py-3 pr-3">
                        <Badge variant={file.replicationStatus === 'Replicated' ? 'success' : 'warning'}>
                          RF {file.replicationFactor}/{file.targetReplicationFactor}
                        </Badge>
                      </td>
                      <td className="py-3 text-right">
                        <Button variant="secondary" size="sm" onClick={() => navigate('/files')}>
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-4">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent System Activity</CardTitle>
              <CardDescription>Live audit log events</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/logs')}>
              Audit Trail
            </Button>
          </CardHeader>
          <CardContent>
            {auditLogs.length === 0 ? (
              <div className="synapse-surface p-6 text-center text-xs text-[#64748B]">
                No audit events recorded yet.
              </div>
            ) : (
              <div className="relative space-y-4 before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200/80 dark:before:bg-slate-700/60">
                {auditLogs.slice(0, 6).map((act) => (
                  <div key={act.id} className="relative pl-6">
                    <span className="absolute left-1 top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white/80 dark:ring-slate-900/90 bg-[#0EA5E9]" />
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold">{act.action}</p>
                      <span className="text-[10px] text-[#64748B] shrink-0">
                        {formatRelativeTime(act.timestamp)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#64748B] truncate">{act.resource}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Modal
        open={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        title="Create New Folder"
        size="sm"
      >
        <form onSubmit={handleCreateFolder} className="space-y-4">
          <Input
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Folder name..."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setFolderModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Folder</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedPreviewNode)}
        onClose={() => setSelectedPreviewNode(null)}
        title={selectedPreviewNode ? `${selectedPreviewNode.name} · Telemetry` : ''}
        size="sm"
      >
        {selectedPreviewNode && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">IP Address</p>
                <p className="mt-0.5 font-mono font-bold">{selectedPreviewNode.ip}</p>
              </div>
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">Status</p>
                <p className="mt-0.5 font-bold capitalize">{selectedPreviewNode.status}</p>
              </div>
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">CPU / RAM</p>
                <p className="mt-0.5 font-bold">
                  {selectedPreviewNode.cpuPercent}% / {selectedPreviewNode.ramPercent}%
                </p>
              </div>
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">Latency</p>
                <p className="mt-0.5 font-bold">{selectedPreviewNode.latencyMs} ms</p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSelectedPreviewNode(null)}>
                Close
              </Button>
              <Button
                onClick={() => {
                  const id = selectedPreviewNode.id
                  setSelectedPreviewNode(null)
                  navigate(`/nodes/${id}`)
                }}
              >
                Open Node Console
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </motion.div>
  )
}
