import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { CalendarClock, TrendingUp } from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { analyticsApi } from '@/services/api/endpoints'
import { useSynapseStore } from '@/store/useSynapseStore'

const GLASS_TOOLTIP = {
  backgroundColor: 'rgba(255, 255, 255, 0.9)',
  backdropFilter: 'blur(12px)',
  borderRadius: '12px',
  border: '1px solid rgba(255,255,255,0.9)',
  fontSize: '12px',
}

interface ForecastPoint {
  date?: string
  day?: string
  projectedGb?: number
  projectedBytes?: number
}

export default function AnalyticsPage() {
  const { nodes } = useSynapseStore()
  const [horizon, setHorizon] = React.useState<'7d' | '30d' | '90d'>('30d')

  const forecastQuery = useQuery({
    queryKey: ['analytics-forecast'],
    queryFn: () => analyticsApi.forecast(),
    refetchInterval: 30000,
  })

  const totalClusterGb = Number(
    nodes.reduce((acc, n) => acc + n.totalStorageGb, 0).toFixed(2)
  )

  const data = (forecastQuery.data ?? {}) as {
    status?: string
    insufficientData?: boolean
    dailyGrowthBytes?: number
    daysUntil90Pct?: number | null
    daysUntilFull?: number | null
    forecasts?: Record<string, ForecastPoint[]>
    series?: ForecastPoint[]
  }

  const insufficient =
    Boolean(data.insufficientData) || data.status === 'INSUFFICIENT_DATA'

  const rawPoints = data.forecasts?.[horizon] ?? data.series ?? []
  const chartPoints = rawPoints.map((p, idx) => ({
    day: p.day || p.date || `+${idx + 1}d`,
    projectedGb:
      p.projectedGb != null
        ? Number(p.projectedGb)
        : Number(((p.projectedBytes ?? 0) / 1024 ** 3).toFixed(2)),
  }))

  const dailyGrowthGb = ((data.dailyGrowthBytes ?? 0) / 1024 ** 3).toFixed(2)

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
              Predictive Storage Analytics
            </h1>
            <Badge variant={insufficient ? 'warning' : 'info'}>
              {insufficient ? 'Insufficient History' : 'Linear Regression Forecast'}
            </Badge>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Capacity growth projections computed from recorded cluster telemetry history.
          </p>
        </div>

        <div className="inline-flex synapse-surface p-1 gap-1">
          {(['7d', '30d', '90d'] as const).map((h) => (
            <button
              key={h}
              onClick={() => setHorizon(h)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                horizon === h
                  ? 'bg-gradient-to-r from-sky-400 to-[#0284C7] text-white shadow-sm'
                  : 'text-[#64748B]'
              }`}
            >
              {h === '7d' ? '7 Days' : h === '30d' ? '30 Days' : '90 Days'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-[#64748B]">Daily Net Growth Rate</p>
            <p className="mt-1 text-2xl font-extrabold">
              {insufficient ? 'Insufficient Data' : `${dailyGrowthGb} GB / day`}
            </p>
            <Badge variant="info" className="mt-2">Measured trend</Badge>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-[#64748B] flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 text-amber-500" /> Projected 90% Threshold
            </p>
            <p className="mt-1 text-2xl font-extrabold">
              {insufficient
                ? 'Insufficient Data'
                : data.daysUntil90Pct != null
                  ? `${data.daysUntil90Pct} days`
                  : 'No near-term exhaustion'}
            </p>
            <Badge variant="secondary" className="mt-2">Cluster Cap {totalClusterGb} GB</Badge>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-[#64748B] flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5 text-rose-500" /> Projected 100% Full
            </p>
            <p className="mt-1 text-2xl font-extrabold">
              {insufficient
                ? 'Insufficient Data'
                : data.daysUntilFull != null
                  ? `${data.daysUntilFull} days`
                  : 'Stable'}
            </p>
            <Badge variant="secondary" className="mt-2">Based on telemetry</Badge>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Storage Consumption Forecast ({horizon.toUpperCase()} Horizon)</CardTitle>
          <CardDescription>
            Requires at least 3 daily telemetry snapshots before projecting growth trends
          </CardDescription>
        </CardHeader>
        <CardContent className="h-80">
          {insufficient || chartPoints.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-xs text-[#64748B] space-y-1">
              <p className="font-bold text-sm text-[#0F172A] dark:text-[#F1F5F9]">
                Insufficient Historical Telemetry
              </p>
              <p className="max-w-md">
                At least 3 recorded storage snapshots are needed to compute an accurate capacity forecast. Keep uploading and running node heartbeats to build history.
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartPoints}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} unit=" GB" />
                <Tooltip contentStyle={GLASS_TOOLTIP} />
                {totalClusterGb > 0 && (
                  <ReferenceLine
                    y={totalClusterGb}
                    stroke="#EF4444"
                    strokeDasharray="4 4"
                    label="Cluster Cap"
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="projectedGb"
                  name="Projected Used (GB)"
                  stroke="#0EA5E9"
                  fill="#0EA5E9"
                  fillOpacity={0.22}
                  strokeWidth={2.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </motion.div>
  )
}
