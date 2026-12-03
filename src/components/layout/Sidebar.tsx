import { NavLink } from 'react-router-dom'
import {
  Activity,
  Bot,
  ChevronLeft,
  ChevronRight,
  Clock,
  CopyCheck,
  DatabaseBackup,
  FileSearch,
  FolderOpen,
  HardDrive,
  HeartPulse,
  HelpCircle,
  KeyRound,
  Layers,
  LayoutDashboard,
  LineChart,
  Network,
  Scale,
  Settings,
  Share2,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { cn, formatBytes } from '@/lib/utils'
import { useSynapseStore } from '@/store/useSynapseStore'
import { SynapseLogo } from '@/components/ui/SynapseBrand'
import { Progress } from '@/components/ui/Feedback'

interface NavItem {
  label: string
  to: string
  icon: React.ComponentType<{ className?: string }>
  adminOnly?: boolean
}

interface NavSection {
  title: string
  items: NavItem[]
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'WORKSPACE',
    items: [
      { label: 'Overview', to: '/', icon: LayoutDashboard },
      { label: 'My Files', to: '/files', icon: FolderOpen },
      { label: 'Shared Files', to: '/files/shared', icon: Users },
      { label: 'Recent Files', to: '/files/recent', icon: Clock },
      { label: 'Favorites', to: '/files/favorites', icon: Star },
      { label: 'Recycle Bin', to: '/files/trash', icon: Trash2 },
    ],
  },
  {
    title: 'DISTRIBUTED INFRASTRUCTURE',
    items: [
      { label: 'Storage Nodes', to: '/nodes', icon: HardDrive },
      { label: 'Network Topology', to: '/topology', icon: Network },
      { label: 'File Distribution', to: '/distribution', icon: Layers },
      { label: 'Data Replication', to: '/replication', icon: CopyCheck },
      { label: 'Fault Recovery', to: '/recovery', icon: HeartPulse },
      { label: 'Load Balancing', to: '/load-balancing', icon: Scale },
    ],
  },
  {
    title: 'INTELLIGENCE',
    items: [
      { label: 'AI Assistant', to: '/ai-assistant', icon: Bot },
      { label: 'Smart Search', to: '/search', icon: FileSearch },
      { label: 'Storage Optimization', to: '/optimization', icon: Sparkles },
      { label: 'Predictive Analytics', to: '/analytics', icon: LineChart },
    ],
  },
  {
    title: 'SECURITY',
    items: [
      { label: 'Security Center', to: '/security', icon: ShieldAlert },
      { label: 'Access Management', to: '/access', icon: KeyRound, adminOnly: true },
      { label: 'Activity Logs', to: '/logs', icon: Activity },
      { label: 'Backup & Recovery', to: '/backups', icon: DatabaseBackup },
    ],
  },
  {
    title: 'PREFERENCES',
    items: [
      { label: 'Settings', to: '/settings', icon: Settings },
      { label: 'Help & Docs', to: '/help', icon: HelpCircle },
    ],
  },
]

export function Sidebar() {
  const {
    sidebarCollapsed,
    toggleSidebar,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    userRole,
    nodes,
  } = useSynapseStore()

  const totalBytes = nodes.reduce((acc, n) => acc + n.totalStorageGb * 1024 ** 3, 0)
  const usedBytes = nodes.reduce((acc, n) => acc + n.usedStorageGb * 1024 ** 3, 0)
  const freeBytes = Math.max(0, totalBytes - usedBytes)
  const utilizationPct = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0
  const onlineCount = nodes.filter((n) => n.status === 'online' || n.status === 'degraded').length

  const renderContent = (isMobile = false) => {
    const collapsed = isMobile ? false : sidebarCollapsed
    return (
      <div className="flex h-full flex-col border-r border-white/75 dark:border-sky-200/10 bg-white/60 dark:bg-slate-900/60 backdrop-blur-2xl shadow-[6px_0_30px_-14px_rgba(15,23,42,0.08)]">
        <div className="flex h-16 items-center justify-between px-4 border-b border-white/60 dark:border-slate-800/70 shrink-0">
          <NavLink to="/" onClick={() => setMobileSidebarOpen(false)}>
            <SynapseLogo collapsed={collapsed} />
          </NavLink>
          {isMobile ? (
            <button
              onClick={() => setMobileSidebarOpen(false)}
              className="synapse-neu flex h-8 w-8 items-center justify-center text-[#64748B]"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <button
              onClick={toggleSidebar}
              className="hidden lg:flex h-7 w-7 items-center justify-center synapse-neu text-[#475569] dark:text-[#94A3B8] hover:text-[#0EA5E9]"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 py-4 space-y-5">
          {NAV_SECTIONS.map((section) => {
            const visibleItems = section.items.filter(
              (item) => !item.adminOnly || userRole === 'admin'
            )
            return (
              <div key={section.title}>
                {!collapsed && (
                  <div className="mb-2 px-3 text-[10px] font-bold tracking-widest text-[#64748B] dark:text-[#94A3B8]">
                    {section.title}
                  </div>
                )}
                <div className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = item.icon
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === '/' || item.to === '/files'}
                        onClick={() => setMobileSidebarOpen(false)}
                        title={collapsed ? item.label : undefined}
                        className={({ isActive }) =>
                          cn(
                            'group flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold transition-all duration-150',
                            isActive
                              ? 'bg-white/95 dark:bg-slate-800/90 text-[#0284C7] dark:text-sky-300 border border-white/90 dark:border-sky-400/20 shadow-neu-raised dark:shadow-neu-raised-dark'
                              : 'text-[#475569] dark:text-[#94A3B8] hover:bg-white/60 dark:hover:bg-slate-800/50 hover:text-[#0F172A] dark:hover:text-[#F1F5F9]',
                            collapsed && 'justify-center px-2'
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <span
                              className={cn(
                                'flex h-6 w-6 items-center justify-center rounded-lg transition-colors shrink-0',
                                isActive
                                  ? 'bg-sky-500/15 text-[#0EA5E9]'
                                  : 'text-[#64748B] group-hover:text-[#0EA5E9]'
                              )}
                            >
                              <Icon className="h-3.5 w-3.5" />
                            </span>
                            {!collapsed && <span className="truncate">{item.label}</span>}
                          </>
                        )}
                      </NavLink>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </nav>

        {!collapsed ? (
          <div className="p-3 border-t border-white/60 dark:border-slate-800/70 shrink-0">
            <div className="synapse-surface p-3.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                <span className="flex items-center gap-1.5">
                  <Share2 className="h-3.5 w-3.5 text-[#0EA5E9]" />
                  Cluster Storage
                </span>
                <span className="text-[#0284C7] dark:text-sky-400">{utilizationPct}%</span>
              </div>
              <Progress value={utilizationPct} className="mt-2.5" />
              <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                <span>{formatBytes(usedBytes)} used</span>
                <span>{formatBytes(freeBytes)} free</span>
              </div>
              <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/50 flex items-center justify-between text-[10px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                <span>{onlineCount}/{nodes.length} Nodes Online</span>
                <span className="text-emerald-600 dark:text-emerald-400">Live Cluster</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-2.5 border-t border-white/60 dark:border-slate-800/70 flex justify-center">
            <div
              title={`${formatBytes(usedBytes)} of ${formatBytes(totalBytes)} used`}
              className="synapse-neu flex h-9 w-9 items-center justify-center text-[11px] font-bold text-[#0EA5E9]"
            >
              {utilizationPct}%
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <aside
        className={cn(
          'hidden lg:block shrink-0 transition-all duration-200 ease-out h-screen sticky top-0 z-30',
          sidebarCollapsed ? 'w-[76px]' : 'w-[266px]'
        )}
      >
        {renderContent(false)}
      </aside>

      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-10 w-[274px] h-full">{renderContent(true)}</aside>
        </div>
      )}
    </>
  )
}
