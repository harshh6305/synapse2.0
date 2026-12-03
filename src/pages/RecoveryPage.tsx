import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  Play,
  RotateCcw,
  ServerCrash,
  ShieldAlert,
} from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { recoveryApi } from '@/services/api/endpoints'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Progress } from '@/components/ui/Feedback'

interface RecoveryEventRow {
  id: string
  eventType?: string
  status?: string
  description?: string
  nodeId?: string
  chunksAffected?: number
  chunksRecovered?: number
  createdAt?: string
  completedAt?: string
}

const RECOVERY_PHASES = [
  'Node heartbeat monitoring active',
  'Heartbeat timeout or integrity fault detected',
  'Affected chunk map identified in metadata',
  'Healthy source replicas selected across peer nodes',
  'Replacement destination nodes picked via consistent hash ring',
  'Missing chunks streamed & verified via SHA-256',
  'Replication targets updated in coordinator',
  'Cluster compliance verified healthy',
]

export default function RecoveryPage() {
  const { nodes, backendRole, hydrateWorkspace, addToast } = useSynapseStore()
  const isAdmin = backendRole === 'ADMIN'
  const [targetNodeId, setTargetNodeId] = React.useState(nodes[0]?.id || '')
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (!targetNodeId && nodes.length > 0) {
      setTargetNodeId(nodes[0].id)
    }
  }, [nodes, targetNodeId])

  const statusQuery = useQuery({
    queryKey: ['recovery-status'],
    queryFn: () => recoveryApi.status(),
    refetchInterval: 8000,
  })

  const eventsQuery = useQuery({
    queryKey: ['recovery-events'],
    queryFn: () => recoveryApi.events(),
    refetchInterval: 8000,
  })

  const statusData = (statusQuery.data ?? {}) as {
    failedNodes?: number
    degradedNodes?: number
    affectedChunks?: number
    recoveredChunks?: number
    activeJobs?: number
    dataAvailabilityPct?: number
  }
  const events = ((eventsQuery.data as { events?: RecoveryEventRow[] } | undefined)?.events ?? [])

  const failedNodesCount = Number(
    statusData.failedNodes ?? nodes.filter((n) => n.status === 'offline').length
  )
  const degradedNodesCount = Number(
    statusData.degradedNodes ?? nodes.filter((n) => n.status === 'degraded').length
  )
  const affectedChunks = Number(statusData.affectedChunks ?? 0)
  const recoveredChunks = Number(statusData.recoveredChunks ?? 0)
  const activeJobs = Number(statusData.activeJobs ?? 0)
  const hasIncident = failedNodesCount > 0 || degradedNodesCount > 0 || activeJobs > 0

  const recoveryProgressPct =
    activeJobs > 0 && affectedChunks > 0
      ? Math.min(99, Math.round((recoveredChunks / affectedChunks) * 100))
      : hasIncident
        ? 25
        : 100

  const completedStepCount = !hasIncident
    ? 8
    : activeJobs > 0
      ? Math.max(4, Math.round((recoveryProgressPct / 100) * 8))
      : 3

  const runAction = async (label: string, action: () => Promise<unknown>) => {
    if (!targetNodeId) return
    setBusy(true)
    try {
      await action()
      await Promise.all([statusQuery.refetch(), eventsQuery.refetch(), hydrateWorkspace()])
      addToast({ title: label, type: 'success' })
    } catch (err) {
      addToast({
        title: 'Recovery operation failed',
        description: err instanceof Error ? err.message : 'Request rejected',
        type: 'error',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-6"
    >
      <div className="rounded-2xl border border-sky-400/40 bg-sky-500/10 backdrop-blur-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-glass dark:shadow-glass-dark">
        <div className="flex items-start gap-3">
          <div className="synapse-neu flex h-9 w-9 items-center justify-center text-[#0EA5E9] shrink-0">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
                Self-Healing & Fault Recovery Center
              </h1>
              <Badge variant={hasIncident ? 'warning' : 'success'}>
                {hasIncident ? 'Incident Active' : 'Cluster Healthy'}
              </Badge>
            </div>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
              Coordinator-backed fault testing and autonomous chunk re-replication across healthy storage nodes.
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void Promise.all([statusQuery.refetch(), eventsQuery.refetch()])}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Refresh Status
        </Button>
      </div>

      {isAdmin && nodes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Fault Injection & Recovery Controls</CardTitle>
            <CardDescription>
              Execute real backend fault simulation or trigger coordinator self-healing for a node
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2.5">
            <select
              value={targetNodeId}
              onChange={(e) => setTargetNodeId(e.target.value)}
              className="synapse-select h-9 px-3 text-xs font-bold"
            >
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} ({n.ip}) — {n.status}
                </option>
              ))}
            </select>

            <Button
              variant="destructive"
              size="sm"
              disabled={busy}
              onClick={() =>
                void runAction(`Marked ${targetNodeId} offline`, () =>
                  recoveryApi.simulate(targetNodeId, 'disconnect')
                )
              }
            >
              <ServerCrash className="h-3.5 w-3.5" />
              Disconnect Node
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                void runAction(`Flagged chunk corruption check on ${targetNodeId}`, () =>
                  recoveryApi.simulate(targetNodeId, 'corruption')
                )
              }
            >
              <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
              Trigger Corruption Test
            </Button>
            <Button
              variant="success"
              size="sm"
              disabled={busy}
              onClick={() =>
                void runAction(`Self-healing queued for ${targetNodeId}`, () =>
                  recoveryApi.trigger(targetNodeId)
                )
              }
            >
              <Play className="h-3.5 w-3.5" />
              Trigger Self-Healing
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() =>
                void runAction(`Restored ${targetNodeId} online`, () =>
                  recoveryApi.simulate(targetNodeId, 'restore')
                )
              }
            >
              Restore Node Online
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
        {[
          { label: 'Offline Nodes', value: String(failedNodesCount) },
          { label: 'Degraded Nodes', value: String(degradedNodesCount) },
          { label: 'Affected Chunks', value: String(affectedChunks) },
          { label: 'Recovered Chunks', value: String(recoveredChunks) },
          { label: 'Active Jobs', value: String(activeJobs) },
          {
            label: 'Availability',
            value: `${Number(statusData.dataAvailabilityPct ?? (nodes.length > 0 ? 100 : 0)).toFixed(1)}%`,
          },
        ].map((m) => (
          <Card key={m.label}>
            <CardContent className="p-3.5">
              <p className="text-[11px] font-medium text-[#64748B]">{m.label}</p>
              <p className="mt-1 text-lg font-extrabold">{m.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Autonomous Recovery Pipeline</CardTitle>
                <CardDescription>Live state derived from coordinator health & jobs</CardDescription>
              </div>
              <HeartPulse
                className={`h-5 w-5 ${activeJobs > 0 ? 'text-emerald-500 animate-pulse' : 'text-[#0EA5E9]'}`}
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Progress
              value={recoveryProgressPct}
              indicatorClassName="bg-gradient-to-r from-emerald-400 to-emerald-600"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {RECOVERY_PHASES.map((stepLabel, idx) => {
                const num = idx + 1
                const done = completedStepCount >= num
                return (
                  <div
                    key={stepLabel}
                    className={`flex items-center gap-2.5 rounded-2xl border p-3 text-xs transition-all ${
                      done ? 'synapse-neu border-emerald-400/40' : 'synapse-surface opacity-55'
                    }`}
                  >
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${done ? 'text-emerald-500' : 'text-slate-400'}`}
                    />
                    <span className="font-semibold">
                      {num}. {stepLabel}
                    </span>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Recovery Event Timeline</CardTitle>
            <CardDescription>Persisted recovery logs from coordinator database</CardDescription>
          </CardHeader>
          <CardContent className="max-h-80 overflow-y-auto scrollbar-thin space-y-2.5 text-xs">
            {events.length === 0 ? (
              <div className="py-10 text-center text-[#64748B]">
                No fault or recovery events recorded yet.
              </div>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="synapse-surface flex items-start justify-between gap-2 p-3">
                  <div>
                    <p className="font-semibold">
                      {ev.description || ev.eventType || 'Recovery Event'}
                    </p>
                    <p className="text-[10px] text-[#64748B] mt-0.5">
                      {ev.createdAt ? new Date(ev.createdAt).toLocaleString() : 'Recorded'}
                    </p>
                  </div>
                  <Badge
                    variant={
                      ev.status === 'FAILED'
                        ? 'destructive'
                        : ev.status === 'COMPLETED' || ev.status === 'RESOLVED'
                          ? 'success'
                          : 'warning'
                    }
                  >
                    {ev.status || 'RECORDED'}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </motion.div>
  )
}
