import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { Flame, Layers, Snowflake, Sparkles, Thermometer } from 'lucide-react'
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Progress } from '@/components/ui/Feedback'
import { useSynapseStore } from '@/store/useSynapseStore'
import { optimizationApi } from '@/services/api/endpoints'
import { formatBytes } from '@/lib/utils'

const GLASS_TOOLTIP = {
  backgroundColor: 'rgba(255, 255, 255, 0.9)',
  backdropFilter: 'blur(12px)',
  borderRadius: '12px',
  border: '1px solid rgba(255,255,255,0.9)',
  fontSize: '12px',
}

interface TierBucket {
  tier: string
  fileCount: number
  totalBytes: number | string
}

export default function OptimizationPage() {
  const { backendRole, addToast, hydrateWorkspace } = useSynapseStore()
  const isAdmin = backendRole === 'ADMIN'
  const [running, setRunning] = React.useState(false)

  const overviewQuery = useQuery({
    queryKey: ['optimization-overview'],
    queryFn: () => optimizationApi.overview(),
    refetchInterval: 20000,
  })

  const dedupQuery = useQuery({
    queryKey: ['optimization-dedup'],
    queryFn: () => optimizationApi.deduplication(),
  })

  const compressionQuery = useQuery({
    queryKey: ['optimization-compression'],
    queryFn: () => optimizationApi.compression(),
  })

  const tiersQuery = useQuery({
    queryKey: ['optimization-tiers'],
    queryFn: () => optimizationApi.tiers(),
  })

  const overview = (overviewQuery.data ?? {}) as Record<string, unknown>
  const dedup = (dedupQuery.data ?? overview.deduplication ?? {}) as Record<string, unknown>
  const comp = (compressionQuery.data ?? overview.compression ?? {}) as Record<string, unknown>
  const tierList = ((tiersQuery.data as { tiers?: TierBucket[] } | undefined)?.tiers ?? [])

  const duplicateFiles = Number(dedup.duplicateFiles ?? 0)
  const duplicateChunks = Number(dedup.duplicateChunks ?? 0)
  const originalBytes = Number(dedup.originalBytes ?? 0)
  const optimizedBytes = Number(dedup.optimizedBytes ?? 0)
  const savedBytes = Math.max(0, originalBytes - optimizedBytes)
  const dedupRatio = optimizedBytes > 0 ? (originalBytes / optimizedBytes).toFixed(2) : '1.00'

  const compressibleFiles = Number(comp.compressibleFiles ?? 0)
  const compOriginalBytes = Number(comp.originalBytes ?? 0)
  const compOptimizedBytes = Number(comp.compressedBytes ?? compOriginalBytes)
  const compSavedBytes = Math.max(0, compOriginalBytes - compOptimizedBytes)
  const compRatio =
    compOptimizedBytes > 0 && compOriginalBytes > 0
      ? (compOriginalBytes / compOptimizedBytes).toFixed(2)
      : '1.00'

  const chartData = [
    {
      metric: 'Deduplication',
      original: Number((originalBytes / 1024 ** 2).toFixed(2)),
      optimized: Number((optimizedBytes / 1024 ** 2).toFixed(2)),
    },
    {
      metric: 'Compression',
      original: Number((compOriginalBytes / 1024 ** 2).toFixed(2)),
      optimized: Number((compOptimizedBytes / 1024 ** 2).toFixed(2)),
    },
  ]

  const getTierStats = (tierName: string) => {
    const match = tierList.find((t) => t.tier?.toUpperCase() === tierName.toUpperCase())
    const bytes = Number(match?.totalBytes ?? 0)
    return {
      fileCount: Number(match?.fileCount ?? 0),
      bytesLabel: formatBytes(bytes),
      bytes,
    }
  }

  const totalTierBytes = tierList.reduce((acc, t) => acc + Number(t.totalBytes ?? 0), 0)

  const handleRunSweep = async () => {
    setRunning(true)
    try {
      await optimizationApi.scan()
      await optimizationApi.migrate()
      await Promise.all([
        overviewQuery.refetch(),
        dedupQuery.refetch(),
        compressionQuery.refetch(),
        tiersQuery.refetch(),
        hydrateWorkspace(),
      ])
      addToast({ title: 'Optimization scan & tiering sweep completed', type: 'success' })
    } catch (err) {
      addToast({
        title: 'Optimization sweep failed',
        description: err instanceof Error ? err.message : 'Request failed',
        type: 'error',
      })
    } finally {
      setRunning(false)
    }
  }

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
              Storage Optimization Dashboard
            </h1>
            <Badge variant="info">Live Analyzer</Badge>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Chunk-level SHA-256 deduplication, compression metrics, and Hot/Warm/Cold storage tiering.
          </p>
        </div>

        {isAdmin && (
          <Button onClick={() => void handleRunSweep()} disabled={running}>
            <Sparkles className="h-4 w-4" />
            {running ? 'Running Sweep...' : 'Run Optimization Sweep'}
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle>Content-Addressable Deduplication</CardTitle>
            <CardDescription>Measured SHA-256 chunk pooling across stored objects</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">Duplicate Files</p>
                <p className="mt-1 text-lg font-extrabold">{duplicateFiles}</p>
              </div>
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">Duplicate Chunks</p>
                <p className="mt-1 text-lg font-extrabold">{duplicateChunks}</p>
              </div>
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">Dedup Ratio</p>
                <p className="mt-1 text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                  {dedupRatio} : 1
                </p>
              </div>
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">Logical Size</p>
                <p className="mt-1 text-lg font-extrabold">{formatBytes(originalBytes)}</p>
              </div>
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">Stored Size</p>
                <p className="mt-1 text-lg font-extrabold">{formatBytes(optimizedBytes)}</p>
              </div>
              <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 p-3">
                <p className="text-emerald-700 dark:text-emerald-300 font-semibold">Saved</p>
                <p className="mt-1 text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                  {formatBytes(savedBytes)}
                </p>
              </div>
            </div>

            <div className="h-56">
              {originalBytes === 0 && compOriginalBytes === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                  Upload files to measure deduplication & compression footprint.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} vertical={false} />
                    <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} unit=" MB" />
                    <Tooltip contentStyle={GLASS_TOOLTIP} />
                    <Legend />
                    <Bar dataKey="original" name="Original (MB)" fill="#94A3B8" radius={[8, 8, 0, 0]} />
                    <Bar dataKey="optimized" name="Optimized (MB)" fill="#0EA5E9" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Compression Efficiency</CardTitle>
            <CardDescription>Lossless compression telemetry reported by storage coordinator</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">Compressible Files</p>
                <p className="mt-1 text-lg font-extrabold">{compressibleFiles}</p>
              </div>
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">Original Size</p>
                <p className="mt-1 text-lg font-extrabold">{formatBytes(compOriginalBytes)}</p>
              </div>
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">Compressed Size</p>
                <p className="mt-1 text-lg font-extrabold">{formatBytes(compOptimizedBytes)}</p>
              </div>
              <div className="synapse-surface p-3">
                <p className="text-[#64748B]">Compression Ratio</p>
                <p className="mt-1 text-lg font-extrabold text-[#0EA5E9]">{compRatio}x</p>
              </div>
              <div className="rounded-xl border border-sky-400/35 bg-sky-500/12 p-3 col-span-2">
                <p className="text-[#0284C7] dark:text-sky-300 font-semibold">Space Reclaimed</p>
                <p className="mt-1 text-lg font-extrabold text-[#0284C7] dark:text-sky-300">
                  {formatBytes(compSavedBytes)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Intelligent Storage Tiering</CardTitle>
          <CardDescription>Live file distribution across Hot, Warm, and Cold storage tiers</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { name: 'HOT', title: 'Hot Storage', icon: Flame, color: 'text-rose-500', rule: 'Frequently accessed objects' },
            { name: 'WARM', title: 'Warm Storage', icon: Thermometer, color: 'text-amber-500', rule: 'Standard active workspace files' },
            { name: 'COLD', title: 'Cold Storage', icon: Snowflake, color: 'text-[#0EA5E9]', rule: 'Infrequently accessed archives' },
          ].map((t) => {
            const Icon = t.icon
            const stats = getTierStats(t.name)
            const pct = totalTierBytes > 0 ? Math.round((stats.bytes / totalTierBytes) * 100) : 0
            return (
              <div key={t.name} className="synapse-surface p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2.5 text-sm font-extrabold">
                    <span className={`synapse-neu flex h-9 w-9 items-center justify-center ${t.color}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    {t.title}
                  </span>
                  <Badge variant="secondary">{stats.fileCount} files</Badge>
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Stored Volume</span>
                    <span className="font-bold">{stats.bytesLabel}</span>
                  </div>
                  <Progress value={pct} />
                </div>
                <p className="text-[11px] text-[#64748B] flex items-center gap-1">
                  <Layers className="h-3 w-3 shrink-0" /> {t.rule}
                </p>
              </div>
            )
          })}
        </CardContent>
      </Card>
    </motion.div>
  )
}
