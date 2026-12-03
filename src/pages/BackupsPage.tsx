import * as React from 'react'
import { motion } from 'framer-motion'
import { CheckCircle2, DatabaseBackup, History, RotateCcw, ShieldCheck } from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { backupsApi } from '@/services/api/endpoints'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { ConfirmDialog } from '@/components/ui/Modal'
import { formatDateTime } from '@/lib/utils'

export default function BackupsPage() {
  const { backups, backendRole, triggerBackup, hydrateWorkspace, addToast } = useSynapseStore()
  const isAdmin = backendRole === 'ADMIN'
  const [selectedSnapId, setSelectedSnapId] = React.useState(backups[0]?.id || '')
  const [restoreConfirm, setRestoreConfirm] = React.useState(false)
  const [busyId, setBusyId] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!selectedSnapId && backups.length > 0) {
      setSelectedSnapId(backups[0].id)
    }
  }, [backups, selectedSnapId])

  const selectedSnap = backups.find((b) => b.id === selectedSnapId) || backups[0]

  const handleVerify = async (id: string) => {
    setBusyId(id)
    try {
      await backupsApi.verify(id)
      await hydrateWorkspace()
      addToast({ title: `Snapshot ${id.slice(0, 8)} verified`, type: 'success' })
    } catch (err) {
      addToast({
        title: 'Verification failed',
        description: err instanceof Error ? err.message : 'Snapshot check failed',
        type: 'error',
      })
    } finally {
      setBusyId(null)
    }
  }

  const handleRestore = async () => {
    if (!selectedSnap) return
    setBusyId(selectedSnap.id)
    try {
      await backupsApi.restore(selectedSnap.id)
      await hydrateWorkspace()
      addToast({
        title: `Restored from snapshot ${selectedSnap.id.slice(0, 8)}`,
        type: 'success',
      })
    } catch (err) {
      addToast({
        title: 'Restore failed',
        description: err instanceof Error ? err.message : 'Unable to restore snapshot',
        type: 'error',
      })
    } finally {
      setBusyId(null)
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
              Backup & Disaster Recovery
            </h1>
            <Badge variant="info">{backups.length} Snapshots</Badge>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Create, verify, and restore real manifest snapshots persisted in the Synapse backup vault.
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => void triggerBackup('INCREMENTAL')}>
              <DatabaseBackup className="h-4 w-4 text-[#0EA5E9]" />
              Incremental Backup
            </Button>
            <Button onClick={() => void triggerBackup('FULL')}>
              <DatabaseBackup className="h-4 w-4" />
              Manual Full Backup
            </Button>
          </div>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#0EA5E9]" />
            Point-in-Time Snapshot Timeline
          </CardTitle>
          <CardDescription>Select a recorded recovery snapshot to verify or restore</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {backups.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#64748B]">
              No backup snapshots created yet. {isAdmin ? 'Click Manual Full Backup above to create one.' : ''}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {backups.slice(0, 4).map((snap) => {
                  const active = snap.id === selectedSnap?.id
                  return (
                    <button
                      key={snap.id}
                      onClick={() => setSelectedSnapId(snap.id)}
                      className={`text-left p-4 transition-all ${
                        active
                          ? 'synapse-card border-sky-400/70 ring-2 ring-sky-400/30 bg-sky-500/10'
                          : 'synapse-neu hover:-translate-y-0.5'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <Badge variant={snap.type === 'Full' ? 'default' : 'secondary'}>
                          {snap.type}
                        </Badge>
                        <CheckCircle2
                          className={`h-4 w-4 ${snap.verified ? 'text-emerald-500' : 'text-amber-500'}`}
                        />
                      </div>
                      <p className="mt-2.5 text-xs font-extrabold font-mono">{snap.id.slice(0, 12)}</p>
                      <p className="mt-0.5 text-[11px] text-[#64748B]">
                        {formatDateTime(snap.timestamp)}
                      </p>
                      <p className="mt-2 text-xs font-bold text-[#0EA5E9]">{snap.sizeGb} GB</p>
                    </button>
                  )
                })}
              </div>

              {selectedSnap && (
                <div className="synapse-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 text-xs">
                  <div>
                    <p className="font-extrabold text-sm">{selectedSnap.name}</p>
                    <p className="text-[#64748B] mt-0.5">
                      {selectedSnap.filesCount.toLocaleString()} objects · Duration: {selectedSnap.durationSec}s
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyId === selectedSnap.id}
                        onClick={() => void handleVerify(selectedSnap.id)}
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                        Verify Integrity
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyId === selectedSnap.id}
                        onClick={() => setRestoreConfirm(true)}
                      >
                        <RotateCcw className="h-3.5 w-3.5 text-[#0EA5E9]" />
                        Restore Snapshot
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Backup History</CardTitle>
          <CardDescription>All persisted backup manifests and verification state</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {backups.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B]">No backup history available.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-700/60 text-[#64748B]">
                  <th className="pb-2.5 font-semibold">Snapshot ID</th>
                  <th className="pb-2.5 font-semibold">Type</th>
                  <th className="pb-2.5 font-semibold">Size</th>
                  <th className="pb-2.5 font-semibold">Duration</th>
                  <th className="pb-2.5 font-semibold">Status</th>
                  <th className="pb-2.5 font-semibold">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/70">
                {backups.map((b) => (
                  <tr key={b.id} className="hover:bg-sky-500/5">
                    <td className="py-3 font-mono font-bold text-[#0EA5E9]">{b.id.slice(0, 12)}</td>
                    <td className="py-3">{b.type}</td>
                    <td className="py-3 font-mono">{b.sizeGb} GB</td>
                    <td className="py-3">{b.durationSec}s</td>
                    <td className="py-3">
                      <Badge variant="success">{b.status}</Badge>
                    </td>
                    <td className="py-3">
                      <Badge variant={b.verified ? 'success' : 'warning'}>
                        {b.verified ? 'SHA-256 Verified' : 'Unverified'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={restoreConfirm}
        onClose={() => setRestoreConfirm(false)}
        onConfirm={() => void handleRestore()}
        title={`Restore Snapshot ${selectedSnap?.id.slice(0, 12)}?`}
        description="Restores metadata and file state from the selected backup manifest."
        confirmLabel="Restore Snapshot"
        variant="default"
      />
    </motion.div>
  )
}
