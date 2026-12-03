import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { Download, Search } from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { securityApi } from '@/services/api/endpoints'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { downloadCsv, formatDateTime } from '@/lib/utils'

interface ApiAuditRow {
  id: string
  action: string
  resourceType?: string
  resourceId?: string
  ipAddress?: string
  userAgent?: string
  severity?: string
  status?: string
  createdAt: string
  user?: { name?: string; email?: string }
}

export default function LogsPage() {
  const { auditLogs, addToast } = useSynapseStore()
  const [search, setSearch] = React.useState('')
  const [severityFilter, setSeverityFilter] = React.useState<'All' | 'Info' | 'Warning' | 'Critical'>('All')
  const [dateFilter, setDateFilter] = React.useState('')
  const [page, setPage] = React.useState(1)
  const pageSize = 20

  const logsQuery = useQuery({
    queryKey: ['security-audit-logs', page],
    queryFn: () => securityApi.logs(page, pageSize),
  })

  const apiRows = ((logsQuery.data as { logs?: ApiAuditRow[] } | undefined)?.logs ?? []).map((l) => {
    const rawSev = (l.severity || 'INFO').toUpperCase()
    const severity: 'Info' | 'Warning' | 'Critical' =
      rawSev === 'CRITICAL' ? 'Critical' : rawSev === 'WARN' || rawSev === 'WARNING' ? 'Warning' : 'Info'
    return {
      id: l.id,
      user: l.user?.email || l.user?.name || 'System',
      action: l.action,
      resource: l.resourceId || l.resourceType || '-',
      timestamp: l.createdAt,
      ipAddress: l.ipAddress || '-',
      device: l.userAgent || '-',
      severity,
      status: l.status === 'FAILED' ? ('Failed' as const) : ('Success' as const),
    }
  })

  const sourceLogs = apiRows.length > 0 ? apiRows : auditLogs
  const totalCount = Number(
    (logsQuery.data as { total?: number } | undefined)?.total ?? sourceLogs.length
  )
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))

  const filtered = React.useMemo(() => {
    return sourceLogs.filter((l) => {
      const q = search.toLowerCase()
      const matchesQ =
        !q ||
        l.user.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.resource.toLowerCase().includes(q) ||
        l.ipAddress.includes(q)
      const matchesSev = severityFilter === 'All' || l.severity === severityFilter
      const matchesDate = !dateFilter || l.timestamp.startsWith(dateFilter)
      return matchesQ && matchesSev && matchesDate
    })
  }, [sourceLogs, search, severityFilter, dateFilter])

  const handleExportCsv = () => {
    downloadCsv(
      'synapse-audit-trail.csv',
      ['ID', 'User', 'Action', 'Resource', 'Timestamp', 'IP Address', 'Device', 'Severity', 'Status'],
      filtered.map((l) => [
        l.id,
        l.user,
        l.action,
        l.resource,
        l.timestamp,
        l.ipAddress,
        l.device,
        l.severity,
        l.status,
      ])
    )
    addToast({ title: 'Exported audit logs CSV', type: 'success' })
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
              Activity Logs & Audit Trail
            </h1>
            <Badge variant="info">{totalCount} Events</Badge>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Immutable audit trail of file operations, cluster events, authentication challenges, and policies.
          </p>
        </div>

        <Button variant="outline" disabled={filtered.length === 0} onClick={handleExportCsv}>
          <Download className="h-4 w-4 text-[#0EA5E9]" />
          Export CSV
        </Button>
      </div>

      <Card>
        <CardHeader className="flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0">
          <CardTitle>Audit Events ({filtered.length})</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#0EA5E9]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search user, action, IP..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            <select
              value={severityFilter}
              onChange={(e) =>
                setSeverityFilter(e.target.value as 'All' | 'Info' | 'Warning' | 'Critical')
              }
              className="synapse-select h-8 px-2.5 text-xs"
            >
              <option value="All">All Severities</option>
              <option value="Info">Info</option>
              <option value="Warning">Warning</option>
              <option value="Critical">Critical</option>
            </select>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="synapse-select h-8 px-2.5 text-xs"
            />
          </div>
        </CardHeader>

        <CardContent className="overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#64748B]">
              No audit log entries match the current filters.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-700/60 text-[#64748B]">
                  <th className="pb-2.5 font-semibold">User</th>
                  <th className="pb-2.5 font-semibold">Action</th>
                  <th className="pb-2.5 font-semibold">Resource</th>
                  <th className="pb-2.5 font-semibold">Timestamp</th>
                  <th className="pb-2.5 font-semibold">IP Address</th>
                  <th className="pb-2.5 font-semibold">Device</th>
                  <th className="pb-2.5 font-semibold">Severity</th>
                  <th className="pb-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/70">
                {filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-sky-500/5">
                    <td className="py-3 font-semibold">{l.user}</td>
                    <td className="py-3 font-mono text-[11px] font-bold text-[#0EA5E9]">
                      {l.action}
                    </td>
                    <td className="py-3 truncate max-w-[170px]">{l.resource}</td>
                    <td className="py-3 text-[#64748B]">{formatDateTime(l.timestamp)}</td>
                    <td className="py-3 font-mono">{l.ipAddress}</td>
                    <td className="py-3 text-[#64748B] truncate max-w-[140px]">{l.device}</td>
                    <td className="py-3">
                      <Badge
                        variant={
                          l.severity === 'Critical'
                            ? 'destructive'
                            : l.severity === 'Warning'
                              ? 'warning'
                              : 'secondary'
                        }
                      >
                        {l.severity}
                      </Badge>
                    </td>
                    <td className="py-3">
                      <Badge variant={l.status === 'Success' ? 'success' : 'destructive'}>
                        {l.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="mt-4 flex items-center justify-between text-xs text-[#64748B]">
            <span className="font-semibold">
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}
