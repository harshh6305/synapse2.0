import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { Save } from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { apiClient } from '@/services/api/client'
import { usersApi } from '@/services/api/endpoints'
import { ENV_CONFIG } from '@/config/env'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'

type SettingsSection =
  | 'profile'
  | 'appearance'
  | 'ai'
  | 'api'
  | 'users'

const SECTIONS: { id: SettingsSection; label: string; adminOnly?: boolean }[] = [
  { id: 'profile', label: 'Personal Profile' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'ai', label: 'AI Preferences & Consent' },
  { id: 'users', label: 'User Management', adminOnly: true },
  { id: 'api', label: 'API Integration' },
]

interface AdminUserRow {
  id: string
  name: string
  email: string
  role: 'ADMIN' | 'USER' | 'VIEWER'
  isActive: boolean
}

export default function SettingsPage() {
  const {
    userName,
    userEmail,
    backendRole,
    aiConsentGranted,
    theme,
    setTheme,
    hydrateWorkspace,
    addToast,
  } = useSynapseStore()

  const isAdmin = backendRole === 'ADMIN'
  const [active, setActive] = React.useState<SettingsSection>('profile')
  const [nameInput, setNameInput] = React.useState(userName)
  const [apiUrl, setApiUrl] = React.useState(apiClient.getBaseUrl())
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    setNameInput(userName)
  }, [userName])

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => usersApi.list(),
    enabled: isAdmin && active === 'users',
  })

  const userRows = ((usersQuery.data as { users?: AdminUserRow[] } | undefined)?.users ?? [])
  const visibleSections = SECTIONS.filter((s) => !s.adminOnly || isAdmin)

  const handleSave = async () => {
    setSaving(true)
    try {
      if (active === 'profile' && nameInput.trim()) {
        await usersApi.updateProfile({ name: nameInput.trim() })
        await hydrateWorkspace()
      } else if (active === 'api') {
        apiClient.setBaseUrl(apiUrl)
      }
      addToast({ title: 'Settings saved', type: 'success' })
    } catch (err) {
      addToast({
        title: 'Failed to save settings',
        description: err instanceof Error ? err.message : 'Request failed',
        type: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleToggleAiConsent = async () => {
    setSaving(true)
    try {
      await usersApi.updateProfile({ aiConsentGranted: !aiConsentGranted })
      await hydrateWorkspace()
      addToast({
        title: !aiConsentGranted ? 'AI processing consent enabled' : 'AI processing consent revoked',
        type: 'info',
      })
    } catch (err) {
      addToast({
        title: 'Failed to update AI consent',
        description: err instanceof Error ? err.message : 'Request failed',
        type: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleAdminRoleChange = async (id: string, role: 'ADMIN' | 'USER' | 'VIEWER') => {
    try {
      await usersApi.adminUpdate(id, { role })
      await usersQuery.refetch()
      addToast({ title: `Updated user role to ${role}`, type: 'success' })
    } catch (err) {
      addToast({
        title: 'Role update failed',
        description: err instanceof Error ? err.message : 'Request failed',
        type: 'error',
      })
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
          <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
            Settings & Administration
          </h1>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Manage your account profile, AI processing consent, user roles, and backend endpoints.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Badge variant="info">Role: {backendRole}</Badge>
          <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-3 p-2.5 h-fit">
          <div className="space-y-1">
            {visibleSections.map((sec) => (
              <button
                key={sec.id}
                onClick={() => setActive(sec.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
                  active === sec.id
                    ? 'synapse-neu text-[#0284C7] dark:text-sky-300'
                    : 'text-[#475569] dark:text-[#94A3B8] hover:bg-white/60 dark:hover:bg-slate-800/50'
                }`}
              >
                <span>{sec.label}</span>
                {sec.adminOnly && <Badge variant="secondary">Admin</Badge>}
              </button>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-9">
          <CardHeader>
            <CardTitle>{SECTIONS.find((s) => s.id === active)?.label}</CardTitle>
            <CardDescription>
              Authenticated account: {userEmail || 'Unknown'} ({backendRole})
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {active === 'profile' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold">Display Name</label>
                  <Input
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="mt-1.5"
                  />
                </div>
                <div>
                  <label className="font-semibold">Email Address</label>
                  <Input value={userEmail} disabled className="mt-1.5" />
                </div>
              </div>
            )}

            {active === 'appearance' && (
              <div className="flex flex-wrap gap-3">
                <Button variant={theme === 'light' ? 'default' : 'outline'} onClick={() => setTheme('light')}>
                  Ice-White Light Theme
                </Button>
                <Button variant={theme === 'dark' ? 'default' : 'outline'} onClick={() => setTheme('dark')}>
                  Deep Slate Dark Theme
                </Button>
              </div>
            )}

            {active === 'ai' && (
              <div className="space-y-4">
                <div className="synapse-surface flex items-center justify-between p-4">
                  <div>
                    <p className="font-bold text-sm">AI Document Intelligence Consent</p>
                    <p className="text-[#64748B] mt-0.5">
                      Allow `/api/ai` and the FastAPI AI service to analyze, summarize, and embed your uploaded files.
                    </p>
                  </div>
                  <Button
                    variant={aiConsentGranted ? 'success' : 'outline'}
                    size="sm"
                    disabled={saving}
                    onClick={() => void handleToggleAiConsent()}
                  >
                    {aiConsentGranted ? 'Consent Granted' : 'Grant Consent'}
                  </Button>
                </div>
                <p className="text-[#64748B]">
                  API keys remain strictly server-side in `.env`; the browser authenticates using JWT access tokens only.
                </p>
              </div>
            )}

            {active === 'users' && isAdmin && (
              <div className="overflow-x-auto">
                {userRows.length === 0 ? (
                  <p className="py-6 text-center text-[#64748B]">No users loaded.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/70 dark:border-slate-700/60 text-[#64748B]">
                        <th className="pb-2 font-semibold">Name</th>
                        <th className="pb-2 font-semibold">Email</th>
                        <th className="pb-2 font-semibold">Role</th>
                        <th className="pb-2 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/70">
                      {userRows.map((u) => (
                        <tr key={u.id}>
                          <td className="py-2.5 font-semibold">{u.name}</td>
                          <td className="py-2.5 text-[#64748B]">{u.email}</td>
                          <td className="py-2.5">
                            <select
                              value={u.role}
                              onChange={(e) =>
                                void handleAdminRoleChange(
                                  u.id,
                                  e.target.value as 'ADMIN' | 'USER' | 'VIEWER'
                                )
                              }
                              className="synapse-select h-7 px-2 text-xs"
                            >
                              <option value="ADMIN">ADMIN</option>
                              <option value="USER">USER</option>
                              <option value="VIEWER">VIEWER</option>
                            </select>
                          </td>
                          <td className="py-2.5">
                            <Badge variant={u.isActive ? 'success' : 'destructive'}>
                              {u.isActive ? 'Active' : 'Locked'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {active === 'api' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold">REST API Base URL</label>
                  <Input
                    value={apiUrl}
                    onChange={(e) => setApiUrl(e.target.value)}
                    className="mt-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold">WebSocket Telemetry URL</label>
                  <Input value={ENV_CONFIG.wsUrl} disabled className="mt-1.5 font-mono" />
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </motion.div>
  )
}
