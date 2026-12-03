import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  Activity,
  Lock,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  UserX,
} from 'lucide-react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { useSynapseStore } from '@/store/useSynapseStore'
import { securityApi } from '@/services/api/endpoints'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { formatDateTime } from '@/lib/utils'
import type { SecurityEvent } from '@/types/synapse'

const GLASS_TOOLTIP = {
  backgroundColor: 'rgba(255, 255, 255, 0.9)',
  backdropFilter: 'blur(12px)',
  borderRadius: '12px',
  border: '1px solid rgba(255,255,255,0.9)',
  fontSize: '12px',
}

export default function SecurityPage() {
  const { files, securityEvents, resolveSecurityEvent, hydrateWorkspace, addToast } =
    useSynapseStore()
  const [scanning, setScanning] = React.useState(false)
  const [investigateTarget, setInvestigateTarget] = React.useState<SecurityEvent | null>(null)

  const overviewQuery = useQuery({
    queryKey: ['security-overview'],
    queryFn: () => securityApi.overview(),
    refetchInterval: 15000,
  })

  const overview = (overviewQuery.data ?? {}) as {
    healthScore?: number
    openAlerts?: number
    blockedLogins?: number
    malwareStatus?: string
    encryptedPercentage?: number
    unauthorizedAttempts?: number
  }

  const severityCounts = [
    {
      name: 'Critical',
      value: securityEvents.filter((e) => e.severity === 'Critical').length,
      color: '#EF4444',
    },
    {
      name: 'High',
      value: securityEvents.filter((e) => e.severity === 'High').length,
      color: '#F59E0B',
    },
    {
      name: 'Medium',
      value: securityEvents.filter((e) => e.severity === 'Medium').length,
      color: '#0EA5E9',
    },
    {
      name: 'Low',
      value: securityEvents.filter((e) => e.severity === 'Low').length,
      color: '#10B981',
    },
  ]

  const runMalwareScan = async () => {
    const targetFile = files.find((f) => !f.isFolder && !f.trashed)
    if (!targetFile) {
      addToast({ title: 'No uploaded files available to scan', type: 'info' })
      return
    }
    setScanning(true)
    try {
      await securityApi.scanFile(targetFile.id)
      await Promise.all([overviewQuery.refetch(), hydrateWorkspace()])
      addToast({
        title: `ClamAV & entropy scan complete for ${targetFile.name}`,
        type: 'success',
      })
    } catch (err) {
      addToast({
        title: 'Security scan failed',
        description: err instanceof Error ? err.message : 'Unable to scan file',
        type: 'error',
      })
    } finally {
      setScanning(false)
    }
  }

  const activeThreats = Number(
    overview.openAlerts ??
      securityEvents.filter((e) => e.status === 'Open' || e.status === 'Investigating').length
  )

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
              Security Operations Center
            </h1>
            <Badge variant={activeThreats === 0 ? 'success' : 'warning'}>
              {activeThreats === 0 ? 'No Active Threats' : `${activeThreats} Active`}
            </Badge>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Monitor ClamAV scan results, intrusion alerts, and access security telemetry from PostgreSQL.
          </p>
        </div>

        <Button onClick={() => void runMalwareScan()} disabled={scanning}>
          <ScanSearch className="h-4 w-4" />
          {scanning ? 'Scanning...' : 'Scan Latest File'}
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          {
            label: 'Security Health',
            value: overview.healthScore != null ? `${overview.healthScore} / 100` : '100 / 100',
            icon: ShieldCheck,
            color: 'text-emerald-500',
          },
          {
            label: 'Active Threats',
            value: String(activeThreats),
            icon: ShieldAlert,
            color: activeThreats > 0 ? 'text-rose-500' : 'text-emerald-500',
          },
          {
            label: 'Blocked Logins',
            value: String(overview.blockedLogins ?? 0),
            icon: UserX,
            color: 'text-amber-500',
          },
          {
            label: 'Malware Posture',
            value: overview.malwareStatus || 'Clean',
            icon: ScanSearch,
            color: 'text-emerald-500',
          },
          {
            label: 'Encrypted Storage',
            value: `${overview.encryptedPercentage ?? 100}%`,
            icon: Lock,
            color: 'text-[#0EA5E9]',
          },
          {
            label: 'Unauthorized Attempts',
            value: String(overview.unauthorizedAttempts ?? 0),
            icon: Activity,
            color: 'text-amber-500',
          },
        ].map((k) => {
          const Icon = k.icon
          return (
            <Card key={k.label}>
              <CardContent className="p-3.5">
                <p className="text-[11px] font-medium text-[#64748B] flex items-center gap-1">
                  <Icon className={`h-3.5 w-3.5 ${k.color}`} />
                  {k.label}
                </p>
                <p className="mt-1.5 text-lg font-extrabold">{k.value}</p>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Threat Severity Distribution</CardTitle>
            <CardDescription>Breakdown of logged security events</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-56">
              {securityEvents.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                  No security events logged.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={severityCounts}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={3}
                      stroke="rgba(255,255,255,0.6)"
                      strokeWidth={1.5}
                    >
                      {severityCounts.map((s) => (
                        <Cell key={s.name} fill={s.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={GLASS_TOOLTIP} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs mt-2">
              {severityCounts.map((s) => (
                <div key={s.name} className="flex items-center justify-between synapse-surface px-3 py-1.5">
                  <span className="flex items-center gap-1.5 font-medium">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.name}
                  </span>
                  <span className="font-bold">{s.value}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>Security Event Feed</CardTitle>
            <CardDescription>Persisted security incidents and malware detections</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {securityEvents.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#64748B]">
                No security events recorded yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200/70 dark:border-slate-700/60 text-[#64748B]">
                    <th className="pb-2.5 font-semibold">Event ID</th>
                    <th className="pb-2.5 font-semibold">Event Type</th>
                    <th className="pb-2.5 font-semibold">User</th>
                    <th className="pb-2.5 font-semibold">Resource</th>
                    <th className="pb-2.5 font-semibold">Severity</th>
                    <th className="pb-2.5 font-semibold">Status</th>
                    <th className="pb-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/70">
                  {securityEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-sky-500/5">
                      <td className="py-3 font-mono font-bold text-[#0EA5E9]">
                        {ev.id.slice(0, 8)}
                      </td>
                      <td className="py-3 font-semibold">{ev.eventType}</td>
                      <td className="py-3 text-[#64748B]">{ev.affectedUser}</td>
                      <td className="py-3 truncate max-w-[140px]">{ev.affectedFile}</td>
                      <td className="py-3">
                        <Badge
                          variant={
                            ev.severity === 'Critical'
                              ? 'destructive'
                              : ev.severity === 'High'
                                ? 'warning'
                                : ev.severity === 'Medium'
                                  ? 'default'
                                  : 'success'
                          }
                        >
                          {ev.severity}
                        </Badge>
                      </td>
                      <td className="py-3">
                        <Badge
                          variant={
                            ev.status === 'Resolved' || ev.status === 'Mitigated'
                              ? 'success'
                              : 'warning'
                          }
                        >
                          {ev.status}
                        </Badge>
                      </td>
                      <td className="py-3 text-right">
                        <Button size="sm" variant="secondary" onClick={() => setInvestigateTarget(ev)}>
                          Investigate
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      <Modal
        open={Boolean(investigateTarget)}
        onClose={() => setInvestigateTarget(null)}
        title={investigateTarget ? `${investigateTarget.id.slice(0, 8)} · ${investigateTarget.eventType}` : ''}
        size="md"
      >
        {investigateTarget && (
          <div className="space-y-4 text-xs">
            <div className="synapse-surface p-3.5 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Timestamp</span>
                <span className="font-bold">{formatDateTime(investigateTarget.timestamp)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Source IP</span>
                <span className="font-mono font-bold">{investigateTarget.sourceIp}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Affected User</span>
                <span className="font-bold">{investigateTarget.affectedUser}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Affected Resource</span>
                <span className="font-bold">{investigateTarget.affectedFile}</span>
              </div>
            </div>
            <div>
              <p className="font-bold mb-1">Detection Rationale</p>
              <p className="text-[#64748B] leading-relaxed">{investigateTarget.detectionReason}</p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  void resolveSecurityEvent(investigateTarget.id, 'Mitigated')
                  setInvestigateTarget(null)
                }}
              >
                Mark Mitigated
              </Button>
              <Button
                variant="success"
                onClick={() => {
                  void resolveSecurityEvent(investigateTarget.id, 'Resolved')
                  setInvestigateTarget(null)
                }}
              >
                Resolve Threat
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </motion.div>
  )
}
