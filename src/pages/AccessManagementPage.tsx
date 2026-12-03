import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { KeyRound, Laptop, Shield, Smartphone, UserCheck } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { useSynapseStore } from '@/store/useSynapseStore'
import { authApi, securityApi } from '@/services/api/endpoints'

interface SessionRow {
  id: string
  userAgent?: string
  ipAddress?: string
  createdAt?: string
  expiresAt?: string
  current?: boolean
}

export default function AccessManagementPage() {
  const { addToast } = useSynapseStore()
  const [setupOpen, setSetupOpen] = React.useState(false)
  const [qrCodeUrl, setQrCodeUrl] = React.useState('')
  const [secretKey, setSecretKey] = React.useState('')
  const [totpCode, setTotpCode] = React.useState('')
  const [verifying, setVerifying] = React.useState(false)

  const meQuery = useQuery({
    queryKey: ['auth-me-access'],
    queryFn: () => authApi.me(),
  })

  const sessionsQuery = useQuery({
    queryKey: ['security-sessions'],
    queryFn: () => securityApi.sessions(),
  })

  const meUser = (meQuery.data as { user?: { twoFactorEnabled?: boolean } } | undefined)?.user
  const mfaEnabled = Boolean(meUser?.twoFactorEnabled)
  const sessions = ((sessionsQuery.data as { sessions?: SessionRow[] } | undefined)?.sessions ?? [])

  const start2FASetup = async () => {
    try {
      const res = (await authApi.setup2FA()) as { qrCodeUrl?: string; secret?: string }
      setQrCodeUrl(res.qrCodeUrl || '')
      setSecretKey(res.secret || '')
      setTotpCode('')
      setSetupOpen(true)
    } catch (err) {
      addToast({
        title: '2FA setup failed',
        description: err instanceof Error ? err.message : 'Unable to start 2FA setup',
        type: 'error',
      })
    }
  }

  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!totpCode.trim()) return
    setVerifying(true)
    try {
      await authApi.verify2FA(totpCode.trim())
      await meQuery.refetch()
      setSetupOpen(false)
      addToast({ title: 'Two-factor authentication enabled', type: 'success' })
    } catch (err) {
      addToast({
        title: 'Invalid TOTP code',
        description: err instanceof Error ? err.message : 'Verification failed',
        type: 'error',
      })
    } finally {
      setVerifying(false)
    }
  }

  const handleRevoke = async (id: string) => {
    try {
      await securityApi.revokeSession(id)
      await sessionsQuery.refetch()
      addToast({ title: 'Session revoked', type: 'info' })
    } catch (err) {
      addToast({
        title: 'Failed to revoke session',
        description: err instanceof Error ? err.message : 'Request rejected',
        type: 'error',
      })
    }
  }

  const rbacRoles = [
    {
      role: 'ADMIN',
      files: 'Full RWX + Purge',
      nodes: 'Drain / Failover / Rebalance',
      security: 'Full Audit & Policies',
      ai: 'Unrestricted',
    },
    {
      role: 'USER',
      files: 'Own Workspace RW + Share',
      nodes: 'Read-Only Cluster Status',
      security: '2FA & Own Sessions',
      ai: 'Own Authorized Docs',
    },
    {
      role: 'VIEWER',
      files: 'Read & Preview Shared Only',
      nodes: 'Restricted',
      security: 'Own Sessions Only',
      ai: 'Read-Only Summaries',
    },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-6"
    >
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
            Access Management & RBAC
          </h1>
          <Badge variant={mfaEnabled ? 'success' : 'warning'}>
            {mfaEnabled ? '2FA Active' : '2FA Optional'}
          </Badge>
        </div>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Manage TOTP two-factor authentication, active refresh-token sessions, and API-enforced RBAC roles.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[#0EA5E9]" />
              Two-Factor Authentication (2FA)
            </CardTitle>
            <CardDescription>TOTP authenticator protection on your account</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="synapse-surface flex items-center justify-between p-4">
              <div>
                <p className="font-bold text-sm">TOTP Authenticator App</p>
                <p className="text-[#64748B] mt-0.5">
                  {mfaEnabled ? '2FA is active on your account' : 'Enroll an authenticator app'}
                </p>
              </div>
              {mfaEnabled ? (
                <Badge variant="success">Enabled</Badge>
              ) : (
                <Button size="sm" onClick={() => void start2FASetup()}>
                  Setup 2FA
                </Button>
              )}
            </div>

            <div className="space-y-2.5">
              <p className="font-bold text-sm flex items-center gap-1.5">
                <Laptop className="h-4 w-4 text-[#0EA5E9]" /> Active Sessions ({sessions.length})
              </p>
              {sessions.length === 0 ? (
                <p className="text-[#64748B] py-4">No active sessions recorded.</p>
              ) : (
                sessions.map((s) => (
                  <div key={s.id} className="synapse-surface flex items-center justify-between p-3 gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold truncate">
                          {s.userAgent || 'Authenticated Client'}
                        </span>
                        {s.current && <Badge variant="success">Current</Badge>}
                      </div>
                      <p className="text-[11px] text-[#64748B] font-mono mt-0.5">
                        {s.ipAddress || 'Unknown IP'}
                      </p>
                    </div>
                    {!s.current && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleRevoke(s.id)}
                      >
                        Revoke
                      </Button>
                    )}
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#0EA5E9]" />
              Role-Based Access Control (RBAC) Matrix
            </CardTitle>
            <CardDescription>Server-enforced permissions across workspace, cluster, security, and AI APIs</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-700/60 text-[#64748B]">
                  <th className="pb-2.5 font-semibold">Role</th>
                  <th className="pb-2.5 font-semibold">File Operations</th>
                  <th className="pb-2.5 font-semibold">Infrastructure</th>
                  <th className="pb-2.5 font-semibold">Security</th>
                  <th className="pb-2.5 font-semibold">AI Workspace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/70">
                {rbacRoles.map((r) => (
                  <tr key={r.role} className="hover:bg-sky-500/5">
                    <td className="py-3 font-extrabold text-[#0284C7] dark:text-sky-300 flex items-center gap-1.5">
                      <UserCheck className="h-3.5 w-3.5" /> {r.role}
                    </td>
                    <td className="py-3">{r.files}</td>
                    <td className="py-3">{r.nodes}</td>
                    <td className="py-3">{r.security}</td>
                    <td className="py-3">{r.ai}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-5 synapse-surface p-4 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5 font-medium">
                <KeyRound className="h-4 w-4 text-[#0EA5E9]" />
                <span>API-level JWT + RBAC enforcement active across all protected routes.</span>
              </div>
              <Badge variant="success">Enforced</Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      <Modal
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        title="Enable TOTP Two-Factor Authentication"
        description="Scan the QR code in your authenticator app and enter the 6-digit code."
        size="sm"
      >
        <form onSubmit={(e) => void handleVerify2FA(e)} className="space-y-4 text-xs">
          {qrCodeUrl && (
            <div className="flex justify-center">
              <img src={qrCodeUrl} alt="2FA QR Code" className="h-40 w-40 rounded-xl bg-white p-2" />
            </div>
          )}
          {secretKey && (
            <p className="synapse-surface p-2.5 font-mono text-center break-all">{secretKey}</p>
          )}
          <div>
            <label className="font-semibold">6-Digit Verification Code</label>
            <Input
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="000000"
              className="mt-1 font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSetupOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={verifying}>
              {verifying ? 'Verifying...' : 'Verify & Enable'}
            </Button>
          </div>
        </form>
      </Modal>
    </motion.div>
  )
}
