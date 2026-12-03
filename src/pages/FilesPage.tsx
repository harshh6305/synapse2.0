import * as React from 'react'
import { motion } from 'framer-motion'
import {
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Folder,
  FolderInput,
  FolderPlus,
  Grid,
  Info,
  Link2,
  List,
  Lock,
  MoreVertical,
  Pencil,
  RotateCcw,
  Search,
  Share2,
  Shield,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { filesApi } from '@/services/api/endpoints'
import { useSynapseStore } from '@/store/useSynapseStore'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { EmptyState } from '@/components/ui/Feedback'
import { formatBytes, formatDateTime } from '@/lib/utils'
import type { FileCategory, FileItem } from '@/types/synapse'

export type FilesViewMode = 'all' | 'shared' | 'recent' | 'favorites' | 'trash'

interface FilesPageProps {
  mode?: FilesViewMode
}

function getFileIcon(item: FileItem) {
  if (item.isFolder) return <Folder className="h-5 w-5 text-[#0EA5E9] fill-sky-400/20" />
  switch (item.category) {
    case 'Images':
      return <FileImage className="h-5 w-5 text-sky-500" />
    case 'Videos':
      return <FileVideo className="h-5 w-5 text-indigo-500" />
    case 'Audio':
      return <FileAudio className="h-5 w-5 text-teal-500" />
    case 'Archives':
      return <FileArchive className="h-5 w-5 text-amber-500" />
    case 'Documents':
      return <FileText className="h-5 w-5 text-[#0284C7]" />
    default:
      return <FileIcon className="h-5 w-5 text-[#64748B]" />
  }
}

export default function FilesPage({ mode = 'all' }: FilesPageProps) {
  const {
    files,
    createFolder,
    renameFile,
    toggleFavorite,
    moveToTrash,
    restoreFromTrash,
    permanentlyDelete,
    moveFile,
    uploadRealFile,
    setUploadModalOpen,
    addToast,
    backendRole,
  } = useSynapseStore()

  const [viewLayout, setViewLayout] = React.useState<'list' | 'grid'>('list')
  const [currentFolderId, setCurrentFolderId] = React.useState<string | null>(null)
  const [searchQuery, setSearchQuery] = React.useState('')
  const [categoryFilter, setCategoryFilter] = React.useState<FileCategory | 'All'>('All')
  const [sortBy, setSortBy] = React.useState<'name' | 'size' | 'modified'>('modified')
  const [selectedIds, setSelectedIds] = React.useState<string[]>([])
  const [dragOver, setDragOver] = React.useState(false)

  const [infoFile, setInfoFile] = React.useState<FileItem | null>(null)
  const [infoChunks, setInfoChunks] = React.useState<any[]>([])
  const [previewFile, setPreviewFile] = React.useState<FileItem | null>(null)
  const [previewText, setPreviewText] = React.useState<string | null>(null)
  const [shareFile, setShareFile] = React.useState<FileItem | null>(null)
  const [generatedShareUrl, setGeneratedShareUrl] = React.useState<string | null>(null)
  const [renameTarget, setRenameTarget] = React.useState<FileItem | null>(null)
  const [renameValue, setRenameValue] = React.useState('')
  const [moveTarget, setMoveTarget] = React.useState<FileItem | null>(null)
  const [folderModalOpen, setFolderModalOpen] = React.useState(false)
  const [newFolderName, setNewFolderName] = React.useState('')
  const [deleteConfirmIds, setDeleteConfirmIds] = React.useState<string[] | null>(null)
  const [contextMenu, setContextMenu] = React.useState<{ x: number; y: number; file: FileItem } | null>(
    null
  )

  const [sharePermission, setSharePermission] = React.useState<'VIEWER' | 'DOWNLOAD' | 'EDITOR'>('VIEWER')
  const [sharePassword, setSharePassword] = React.useState('')
  const [shareExpiryHours, setShareExpiryHours] = React.useState(168)
  const [copiedLink, setCopiedLink] = React.useState(false)

  React.useEffect(() => {
    setSelectedIds([])
    setCurrentFolderId(null)
  }, [mode])

  React.useEffect(() => {
    const closeMenu = () => setContextMenu(null)
    window.addEventListener('click', closeMenu)
    return () => window.removeEventListener('click', closeMenu)
  }, [])

  const openInfo = async (file: FileItem) => {
    setInfoFile(file)
    setInfoChunks([])
    if (!file.isFolder) {
      try {
        const chunks = await filesApi.chunks(file.id)
        setInfoChunks(chunks)
      } catch {
        setInfoChunks([])
      }
    }
  }

  const openPreview = async (file: FileItem) => {
    setPreviewFile(file)
    setPreviewText('Loading reconstructed object preview...')
    try {
      const res = await filesApi.preview(file.id)
      setPreviewText(res.textPreview || `Binary file (${res.mimeType}) · ${formatBytes(Number(res.sizeBytes))}`)
    } catch (err) {
      setPreviewText(err instanceof Error ? err.message : 'Preview unavailable')
    }
  }

  const handleRealDownload = async (file: FileItem) => {
    try {
      const blob = await filesApi.download(file.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = file.name
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      addToast({
        title: 'Download failed',
        description: err instanceof Error ? err.message : 'Error retrieving chunks',
        type: 'error',
      })
    }
  }

  const handleCreateShare = async () => {
    if (!shareFile) return
    try {
      const res = await filesApi.share(shareFile.id, {
        permission: sharePermission,
        ...(sharePassword ? { password: sharePassword } : {}),
        ...(shareExpiryHours > 0 ? { expiresInHours: shareExpiryHours } : {}),
      })
      setGeneratedShareUrl(res.shareUrl)
      addToast({ title: 'Share link created', type: 'success' })
    } catch (err) {
      addToast({
        title: 'Share failed',
        description: err instanceof Error ? err.message : 'Unable to create share link',
        type: 'error',
      })
    }
  }

  const breadcrumbs = React.useMemo(() => {
    const chain: FileItem[] = []
    let ptr = currentFolderId
    while (ptr) {
      const folder = files.find((f) => f.id === ptr)
      if (!folder) break
      chain.unshift(folder)
      ptr = folder.parentId
    }
    return chain
  }, [currentFolderId, files])

  const filteredFiles = React.useMemo(() => {
    const base = files.filter((f) => {
      if (mode === 'trash') return f.trashed
      if (f.trashed) return false
      if (mode === 'shared') return f.shared
      if (mode === 'favorites') return f.favorite
      if (mode === 'recent') return !f.isFolder
      return f.parentId === currentFolderId
    })

    const bySearch = base.filter((f) => {
      const q = searchQuery.toLowerCase()
      const matchesQ = !q || f.name.toLowerCase().includes(q)
      const matchesCat = categoryFilter === 'All' || f.category === categoryFilter
      return matchesQ && matchesCat
    })

    return [...bySearch].sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1
      if (sortBy === 'name') return a.name.localeCompare(b.name)
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes
      return new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime()
    })
  }, [files, mode, currentFolderId, searchQuery, categoryFilter, sortBy])

  const foldersList = files.filter((f) => f.isFolder && !f.trashed)

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]))
  }

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredFiles.length) setSelectedIds([])
    else setSelectedIds(filteredFiles.map((f) => f.id))
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (mode === 'trash' || backendRole === 'VIEWER') return
    const dropped = Array.from(e.dataTransfer.files)
    dropped.forEach((f) => void uploadRealFile(f, currentFolderId))
  }

  const pageTitle =
    mode === 'shared'
      ? 'Shared Files'
      : mode === 'recent'
        ? 'Recent Files'
        : mode === 'favorites'
          ? 'Favorites'
          : mode === 'trash'
            ? 'Recycle Bin'
            : 'My Files'

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      className={`space-y-5 relative rounded-3xl transition-all ${
        dragOver ? 'ring-2 ring-sky-400 bg-sky-500/10 p-2' : ''
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">{pageTitle}</h1>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            {mode === 'trash'
              ? 'Deleted objects awaiting permanent purge or restoration.'
              : 'Encrypted, SHA-256 verified objects distributed across Synapse cluster nodes.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode !== 'trash' && backendRole !== 'VIEWER' && (
            <>
              <Button size="sm" onClick={() => setUploadModalOpen(true)}>
                <Upload className="h-3.5 w-3.5" />
                Upload Files
              </Button>
              <Button size="sm" variant="outline" onClick={() => setFolderModalOpen(true)}>
                <FolderPlus className="h-3.5 w-3.5 text-[#0EA5E9]" />
                New Folder
              </Button>
            </>
          )}
          {mode === 'trash' && filteredFiles.length > 0 && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => setDeleteConfirmIds(filteredFiles.map((f) => f.id))}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Empty Bin
            </Button>
          )}
        </div>
      </div>

      <div className="synapse-card p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-xs overflow-x-auto">
          <button
            onClick={() => setCurrentFolderId(null)}
            className={`font-bold px-2.5 py-1 rounded-xl transition-colors ${
              currentFolderId === null
                ? 'synapse-neu text-[#0284C7] dark:text-sky-300'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {pageTitle}
          </button>
          {breadcrumbs.map((folder) => (
            <React.Fragment key={folder.id}>
              <ChevronRight className="h-3.5 w-3.5 text-[#64748B] shrink-0" />
              <button
                onClick={() => setCurrentFolderId(folder.id)}
                className="synapse-neu font-bold px-2.5 py-1 text-[#0F172A] dark:text-[#F1F5F9]"
              >
                {folder.name}
              </button>
            </React.Fragment>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#0EA5E9]" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter files..."
              className="pl-8 h-8 text-xs"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as FileCategory | 'All')}
            className="synapse-select h-8 px-2.5 text-xs"
          >
            <option value="All">All Categories</option>
            <option value="Documents">Documents</option>
            <option value="Images">Images</option>
            <option value="Videos">Videos</option>
            <option value="Audio">Audio</option>
            <option value="Archives">Archives</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'name' | 'size' | 'modified')}
            className="synapse-select h-8 px-2.5 text-xs"
          >
            <option value="modified">Sort: Modified</option>
            <option value="name">Sort: Name</option>
            <option value="size">Sort: Size</option>
          </select>

          <div className="inline-flex synapse-surface p-1 gap-1">
            <button
              onClick={() => setViewLayout('list')}
              className={`rounded-lg p-1.5 transition-all ${
                viewLayout === 'list'
                  ? 'bg-white dark:bg-slate-800 text-[#0EA5E9] shadow-neu-raised dark:shadow-neu-raised-dark'
                  : 'text-[#64748B]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setViewLayout('grid')}
              className={`rounded-lg p-1.5 transition-all ${
                viewLayout === 'grid'
                  ? 'bg-white dark:bg-slate-800 text-[#0EA5E9] shadow-neu-raised dark:shadow-neu-raised-dark'
                  : 'text-[#64748B]'
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-400/40 bg-sky-500/12 backdrop-blur-xl px-4 py-2.5 shadow-sm">
          <span className="text-xs font-bold text-[#0284C7] dark:text-sky-300">
            {selectedIds.length} item(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {mode === 'trash' ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void restoreFromTrash(selectedIds)
                    setSelectedIds([])
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => setDeleteConfirmIds(selectedIds)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Permanently
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  void moveToTrash(selectedIds)
                  setSelectedIds([])
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Move to Bin
              </Button>
            )}
          </div>
        </div>
      )}

      {filteredFiles.length === 0 ? (
        <EmptyState
          icon={<Folder className="h-6 w-6" />}
          title="No files found"
          description="Upload a file or create a folder to persist encrypted chunks across Synapse storage nodes."
          action={
            mode !== 'trash' && backendRole !== 'VIEWER' && (
              <Button size="sm" onClick={() => setUploadModalOpen(true)}>
                <Upload className="h-3.5 w-3.5" />
                Upload File
              </Button>
            )
          }
        />
      ) : viewLayout === 'list' ? (
        <div className="synapse-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/70 dark:border-slate-700/60 text-[#64748B]">
                <th className="p-3.5 w-10">
                  <input
                    type="checkbox"
                    checked={selectedIds.length === filteredFiles.length && filteredFiles.length > 0}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="p-3.5 font-semibold">Name</th>
                <th className="p-3.5 font-semibold">Category</th>
                <th className="p-3.5 font-semibold">Size</th>
                <th className="p-3.5 font-semibold">Replication</th>
                <th className="p-3.5 font-semibold">Security</th>
                <th className="p-3.5 font-semibold">Modified</th>
                <th className="p-3.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/70">
              {filteredFiles.map((file) => {
                const selected = selectedIds.includes(file.id)
                return (
                  <tr
                    key={file.id}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      setContextMenu({ x: e.clientX, y: e.clientY, file })
                    }}
                    className={`hover:bg-sky-500/5 transition-colors ${selected ? 'bg-sky-500/10' : ''}`}
                  >
                    <td className="p-3.5">
                      <input type="checkbox" checked={selected} onChange={() => toggleSelect(file.id)} />
                    </td>
                    <td className="p-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="synapse-neu flex h-8 w-8 items-center justify-center shrink-0">
                          {getFileIcon(file)}
                        </span>
                        <button
                          onClick={() => {
                            if (file.isFolder) setCurrentFolderId(file.id)
                            else void openPreview(file)
                          }}
                          className="font-bold hover:text-[#0EA5E9] text-left truncate max-w-[260px]"
                        >
                          {file.name}
                        </button>
                        {file.favorite && <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500 shrink-0" />}
                      </div>
                    </td>
                    <td className="p-3.5 text-[#64748B]">{file.isFolder ? 'Folder' : file.category}</td>
                    <td className="p-3.5 font-mono text-[11px]">{formatBytes(file.sizeBytes)}</td>
                    <td className="p-3.5">
                      {!file.isFolder ? (
                        <Badge variant={file.replicationStatus === 'Replicated' ? 'success' : 'warning'}>
                          RF {file.replicationFactor}/{file.targetReplicationFactor}
                        </Badge>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="p-3.5">
                      <Badge
                        variant={
                          file.securityStatus === 'Flagged'
                            ? 'destructive'
                            : file.securityStatus === 'Encrypted'
                              ? 'default'
                              : 'success'
                        }
                      >
                        {file.securityStatus}
                      </Badge>
                    </td>
                    <td className="p-3.5 text-[#64748B]">{formatDateTime(file.modifiedAt)}</td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {!file.isFolder && (
                          <>
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => void handleRealDownload(file)} title="Download">
                              <Download className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => void openPreview(file)} title="Preview">
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => void openInfo(file)} title="Info">
                          <Info className="h-3.5 w-3.5" />
                        </Button>
                        {!file.isFolder && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => {
                              setShareFile(file)
                              setGeneratedShareUrl(null)
                            }}
                            title="Share"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={(e) => {
                            e.stopPropagation()
                            const rect = e.currentTarget.getBoundingClientRect()
                            setContextMenu({ x: rect.left - 140, y: rect.bottom + 4, file })
                          }}
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredFiles.map((file) => {
            const selected = selectedIds.includes(file.id)
            return (
              <div
                key={file.id}
                onContextMenu={(e) => {
                  e.preventDefault()
                  setContextMenu({ x: e.clientX, y: e.clientY, file })
                }}
                className={`synapse-card p-4 flex flex-col justify-between ${selected ? 'ring-2 ring-sky-400' : ''}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <input type="checkbox" checked={selected} onChange={() => toggleSelect(file.id)} />
                      <div className="synapse-neu flex h-10 w-10 items-center justify-center">
                        {getFileIcon(file)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {!file.isFolder && (
                        <button onClick={() => void toggleFavorite(file.id)} className="synapse-neu p-1.5">
                          <Star className={`h-3.5 w-3.5 ${file.favorite ? 'text-amber-500 fill-amber-500' : 'text-[#64748B]'}`} />
                        </button>
                      )}
                      <button onClick={() => void openInfo(file)} className="synapse-neu p-1.5">
                        <Info className="h-3.5 w-3.5 text-[#64748B]" />
                      </button>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      if (file.isFolder) setCurrentFolderId(file.id)
                      else void openPreview(file)
                    }}
                    className="mt-3 block w-full text-left text-xs font-bold hover:text-[#0EA5E9] truncate"
                  >
                    {file.name}
                  </button>
                  <p className="mt-1 text-[11px] text-[#64748B]">{formatBytes(file.sizeBytes)}</p>
                </div>

                {!file.isFolder && (
                  <div className="mt-4 pt-3 border-t border-slate-200/60 dark:border-slate-700/50 flex items-center justify-between">
                    <Badge variant={file.replicationStatus === 'Replicated' ? 'success' : 'warning'}>
                      RF {file.replicationFactor}/{file.targetReplicationFactor}
                    </Badge>
                    <Button variant="secondary" size="sm" onClick={() => void handleRealDownload(file)}>
                      Download
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {contextMenu && (
        <div
          style={{
            top: Math.min(contextMenu.y, window.innerHeight - 280),
            left: Math.min(contextMenu.x, window.innerWidth - 200),
          }}
          className="fixed z-50 w-52 synapse-glass-panel py-1.5 text-xs"
        >
          {!contextMenu.file.isFolder && (
            <>
              <button onClick={() => void handleRealDownload(contextMenu.file)} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-sky-500/10">
                <Download className="h-3.5 w-3.5 text-[#0EA5E9]" /> Download
              </button>
              <button onClick={() => void openPreview(contextMenu.file)} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-sky-500/10">
                <Eye className="h-3.5 w-3.5 text-[#0EA5E9]" /> Preview
              </button>
            </>
          )}
          <button onClick={() => void openInfo(contextMenu.file)} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-sky-500/10">
            <Info className="h-3.5 w-3.5" /> Properties & Chunks
          </button>
          {!contextMenu.file.isFolder && (
            <button
              onClick={() => {
                setShareFile(contextMenu.file)
                setGeneratedShareUrl(null)
              }}
              className="flex w-full items-center gap-2 px-3 py-2 hover:bg-sky-500/10"
            >
              <Share2 className="h-3.5 w-3.5" /> Share Link
            </button>
          )}
          <button
            onClick={() => {
              setRenameTarget(contextMenu.file)
              setRenameValue(contextMenu.file.name)
            }}
            className="flex w-full items-center gap-2 px-3 py-2 hover:bg-sky-500/10"
          >
            <Pencil className="h-3.5 w-3.5" /> Rename
          </button>
          {!contextMenu.file.isFolder && (
            <button onClick={() => setMoveTarget(contextMenu.file)} className="flex w-full items-center gap-2 px-3 py-2 hover:bg-sky-500/10">
              <FolderInput className="h-3.5 w-3.5" /> Move to Folder
            </button>
          )}
          <div className="my-1 border-t border-slate-200/60 dark:border-slate-700/50" />
          {mode === 'trash' ? (
            <button onClick={() => void restoreFromTrash([contextMenu.file.id])} className="flex w-full items-center gap-2 px-3 py-2 text-emerald-600 hover:bg-emerald-500/10">
              <RotateCcw className="h-3.5 w-3.5" /> Restore
            </button>
          ) : (
            <button onClick={() => void moveToTrash([contextMenu.file.id])} className="flex w-full items-center gap-2 px-3 py-2 text-rose-600 hover:bg-rose-500/10">
              <Trash2 className="h-3.5 w-3.5" /> Move to Bin
            </button>
          )}
        </div>
      )}

      {infoFile && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-sm" onClick={() => setInfoFile(null)} />
          <div className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-white/75 dark:border-sky-200/10 bg-white/85 dark:bg-slate-900/90 backdrop-blur-2xl shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/60 dark:border-slate-700/50">
              <div className="flex items-center gap-2.5 min-w-0">
                {getFileIcon(infoFile)}
                <h3 className="text-sm font-bold truncate">{infoFile.name}</h3>
              </div>
              <Button variant="secondary" size="icon" onClick={() => setInfoFile(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto scrollbar-thin p-5 space-y-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="synapse-surface p-3">
                  <p className="text-[#64748B]">File Size</p>
                  <p className="mt-0.5 font-bold">{formatBytes(infoFile.sizeBytes)}</p>
                </div>
                <div className="synapse-surface p-3">
                  <p className="text-[#64748B]">Owner</p>
                  <p className="mt-0.5 font-bold">{infoFile.owner}</p>
                </div>
                <div className="synapse-surface p-3">
                  <p className="text-[#64748B]">Created</p>
                  <p className="mt-0.5 font-bold">{formatDateTime(infoFile.createdAt)}</p>
                </div>
                <div className="synapse-surface p-3">
                  <p className="text-[#64748B]">Modified</p>
                  <p className="mt-0.5 font-bold">{formatDateTime(infoFile.modifiedAt)}</p>
                </div>
              </div>

              {!infoFile.isFolder && (
                <div className="synapse-surface p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B] flex items-center gap-1.5">
                      <Shield className="h-3.5 w-3.5 text-emerald-500" /> Encryption
                    </span>
                    <span className="font-bold">{infoFile.encryptionAlgorithm}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748B]">Replication Factor</span>
                    <span className="font-bold">
                      {infoFile.replicationFactor} / {infoFile.targetReplicationFactor}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#64748B]">SHA-256 Checksum</span>
                    <p className="mt-1 rounded-xl bg-white/70 dark:bg-slate-900/80 p-2.5 font-mono text-[10px] break-all border border-white/80 dark:border-slate-700/50">
                      {infoFile.sha256 || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#64748B]">Chunk Replicas ({infoChunks.length})</span>
                    <div className="mt-1.5 space-y-1.5">
                      {infoChunks.map((m: any) => (
                        <div key={m.id} className="rounded-lg bg-white/60 dark:bg-slate-900/60 p-2">
                          <span className="font-mono font-bold">#{m.sequenceIndex + 1} · {m.chunkId}</span>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {(m.chunk?.replicas || []).map((r: any) => (
                              <Badge key={r.id} variant={r.isPrimary ? 'default' : 'secondary'}>
                                {r.nodeId}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        title={previewFile?.name || ''}
        description={previewFile ? `${previewFile.category} · ${formatBytes(previewFile.sizeBytes)}` : ''}
        size="lg"
      >
        {previewFile && (
          <div className="space-y-4">
            <div className="synapse-surface p-5 font-mono text-xs leading-relaxed whitespace-pre-wrap max-h-96 overflow-y-auto">
              {previewText}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => void handleRealDownload(previewFile)}>
                <Download className="h-3.5 w-3.5" />
                Download Object
              </Button>
              <Button onClick={() => setPreviewFile(null)}>Close</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(shareFile)}
        onClose={() => {
          setShareFile(null)
          setCopiedLink(false)
        }}
        title={shareFile ? `Share "${shareFile.name}"` : ''}
        description="Generate a cryptographic sharing token with optional password and expiration."
        size="md"
      >
        {shareFile && (
          <div className="space-y-4 text-xs">
            <div>
              <label className="font-semibold">Permission Level</label>
              <select
                value={sharePermission}
                onChange={(e) => setSharePermission(e.target.value as 'VIEWER' | 'DOWNLOAD' | 'EDITOR')}
                className="synapse-select mt-1.5 h-9 w-full px-3"
              >
                <option value="VIEWER">Viewer</option>
                <option value="DOWNLOAD">Download Allowed</option>
                <option value="EDITOR">Editor</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold flex items-center gap-1">
                  <Lock className="h-3 w-3" /> Password Protection
                </label>
                <Input
                  type="password"
                  value={sharePassword}
                  onChange={(e) => setSharePassword(e.target.value)}
                  placeholder="Optional password"
                  className="mt-1.5"
                />
              </div>
              <div>
                <label className="font-semibold">Expires In (Hours)</label>
                <Input
                  type="number"
                  min={1}
                  value={shareExpiryHours}
                  onChange={(e) => setShareExpiryHours(Number(e.target.value))}
                  className="mt-1.5"
                />
              </div>
            </div>

            <Button onClick={() => void handleCreateShare()} className="w-full">
              Generate Cryptographic Share Link
            </Button>

            {generatedShareUrl && (
              <div className="synapse-surface flex items-center gap-2 p-2.5">
                <Link2 className="h-4 w-4 text-[#0EA5E9] shrink-0" />
                <span className="truncate font-mono text-[11px] flex-1">{generatedShareUrl}</span>
                <Button
                  size="sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(generatedShareUrl)
                    setCopiedLink(true)
                  }}
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Copied' : 'Copy'}
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={folderModalOpen} onClose={() => setFolderModalOpen(false)} title="Create New Folder" size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!newFolderName.trim()) return
            await createFolder(newFolderName.trim(), currentFolderId)
            setNewFolderName('')
            setFolderModalOpen(false)
          }}
          className="space-y-4"
        >
          <Input autoFocus value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder="Folder name..." />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setFolderModalOpen(false)}>Cancel</Button>
            <Button type="submit">Create</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(renameTarget)} onClose={() => setRenameTarget(null)} title="Rename Item" size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (renameTarget && renameValue.trim()) {
              await renameFile(renameTarget.id, renameValue.trim())
              setRenameTarget(null)
            }
          }}
          className="space-y-4"
        >
          <Input autoFocus value={renameValue} onChange={(e) => setRenameValue(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRenameTarget(null)}>Cancel</Button>
            <Button type="submit">Save Name</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(moveTarget)} onClose={() => setMoveTarget(null)} title="Move Item to Folder" size="sm">
        {moveTarget && (
          <div className="space-y-2 text-xs">
            <button
              onClick={async () => {
                await moveFile(moveTarget.id, null)
                setMoveTarget(null)
              }}
              className="synapse-neu flex w-full items-center gap-2 p-2.5"
            >
              <Folder className="h-4 w-4 text-[#0EA5E9]" /> Root Workspace
            </button>
            {foldersList
              .filter((f) => f.id !== moveTarget.id)
              .map((folder) => (
                <button
                  key={folder.id}
                  onClick={async () => {
                    await moveFile(moveTarget.id, folder.id)
                    setMoveTarget(null)
                  }}
                  className="synapse-neu flex w-full items-center gap-2 p-2.5"
                >
                  <Folder className="h-4 w-4 text-[#0EA5E9]" /> {folder.name}
                </button>
              ))}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteConfirmIds)}
        onClose={() => setDeleteConfirmIds(null)}
        onConfirm={() => {
          if (deleteConfirmIds) {
            void permanentlyDelete(deleteConfirmIds)
            setSelectedIds([])
          }
        }}
        title="Permanently Delete Items?"
        description="Removes file metadata and decrements physical chunk references for garbage collection."
        confirmLabel="Delete Permanently"
      />
    </motion.div>
  )
}
