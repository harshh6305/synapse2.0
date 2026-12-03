import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  FileText,
  HardDrive,
  HeartPulse,
  Info,
  Network,
  Pause,
  Play,
  Search,
  ShieldAlert,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Progress } from '@/components/ui/Feedback'

const COMMAND_ROUTES = [
  { label: 'Overview Dashboard', path: '/', icon: Sparkles, group: 'Navigation' },
  { label: 'My Files & Distributed Explorer', path: '/files', icon: FileText, group: 'Navigation' },
  { label: 'Storage Nodes Management', path: '/nodes', icon: HardDrive, group: 'Infrastructure' },
  { label: 'Interactive Network Topology', path: '/topology', icon: Network, group: 'Infrastructure' },
  { label: 'File Distribution Visualizer', path: '/distribution', icon: UploadCloud, group: 'Infrastructure' },
  { label: 'Self-Healing & Fault Recovery Center', path: '/recovery', icon: HeartPulse, group: 'Infrastructure' },
  { label: 'AI Assistant & Document Intelligence', path: '/ai-assistant', icon: Bot, group: 'Intelligence' },
  { label: 'Semantic Smart Search', path: '/search', icon: Search, group: 'Intelligence' },
  { label: 'Security Operations Center', path: '/security', icon: ShieldAlert, group: 'Security' },
]

export function GlobalOverlays() {
  const navigate = useNavigate()
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    notificationsOpen,
    setNotificationsOpen,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    uploadModalOpen,
    setUploadModalOpen,
    uploadRealFile,
    uploads,
    controlUpload,
    toasts,
    removeToast,
    files,
    nodes,
    toggleTheme,
  } = useSynapseStore()

  const [query, setQuery] = React.useState('')
  const [dragActive, setDragActive] = React.useState(false)
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCommandPaletteOpen(!commandPaletteOpen)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [commandPaletteOpen, setCommandPaletteOpen])

  const filteredRoutes = COMMAND_ROUTES.filter((r) =>
    r.label.toLowerCase().includes(query.toLowerCase())
  )
  const filteredFiles = query.trim()
    ? files
        .filter((f) => !f.trashed && f.name.toLowerCase().includes(query.toLowerCase()))
        .slice(0, 4)
    : []
  const filteredNodes = query.trim()
    ? nodes.filter((n) => n.name.toLowerCase().includes(query.toLowerCase()))
    : []

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    Array.from(fileList).forEach((f) => void uploadRealFile(f))
    setUploadModalOpen(false)
  }

  const activeUploads = uploads.filter((u) => u.status === 'uploading' || u.status === 'paused')

  return (
    <>
      <Modal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        size="lg"
        className="p-0"
      >
        <div className="flex items-center gap-3 border-b border-slate-200/60 dark:border-slate-700/50 px-5 py-3.5 bg-[#F4F8FD]/60 dark:bg-slate-950/40">
          <Search className="h-4 w-4 text-[#0EA5E9]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, page, file name, or node ID..."
            className="w-full bg-transparent text-sm text-[#0F172A] dark:text-[#F1F5F9] outline-none placeholder:text-[#64748B]"
          />
          <button
            onClick={() => setCommandPaletteOpen(false)}
            className="synapse-neu text-[11px] font-semibold text-[#64748B] px-2 py-0.5 rounded-lg"
          >
            ESC
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto scrollbar-thin p-3.5 space-y-3">
          <div>
            <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-[#64748B]">
              Quick Actions & Pages
            </p>
            {filteredRoutes.map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.path}
                  onClick={() => {
                    navigate(item.path)
                    setCommandPaletteOpen(false)
                    setQuery('')
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] hover:bg-sky-500/10 hover:text-[#0284C7] dark:hover:text-sky-300 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-[#0EA5E9]" />
                    <span className="font-semibold">{item.label}</span>
                  </span>
                  <span className="text-[10px] font-medium text-[#64748B]">{item.group}</span>
                </button>
              )
            })}
            <button
              onClick={() => {
                toggleTheme()
                setCommandPaletteOpen(false)
              }}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9] hover:bg-sky-500/10 hover:text-[#0284C7] dark:hover:text-sky-300 transition-colors"
            >
              <span className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 text-[#0EA5E9]" />
                <span className="font-semibold">Toggle Light / Dark Theme</span>
              </span>
              <span className="text-[10px] text-[#64748B]">Preference</span>
            </button>
          </div>

          {filteredFiles.length > 0 && (
            <div>
              <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-[#64748B]">
                Matching Files
              </p>
              {filteredFiles.map((f) => (
                <button
                  key={f.id}
                  onClick={() => {
                    navigate('/files')
                    setCommandPaletteOpen(false)
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs hover:bg-sky-500/10"
                >
                  <span className="flex items-center gap-2 font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    <FileText className="h-3.5 w-3.5 text-[#0EA5E9]" />
                    {f.name}
                  </span>
                  <span className="text-[11px] text-[#64748B]">{f.category}</span>
                </button>
              ))}
            </div>
          )}

          {filteredNodes.length > 0 && (
            <div>
              <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-[#64748B]">
                Storage Nodes
              </p>
              {filteredNodes.map((n) => (
                <button
                  key={n.id}
                  onClick={() => {
                    navigate(`/nodes/${n.id}`)
                    setCommandPaletteOpen(false)
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs hover:bg-sky-500/10"
                >
                  <span className="flex items-center gap-2 font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    <HardDrive className="h-3.5 w-3.5 text-emerald-500" />
                    {n.name}
                  </span>
                  <span className="text-[11px] font-mono text-[#64748B]">{n.ip}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Real File Upload Modal */}
      <Modal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        title="Distributed File Upload"
        description="Files are streamed, chunked (4 MiB), SHA-256 verified, encrypted (AES-256-GCM), and replicated across active storage nodes."
        size="md"
      >
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragActive(true)
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragActive(false)
            handleFilesSelected(e.dataTransfer.files)
          }}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
            dragActive
              ? 'border-[#0EA5E9] bg-sky-500/10'
              : 'synapse-surface border-sky-300/60 dark:border-slate-700/60'
          }`}
        >
          <div className="synapse-neu flex h-14 w-14 items-center justify-center text-[#0EA5E9]">
            <UploadCloud className="h-7 w-7" />
          </div>
          <p className="mt-4 text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            Drag and drop files here
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Select one or more local files to persist in the distributed cluster
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleFilesSelected(e.target.files)}
          />
          <div className="mt-5">
            <Button onClick={() => fileInputRef.current?.click()}>Browse Local Files</Button>
          </div>
        </div>
      </Modal>

      <AnimatePresence>
        {notificationsOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setNotificationsOpen(false)}
              className="fixed inset-0 bg-slate-950/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: 380 }}
              animate={{ x: 0 }}
              exit={{ x: 380 }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className="relative z-10 flex h-full w-full max-w-sm flex-col border-l border-white/75 dark:border-sky-200/10 bg-white/80 dark:bg-slate-900/85 backdrop-blur-2xl shadow-2xl"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/60 dark:border-slate-700/50">
                <div>
                  <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                    Notification Center
                  </h3>
                  <p className="text-[11px] text-[#64748B]">Cluster & security events</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="ghost" size="sm" onClick={() => void markAllNotificationsRead()}>
                    Mark all read
                  </Button>
                  <Button
                    variant="secondary"
                    size="icon"
                    onClick={() => setNotificationsOpen(false)}
                    aria-label="Close notifications"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto scrollbar-thin p-4 space-y-2.5">
                {notifications.length === 0 ? (
                  <p className="text-xs text-center text-[#64748B] py-10">No notifications yet.</p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => {
                        void markNotificationRead(n.id)
                        if (n.link) {
                          navigate(n.link)
                          setNotificationsOpen(false)
                        }
                      }}
                      className={`cursor-pointer rounded-2xl border p-3.5 transition-all ${
                        n.read
                          ? 'border-white/60 dark:border-slate-700/40 bg-white/40 dark:bg-slate-800/30'
                          : 'border-sky-400/40 bg-sky-500/10 shadow-sm'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                          {n.title}
                        </span>
                        <span className="text-[10px] text-[#64748B] shrink-0">{n.time}</span>
                      </div>
                      <p className="mt-1 text-xs text-[#475569] dark:text-[#94A3B8]">{n.message}</p>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {activeUploads.length > 0 && (
        <div className="fixed bottom-4 left-4 z-40 w-80 synapse-glass-panel p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
              Active Uploads ({activeUploads.length})
            </span>
            <span className="text-[10px] font-bold text-[#0EA5E9]">AES-256-GCM</span>
          </div>
          <div className="space-y-3">
            {activeUploads.map((u) => (
              <div key={u.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    {u.fileName}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => controlUpload(u.id, u.status === 'paused' ? 'resume' : 'pause')}
                      className="synapse-neu p-1"
                    >
                      {u.status === 'paused' ? (
                        <Play className="h-3 w-3 text-[#0EA5E9]" />
                      ) : (
                        <Pause className="h-3 w-3 text-[#64748B]" />
                      )}
                    </button>
                    <button
                      onClick={() => controlUpload(u.id, 'cancel')}
                      className="synapse-neu p-1"
                    >
                      <X className="h-3 w-3 text-rose-500" />
                    </button>
                  </div>
                </div>
                <Progress value={u.progress} />
                <div className="flex justify-between text-[10px] text-[#64748B]">
                  <span>{u.status === 'paused' ? 'Paused' : `Uploading to ${u.targetNode}`}</span>
                  <span>{u.progress}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        <AnimatePresence>
          {toasts.map((t) => {
            const Icon =
              t.type === 'success'
                ? CheckCircle2
                : t.type === 'error'
                  ? AlertTriangle
                  : t.type === 'warning'
                    ? AlertTriangle
                    : Info
            const color =
              t.type === 'success'
                ? 'text-emerald-500'
                : t.type === 'error'
                  ? 'text-rose-500'
                  : t.type === 'warning'
                    ? 'text-amber-500'
                    : 'text-[#0EA5E9]'
            return (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                className="pointer-events-auto flex items-start gap-3 synapse-glass-panel p-3.5"
              >
                <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${color}`} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">{t.title}</p>
                  {t.description && (
                    <p className="mt-0.5 text-[11px] text-[#475569] dark:text-[#94A3B8] truncate">
                      {t.description}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => removeToast(t.id)}
                  className="text-[#64748B] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </>
  )
}
