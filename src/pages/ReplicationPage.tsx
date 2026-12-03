import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { CopyCheck, HardDrive, Layers, RefreshCw } from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { filesApi, replicationApi } from '@/services/api/endpoints'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'

interface ReplicationStatusPayload {
  targetFactor?: number
  healthyReplicas?: number
  degradedReplicas?: number
  underReplicatedChunks?: number
  totalChunks?: number
  pendingJobs?: number
  failedJobs?: number
  replicatedBytes?: number | string
}

interface ApiChunkMapping {
  id: string
  sequenceIndex: number
  chunkId: string
  chunk?: {
    id: string
    originalSizeBytes: number
    sha256: string
    replicas?: Array<{
      id: string
      nodeId: string
      isPrimary: boolean
      verified: boolean
      corrupted: boolean
    }>
  }
}

export default function ReplicationPage() {
  const {
    files,
    nodes,
    backendRole,
    replicationPolicies,
    updateReplicationPolicy,
    hydrateWorkspace,
    addToast,
  } = useSynapseStore()
  const isAdmin = backendRole === 'ADMIN'

  const nonFolders = files.filter((f) => !f.isFolder && !f.trashed)
  const [selectedFileId, setSelectedFileId] = React.useState(nonFolders[0]?.id || '')
  const [repairing, setRepairing] = React.useState(false)

  React.useEffect(() => {
    if (!selectedFileId && nonFolders.length > 0) {
      setSelectedFileId(nonFolders[0].id)
    }
  }, [nonFolders, selectedFileId])

  const statusQuery = useQuery({
    queryKey: ['replication-status'],
    queryFn: () => replicationApi.status(),
    refetchInterval: 15000,
  })

  const jobsQuery = useQuery({
    queryKey: ['replication-jobs'],
    queryFn: () => replicationApi.jobs(),
    refetchInterval: 15000,
  })

  const fileChunksQuery = useQuery({
    queryKey: ['replication-matrix-chunks', selectedFileId],
    queryFn: () => filesApi.chunks(selectedFileId),
    enabled: Boolean(selectedFileId),
  })

  // Pure math state for interactive Reed-Solomon efficiency calculator
  const [erasureDataShards, setErasureDataShards] = React.useState(6)
  const [erasureParityShards, setErasureParityShards] = React.useState(3)
  const [sampleDatasetGb, setSampleDatasetGb] = React.useState(1000)

  const rfOverheadPct = 200
  const ecOverheadPct = Math.round((erasureParityShards / erasureDataShards) * 100)
  const rfTotalGb = sampleDatasetGb * 3
  const ecTotalGb = Math.round(sampleDatasetGb * (1 + erasureParityShards / erasureDataShards))

  const statusData = (statusQuery.data ?? {}) as ReplicationStatusPayload
  const jobs = ((jobsQuery.data as { jobs?: Array<Record<string, unknown>> } | undefined)?.jobs ?? [])
  const fileChunks: ApiChunkMapping[] = Array.isArray(fileChunksQuery.data)
    ? (fileChunksQuery.data as ApiChunkMapping[])
    : ((fileChunksQuery.data as { chunks?: ApiChunkMapping[] } | undefined)?.chunks ?? [])
  const selectedFile = nonFolders.find((f) => f.id === selectedFileId)

  const totalChunks = Number(statusData.totalChunks ?? 0)
  const underReplicated = Number(statusData.underReplicatedChunks ?? 0)
  const healthyChunks = Math.max(0, totalChunks - underReplicated)
  const pendingJobs = Number(
    statusData.pendingJobs ?? jobs.filter((j) => j.status === 'PENDING' || j.status === 'IN_PROGRESS').length
  )
  const failedJobs = Number(
    statusData.failedJobs ?? jobs.filter((j) => j.status === 'FAILED').length
  )
  const avgFactor =
    replicationPolicies.length > 0
      ? (
          replicationPolicies.reduce((acc, p) => acc + p.replicationFactor, 0) /
          replicationPolicies.length
        ).toFixed(1)
      : String(statusData.targetFactor ?? 0)
  const replicatedGb = (
    Number(statusData.replicatedBytes ?? 0) /
    1024 ** 3
  ).toFixed(2)

  const handleSync = async () => {
    const targetNode =
      nodes.find((n) => n.status !== 'online') || nodes[0]
    if (!targetNode) {
      addToast({ title: 'No storage nodes available', type: 'warning' })
      return
    }
    setRepairing(true)
    try {
      await replicationApi.repair(targetNode.id)
      await Promise.all([statusQuery.refetch(), jobsQuery.refetch(), hydrateWorkspace()])
      addToast({
        title: 'Replication repair queued',
        description: `Coordinator initiated chunk verification on ${targetNode.name}.`,
        type: 'success',
      })
    } catch (err) {
      addToast({
        title: 'Repair request failed',
        description: err instanceof Error ? err.message : 'Unable to trigger repair',
        type: 'error',
      })
    } finally {
      setRepairing(false)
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
              Data Replication Dashboard
            </h1>
            <Badge variant={underReplicated === 0 ? 'success' : 'warning'}>
              {underReplicated === 0 ? 'RF Compliant' : `${underReplicated} Under-Replicated`}
            </Badge>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Live replication factors, real chunk-to-node matrices, policy tiers, and erasure coding trade-offs.
          </p>
        </div>

        {isAdmin && (
          <Button onClick={() => void handleSync()} disabled={repairing}>
            <RefreshCw className={`h-4 w-4 ${repairing ? 'animate-spin' : ''}`} />
            {repairing ? 'Queuing Repair...' : 'Sync Under-Replicated'}
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
        {[
          { label: 'Policy Replication Factor', value: `${avgFactor}x`, badge: 'Configured' },
          {
            label: 'Healthy Chunks',
            value: healthyChunks.toLocaleString(),
            badge: totalChunks > 0 ? `${Math.round((healthyChunks / totalChunks) * 100)}%` : '0%',
          },
          {
            label: 'Under-Replicated Chunks',
            value: String(underReplicated),
            badge: underReplicated > 0 ? 'Actionable' : 'Clean',
          },
          { label: 'Pending Jobs', value: String(pendingJobs), badge: pendingJobs > 0 ? 'Active' : 'Idle' },
          { label: 'Failed Jobs', value: String(failedJobs), badge: failedJobs === 0 ? 'Clean' : 'Inspect' },
          { label: 'Replicated Footprint', value: `${replicatedGb} GB`, badge: 'Total' },
        ].map((m) => (
          <Card key={m.label}>
            <CardContent className="p-4">
              <p className="text-[11px] font-medium text-[#64748B]">{m.label}</p>
              <p className="mt-1 text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
                {m.value}
              </p>
              <Badge variant="secondary" className="mt-2">
                {m.badge}
              </Badge>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle>Chunk-to-Node Distribution Matrix</CardTitle>
            <CardDescription>Real Primary and Replica placement for persisted file chunks</CardDescription>
          </div>
          {nonFolders.length > 0 && (
            <select
              value={selectedFileId}
              onChange={(e) => setSelectedFileId(e.target.value)}
              className="synapse-select h-9 px-3 text-xs font-semibold max-w-xs"
            >
              {nonFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {fileChunks.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#64748B]">
              {nonFolders.length === 0
                ? 'Upload files to inspect live chunk replication placement across nodes.'
                : 'No chunk replicas recorded for the selected file yet.'}
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-700/60 text-[#64748B]">
                  <th className="pb-2.5 font-semibold">Chunk</th>
                  <th className="pb-2.5 font-semibold">Object</th>
                  {nodes.map((n) => (
                    <th key={n.id} className="pb-2.5 text-center font-semibold">
                      {n.name}
                    </th>
                  ))}
                  <th className="pb-2.5 text-right font-semibold">Replicas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/70">
                {fileChunks.map((chk, idx) => {
                  const targetRf = selectedFile?.replicationFactor || 2
                  const replicas = chk.chunk?.replicas ?? []
                  return (
                    <tr key={chk.id} className="hover:bg-sky-500/5">
                      <td className="py-2.5 font-mono font-bold text-[#0EA5E9]">
                        CHK-{String((chk.sequenceIndex ?? idx) + 1).padStart(3, '0')}
                      </td>
                      <td className="py-2.5 truncate max-w-[180px] font-medium">
                        {selectedFile?.name || 'File'}
                      </td>
                      {nodes.map((n) => {
                        const match = replicas.find((r) => r.nodeId === n.id || r.nodeId === n.name)
                        const isPrimary = Boolean(match?.isPrimary)
                        const isReplica = Boolean(match && !match.isPrimary)
                        return (
                          <td key={n.id} className="py-2.5 text-center">
                            {isPrimary ? (
                              <span className="inline-flex h-6 w-16 items-center justify-center rounded-lg bg-gradient-to-r from-sky-400 to-[#0284C7] text-[10px] font-bold text-white shadow-sm">
                                PRIMARY
                              </span>
                            ) : isReplica ? (
                              <span className="inline-flex h-6 w-16 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                REPLICA
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>
                        )
                      })}
                      <td className="py-2.5 text-right">
                        <Badge variant={replicas.length >= targetRf ? 'success' : 'warning'}>
                          RF {replicas.length}/{targetRf}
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Replication Policy Configuration</CardTitle>
            <CardDescription>Configure target replication factors and auto-healing per tier</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {replicationPolicies.length === 0 ? (
              <p className="text-xs text-[#64748B] py-6 text-center">
                No replication policies configured yet.
              </p>
            ) : (
              replicationPolicies.map((pol) => (
                <div
                  key={pol.id}
                  className="synapse-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">{pol.tierName}</span>
                      <Badge
                        variant={
                          pol.priority === 'Critical'
                            ? 'destructive'
                            : pol.priority === 'High'
                              ? 'default'
                              : 'secondary'
                        }
                      >
                        {pol.priority}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[#64748B]">{pol.description}</p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <select
                      value={pol.replicationFactor}
                      disabled={!isAdmin}
                      onChange={(e) =>
                        void updateReplicationPolicy(pol.id, Number(e.target.value), pol.autoHeal)
                      }
                      className="synapse-select h-8 px-2.5 text-xs font-semibold disabled:opacity-60"
                    >
                      {[1, 2, 3, 4].map((rf) => (
                        <option key={rf} value={rf}>
                          RF = {rf}x
                        </option>
                      ))}
                    </select>
                    <button
                      disabled={!isAdmin}
                      onClick={() =>
                        void updateReplicationPolicy(pol.id, pol.replicationFactor, !pol.autoHeal)
                      }
                      className={`synapse-neu px-3 py-1.5 font-bold disabled:opacity-60 ${
                        pol.autoHeal ? 'text-emerald-600 dark:text-emerald-300' : 'text-[#64748B]'
                      }`}
                    >
                      {pol.autoHeal ? 'Auto-Heal ON' : 'Auto-Heal OFF'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Replication vs Erasure Coding Formula Calculator</CardTitle>
            <CardDescription>Theoretical Reed-Solomon capacity efficiency comparison</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="text-[#64748B] font-semibold">Dataset (GB)</label>
                <input
                  type="number"
                  value={sampleDatasetGb}
                  onChange={(e) => setSampleDatasetGb(Math.max(100, Number(e.target.value)))}
                  className="synapse-select mt-1 h-8 w-full px-2.5"
                />
              </div>
              <div>
                <label className="text-[#64748B] font-semibold">Data Shards (k)</label>
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={erasureDataShards}
                  onChange={(e) => setErasureDataShards(Math.max(2, Number(e.target.value)))}
                  className="synapse-select mt-1 h-8 w-full px-2.5"
                />
              </div>
              <div>
                <label className="text-[#64748B] font-semibold">Parity (m)</label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={erasureParityShards}
                  onChange={(e) => setErasureParityShards(Math.max(1, Number(e.target.value)))}
                  className="synapse-select mt-1 h-8 w-full px-2.5"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="synapse-surface p-3.5 space-y-1">
                <span className="flex items-center gap-1.5 font-bold text-[#64748B]">
                  <CopyCheck className="h-3.5 w-3.5 text-[#0EA5E9]" /> 3x Replication
                </span>
                <p className="text-lg font-extrabold">{rfTotalGb.toLocaleString()} GB</p>
                <p className="text-[11px] text-[#64748B]">+{rfOverheadPct}% overhead · 2 losses</p>
              </div>
              <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3.5 space-y-1">
                <span className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
                  <Layers className="h-3.5 w-3.5" /> RS ({erasureDataShards}+{erasureParityShards})
                </span>
                <p className="text-lg font-extrabold">{ecTotalGb.toLocaleString()} GB</p>
                <p className="text-[11px] text-[#64748B]">
                  +{ecOverheadPct}% overhead · {erasureParityShards} losses
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-sky-400/30 bg-sky-500/12 px-3.5 py-2.5 font-bold text-[#0284C7] dark:text-sky-300">
              <span className="flex items-center gap-1.5">
                <HardDrive className="h-4 w-4" /> Theoretical Savings
              </span>
              <span>{(rfTotalGb - ecTotalGb).toLocaleString()} GB</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </motion.div>
  )
}
