import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Cpu,
  HardDrive,
  PowerOff,
  RefreshCw,
  Scale,
  Server,
  Trash2,
  Waves,
} from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { recoveryApi } from '@/services/api/endpoints'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Progress } from '@/components/ui/Feedback'
import { ConfirmDialog } from '@/components/ui/Modal'
import type { StorageNode } from '@/types/synapse'

export default function NodesPage() {
  const navigate = useNavigate()
  const { nodes, backendRole, drainNode, removeNode, rebalanceNodes, hydrateWorkspace, addToast } =
    useSynapseStore()
  const isAdmin = backendRole === 'ADMIN'

  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [refreshing, setRefreshing] = React.useState(false)
  const [confirmAction, setConfirmAction] = React.useState<{
    title: string
    description: string
    confirmLabel: string
    onConfirm: () => Promise<void> | void
  } | null>(null)

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await hydrateWorkspace()
      addToast({ title: 'Node telemetry refreshed', type: 'info' })
    } finally {
      setRefreshing(false)
    }
  }

  const handleSimulateToggle = async (node: StorageNode) => {
    setBusyId(node.id)
    try {
      const mode = node.status === 'offline' ? 'restore' : 'disconnect'
      await recoveryApi.simulate(node.id, mode)
      await hydrateWorkspace()
      addToast({
        title: mode === 'restore' ? `Restored ${node.name}` : `Marked ${node.name} offline`,
        type: mode === 'restore' ? 'success' : 'warning',
      })
    } catch (err) {
      addToast({
        title: 'Node action failed',
        description: err instanceof Error ? err.message : 'Unable to update node state',
        type: 'error',
      })
    } finally {
      setBusyId(null)
    }
  }

  const statusBadge = (status: StorageNode['status']) => {
    if (status === 'online') return <Badge variant="success">Online</Badge>
    if (status === 'degraded') return <Badge variant="warning">Degraded</Badge>
    if (status === 'draining') return <Badge variant="info">Draining</Badge>
    return <Badge variant="destructive">Offline</Badge>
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
              Distributed Storage Nodes
            </h1>
            <Badge variant={nodes.length > 0 ? 'info' : 'secondary'}>
              {nodes.filter((n) => n.status === 'online').length} / {nodes.length} Online
            </Badge>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Live storage node capacity, chunk distribution, and heartbeat telemetry reported to the coordinator.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" onClick={() => void handleRefresh()} disabled={refreshing}>
            <RefreshCw className={`h-4 w-4 text-[#0EA5E9] ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Telemetry
          </Button>
          {isAdmin && (
            <Button variant="outline" onClick={() => void rebalanceNodes()}>
              <Scale className="h-4 w-4 text-[#0EA5E9]" />
              Rebalance Storage
            </Button>
          )}
        </div>
      </div>

      {nodes.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center space-y-2">
            <Server className="h-10 w-10 text-slate-400 mx-auto" />
            <p className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">
              No storage nodes registered yet
            </p>
            <p className="text-xs text-[#64748B] max-w-md mx-auto">
              Start the storage node services (`SYN-NODE-01` through `SYN-NODE-04`) to register nodes and emit live heartbeats.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {nodes.map((node, idx) => {
            const storagePct =
              node.totalStorageGb > 0
                ? Math.min(100, Math.round((node.usedStorageGb / node.totalStorageGb) * 100))
                : 0
            const freeGb = Math.max(0, Number((node.totalStorageGb - node.usedStorageGb).toFixed(2)))
            const isBusy = busyId === node.id
            return (
              <motion.div
                key={node.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: idx * 0.04 }}
                whileHover={{ y: -2 }}
              >
                <Card className="overflow-hidden hover:border-sky-300/80 dark:hover:border-sky-400/25">
                  <CardHeader className="flex-row items-start justify-between space-y-0 pb-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`synapse-neu flex h-11 w-11 items-center justify-center ${
                          node.status === 'online'
                            ? 'text-emerald-500'
                            : node.status === 'degraded'
                              ? 'text-amber-500'
                              : 'text-rose-500'
                        }`}
                      >
                        <Server className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-base">{node.name}</CardTitle>
                          {statusBadge(node.status)}
                        </div>
                        <p className="text-xs text-[#64748B] font-mono mt-0.5">
                          {node.ip} · {node.region}
                        </p>
                      </div>
                    </div>

                    <Button variant="secondary" size="sm" onClick={() => navigate(`/nodes/${node.id}`)}>
                      View Details
                    </Button>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-3 gap-3 text-xs">
                      <div className="synapse-surface p-3">
                        <span className="flex items-center gap-1 text-[#64748B] font-medium">
                          <Cpu className="h-3.5 w-3.5 text-[#0EA5E9]" /> CPU
                        </span>
                        <p className="mt-1 text-base font-extrabold">{node.cpuPercent.toFixed(1)}%</p>
                        <Progress value={node.cpuPercent} className="mt-2 h-2" />
                      </div>
                      <div className="synapse-surface p-3">
                        <span className="flex items-center gap-1 text-[#64748B] font-medium">
                          <Activity className="h-3.5 w-3.5 text-indigo-500" /> RAM
                        </span>
                        <p className="mt-1 text-base font-extrabold">{node.ramPercent.toFixed(1)}%</p>
                        <Progress value={node.ramPercent} className="mt-2 h-2" />
                      </div>
                      <div className="synapse-surface p-3">
                        <span className="flex items-center gap-1 text-[#64748B] font-medium">
                          <HardDrive className="h-3.5 w-3.5 text-teal-500" /> Latency
                        </span>
                        <p className="mt-1 text-base font-extrabold">{node.latencyMs} ms</p>
                        <p className="mt-1 text-[10px] text-[#64748B]">
                          {node.storedChunks.toLocaleString()} chunks
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                          Storage: {node.usedStorageGb} GB / {node.totalStorageGb} GB ({storagePct}%)
                        </span>
                        <span className="text-[#64748B] font-medium">{freeGb} GB available</span>
                      </div>
                      <Progress
                        value={storagePct}
                        indicatorClassName={
                          storagePct > 80
                            ? 'bg-gradient-to-r from-amber-400 to-amber-500'
                            : 'bg-gradient-to-r from-sky-400 to-[#0284C7]'
                        }
                      />
                    </div>

                    <div className="synapse-surface grid grid-cols-2 sm:grid-cols-4 gap-2 px-3 py-2 text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                      <span className="inline-flex items-center gap-1">
                        <ArrowUp className="h-3 w-3 text-[#0EA5E9]" /> Up: {node.uploadSpeedMbps} MB/s
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ArrowDown className="h-3 w-3 text-emerald-500" /> Down: {node.downloadSpeedMbps} MB/s
                      </span>
                      <span className="truncate">HB: {node.lastHeartbeat}</span>
                      <span>Up: {node.uptime}</span>
                    </div>

                    {isAdmin && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-700/50">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() =>
                            setConfirmAction({
                              title: `Drain ${node.name}?`,
                              description:
                                'Draining marks the node as draining and evacuates chunks to healthy peer nodes.',
                              confirmLabel: 'Drain Node',
                              onConfirm: () => drainNode(node.id),
                            })
                          }
                        >
                          <Waves className="h-3 w-3" />
                          Drain
                        </Button>
                        <Button
                          size="sm"
                          variant={node.status === 'offline' ? 'success' : 'outline'}
                          disabled={isBusy}
                          onClick={() => {
                            if (node.status === 'offline') {
                              void handleSimulateToggle(node)
                            } else {
                              setConfirmAction({
                                title: `Take ${node.name} Offline?`,
                                description:
                                  'Simulates node failure in the coordinator to test automated replication healing.',
                                confirmLabel: 'Mark Offline',
                                onConfirm: () => handleSimulateToggle(node),
                              })
                            }
                          }}
                        >
                          <PowerOff className="h-3 w-3" />
                          {node.status === 'offline' ? 'Restore Online' : 'Simulate Offline'}
                        </Button>
                        {nodes.length > 1 && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={isBusy}
                            className="text-rose-600 hover:bg-rose-500/10 ml-auto"
                            onClick={() =>
                              setConfirmAction({
                                title: `Decommission ${node.name}?`,
                                description:
                                  'Removes this storage node from the active coordinator ring.',
                                confirmLabel: 'Decommission',
                                onConfirm: () => removeNode(node.id),
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </Button>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            )
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => void confirmAction?.onConfirm()}
        title={confirmAction?.title || ''}
        description={confirmAction?.description || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Confirm'}
      />
    </motion.div>
  )
}
