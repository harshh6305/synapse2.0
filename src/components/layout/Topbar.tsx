import * as React from 'react'
import { useLocation, useNavigate, Link } from 'react-router-dom'
import {
  Bell,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
  Upload,
  User,
} from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'

const ROUTE_LABELS: Record<string, string> = {
  '': 'Overview',
  files: 'My Files',
  shared: 'Shared Files',
  recent: 'Recent Files',
  favorites: 'Favorites',
  trash: 'Recycle Bin',
  nodes: 'Storage Nodes',
  topology: 'Network Topology',
  distribution: 'File Distribution',
  replication: 'Data Replication',
  recovery: 'Fault Recovery',
  'load-balancing': 'Load Balancing',
  'ai-assistant': 'AI Assistant',
  search: 'Smart Search',
  optimization: 'Storage Optimization',
  analytics: 'Predictive Analytics',
  security: 'Security Center',
  access: 'Access Management',
  logs: 'Activity Logs',
  backups: 'Backup & Recovery',
  settings: 'Settings',
  help: 'Help & Documentation',
}

export function Topbar() {
  const location = useLocation()
  const navigate = useNavigate()
  const [profileMenuOpen, setProfileMenuOpen] = React.useState(false)
  const profileRef = React.useRef<HTMLDivElement>(null)

  const {
    theme,
    toggleTheme,
    setMobileSidebarOpen,
    setCommandPaletteOpen,
    setNotificationsOpen,
    setUploadModalOpen,
    notifications,
    nodes,
    userName,
    userEmail,
    backendRole,
    signOut,
  } = useSynapseStore()

  React.useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  const segments = location.pathname.split('/').filter(Boolean)
  const unreadCount = notifications.filter((n) => !n.read).length
  const onlineCount = nodes.filter((n) => n.status === 'online').length
  const offlineCount = nodes.filter((n) => n.status === 'offline').length
  const degradedCount = nodes.filter((n) => n.status === 'degraded').length

  const healthLabel =
    nodes.length === 0
      ? 'No Nodes'
      : offlineCount === nodes.length
        ? 'Nodes Offline'
        : offlineCount > 0 || degradedCount > 0
          ? `${onlineCount}/${nodes.length} Online`
          : 'Healthy Cluster'

  const healthVariant =
    nodes.length === 0 || offlineCount === nodes.length
      ? 'destructive'
      : offlineCount > 0 || degradedCount > 0
        ? 'warning'
        : 'success'

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-white/75 dark:border-sky-200/10 bg-white/55 dark:bg-slate-900/60 backdrop-blur-2xl px-4 lg:px-6 shadow-[0_4px_24px_-8px_rgba(15,23,42,0.06)]">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={() => setMobileSidebarOpen(true)}
          className="lg:hidden synapse-neu p-2 text-[#475569] dark:text-[#94A3B8]"
          aria-label="Open sidebar"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav className="hidden sm:flex items-center gap-1.5 text-xs text-[#64748B] dark:text-[#94A3B8] truncate">
          <Link to="/" className="font-semibold hover:text-[#0EA5E9] transition-colors">
            Synapse
          </Link>
          {segments.length === 0 ? (
            <>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
              <span className="font-bold text-[#0F172A] dark:text-[#F1F5F9]">Overview</span>
            </>
          ) : (
            segments.map((seg, idx) => {
              const path = '/' + segments.slice(0, idx + 1).join('/')
              const label = ROUTE_LABELS[seg] || seg
              const isLast = idx === segments.length - 1
              return (
                <React.Fragment key={path}>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                  {isLast ? (
                    <span className="font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                      {label}
                    </span>
                  ) : (
                    <Link to={path} className="hover:text-[#0EA5E9] transition-colors truncate">
                      {label}
                    </Link>
                  )}
                </React.Fragment>
              )
            })
          )}
        </nav>
      </div>

      <button
        type="button"
        onClick={() => setCommandPaletteOpen(true)}
        className="flex flex-1 max-w-md items-center justify-between gap-2 rounded-2xl border border-white/80 dark:border-slate-700/40 bg-[#EDF4FC]/85 dark:bg-slate-950/65 px-3.5 py-2 text-xs text-[#64748B] dark:text-[#94A3B8] shadow-neu-inset dark:shadow-neu-inset-dark hover:border-sky-300/80 dark:hover:border-sky-400/30 transition-all"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="h-3.5 w-3.5 text-[#0EA5E9] shrink-0" />
          <span className="truncate">Search files, nodes, or commands...</span>
        </span>
        <kbd className="hidden md:inline-flex items-center gap-0.5 rounded-lg border border-white/80 dark:border-slate-700/60 bg-white/80 dark:bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#475569] dark:text-[#94A3B8] shadow-xs shrink-0">
          Ctrl K
        </kbd>
      </button>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          onClick={() => navigate('/nodes')}
          className="hidden md:inline-flex items-center"
          title="View real-time cluster health"
        >
          <Badge variant={healthVariant} className="cursor-pointer">
            <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
            {healthLabel}
          </Badge>
        </button>

        {backendRole !== 'VIEWER' && (
          <Button
            size="sm"
            onClick={() => setUploadModalOpen(true)}
            className="hidden sm:inline-flex h-8 px-3.5 text-xs"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload
          </Button>
        )}

        <Button
          variant="secondary"
          size="icon"
          onClick={() => setNotificationsOpen(true)}
          className="relative h-8 w-8"
          aria-label="Open notifications"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute right-1.5 top-1.5 flex h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />
          )}
        </Button>

        <Button
          variant="secondary"
          size="icon"
          onClick={toggleTheme}
          className="h-8 w-8"
          aria-label="Toggle theme"
          title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
        >
          {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-400" />}
        </Button>

        <div className="relative" ref={profileRef}>
          <button
            onClick={() => setProfileMenuOpen((v) => !v)}
            className="synapse-neu flex items-center gap-2 p-1 pr-2.5 hover:border-sky-300/70"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-[#0284C7] text-xs font-bold text-white shadow-sm">
              {(userName || 'SY').slice(0, 2).toUpperCase()}
            </div>
            <div className="hidden md:flex flex-col items-start leading-none">
              <span className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                {userName || 'User'}
              </span>
              <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#0284C7] dark:text-sky-400">
                {backendRole}
              </span>
            </div>
          </button>

          {profileMenuOpen && (
            <div className="absolute right-0 mt-2.5 w-60 synapse-glass-panel py-2 z-50">
              <div className="px-3.5 py-2 border-b border-slate-200/60 dark:border-slate-700/50">
                <p className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">{userName}</p>
                <p className="text-[11px] text-[#64748B] truncate">{userEmail}</p>
              </div>
              <div className="p-1.5 space-y-0.5">
                <button
                  onClick={() => {
                    navigate('/settings')
                    setProfileMenuOpen(false)
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-sky-500/10"
                >
                  <User className="h-3.5 w-3.5 text-[#64748B]" />
                  Profile & Preferences
                </button>
                <button
                  onClick={() => {
                    navigate('/security')
                    setProfileMenuOpen(false)
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[#0F172A] dark:text-[#F1F5F9] hover:bg-sky-500/10"
                >
                  <Settings className="h-3.5 w-3.5 text-[#64748B]" />
                  Security Center
                </button>
                <div className="my-1 border-t border-slate-200/60 dark:border-slate-700/50" />
                <button
                  onClick={async () => {
                    await signOut()
                    navigate('/auth/signin')
                    setProfileMenuOpen(false)
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-500/10"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
