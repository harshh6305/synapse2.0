import { create } from 'zustand'
import { apiClient } from '@/services/api/client'
import {
  authApi,
  backupsApi,
  filesApi,
  foldersApi,
  nodesApi,
  notificationsApi,
  replicationApi,
  securityApi,
} from '@/services/api/endpoints'
import type {
  AppNotification,
  AuditLogEntry,
  BackupSnapshot,
  FileCategory,
  FileItem,
  NodeStatus,
  ReplicationPolicy,
  SecurityEvent,
  StorageNode,
  ToastItem,
  UploadTask,
  UserRole,
} from '@/types/synapse'

function mapBackendNode(n: any): StorageNode {
  const rawStatus = String(n.status || 'OFFLINE').toLowerCase()
  const status: NodeStatus =
    rawStatus === 'online'
      ? 'online'
      : rawStatus === 'degraded'
        ? 'degraded'
        : rawStatus === 'draining'
          ? 'draining'
          : 'offline'

  const totalGb = Number(n.totalStorageBytes || 0) / (1024 ** 3)
  const usedGb = Number(n.usedStorageBytes || 0) / (1024 ** 3)

  return {
    id: n.id,
    name: n.name || n.id,
    status,
    ip: n.ipAddress || '127.0.0.1',
    region: n.rackRegion || 'Default Rack',
    cpuPercent: Math.round(Number(n.cpuUsagePercent || 0)),
    ramPercent: Math.round(Number(n.memoryUsagePercent || 0)),
    totalStorageGb: Number(totalGb.toFixed(2)),
    usedStorageGb: Number(usedGb.toFixed(3)),
    storedChunks: Number(n._count?.replicas ?? n.storedChunks ?? 0),
    latencyMs: Math.round(Number(n.latencyMs || 0)),
    uploadSpeedMbps: Number(n.uploadSpeedMbps || 0),
    downloadSpeedMbps: Number(n.downloadSpeedMbps || 0),
    lastHeartbeat: n.lastHeartbeatAt ? new Date(n.lastHeartbeatAt).toLocaleTimeString() : 'Never',
    uptime: status === 'online' ? 'Active' : 'Offline',
    activeConnections: Number(n.activeConnections || 0),
    weight: Number(n.weight || 1),
    performanceHistory: Array.isArray(n.heartbeats)
      ? n.heartbeats.map((h: any) => ({
          time: new Date(h.recordedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          cpu: Math.round(Number(h.cpuUsage || 0)),
          ram: Math.round(Number(h.memoryUsage || 0)),
          latencyMs: Math.round(Number(h.latencyMs || 0)),
          throughputMbps: 0,
        }))
      : [],
  }
}

function mapBackendFile(f: any): FileItem {
  const actualRf = Number(f.actualReplicationFactor ?? 0)
  const targetRf = Number(f.targetReplicationFactor ?? 2)
  const scan = String(f.scanStatus || 'PENDING')
  return {
    id: f.id,
    name: f.name,
    isFolder: false,
    parentId: f.folderId || null,
    category: (f.category || 'Other') as FileCategory,
    extension: f.extension || 'bin',
    sizeBytes: Number(f.sizeBytes || 0),
    owner: f.owner?.name || f.owner?.email || 'Owner',
    createdAt: f.createdAt,
    modifiedAt: f.updatedAt || f.createdAt,
    sha256: f.sha256 || '',
    encrypted: Boolean(f.encrypted),
    encryptionAlgorithm: f.encrypted ? 'AES-256-GCM' : 'None',
    replicationFactor: actualRf,
    targetReplicationFactor: targetRf,
    replicationStatus: actualRf >= targetRf ? 'Replicated' : actualRf === 0 ? 'Degraded' : 'Under-Replicated',
    securityStatus: scan === 'QUARANTINED' ? 'Flagged' : scan === 'CLEAN' ? 'Verified' : f.encrypted ? 'Encrypted' : 'Scanning',
    chunksCount: Number(f.chunksCount ?? 1),
    storageNodes: [],
    permissions: [],
    versions: Array.isArray(f.versions)
      ? f.versions.map((v: any) => ({
          version: `v${v.versionNumber}`,
          modifiedAt: v.createdAt,
          sizeBytes: Number(v.sizeBytes || 0),
          modifiedBy: f.owner?.name || 'Owner',
          checksum: v.sha256 || '',
          note: v.changeNote || '',
        }))
      : [],
    aiSummary: '',
    tags: [],
    favorite: Boolean(f.favorite),
    shared: false,
    trashed: Boolean(f.trashed),
    tier: f.tier === 'COLD' ? 'Cold' : f.tier === 'WARM' ? 'Warm' : 'Hot',
  }
}

function mapBackendFolder(fld: any): FileItem {
  return {
    id: fld.id,
    name: fld.name,
    isFolder: true,
    parentId: fld.parentId || null,
    category: 'Documents',
    extension: 'folder',
    sizeBytes: 0,
    owner: 'Owner',
    createdAt: fld.createdAt,
    modifiedAt: fld.updatedAt || fld.createdAt,
    sha256: '',
    encrypted: true,
    encryptionAlgorithm: 'AES-256-GCM',
    replicationFactor: 0,
    targetReplicationFactor: 0,
    replicationStatus: 'Replicated',
    securityStatus: 'Encrypted',
    chunksCount: 0,
    storageNodes: [],
    permissions: [],
    versions: [],
    aiSummary: '',
    tags: [],
    favorite: false,
    shared: false,
    trashed: Boolean(fld.trashed),
    tier: 'Hot',
  }
}

interface SynapseState {
  theme: 'light' | 'dark'
  sidebarCollapsed: boolean
  mobileSidebarOpen: boolean
  commandPaletteOpen: boolean
  notificationsOpen: boolean
  uploadModalOpen: boolean
  authChecked: boolean
  authenticated: boolean
  userId: string
  userRole: UserRole
  backendRole: 'ADMIN' | 'USER' | 'VIEWER'
  userName: string
  userEmail: string
  storageQuotaBytes: number
  storageUsedBytes: number
  aiConsentGranted: boolean
  lastSyncTime: string
  liveThroughputMbps: number
  liveLatencyMs: number

  files: FileItem[]
  nodes: StorageNode[]
  uploads: UploadTask[]
  notifications: AppNotification[]
  toasts: ToastItem[]
  securityEvents: SecurityEvent[]
  backups: BackupSnapshot[]
  auditLogs: AuditLogEntry[]
  replicationPolicies: ReplicationPolicy[]
  loadingWorkspace: boolean

  toggleTheme: () => void
  setTheme: (theme: 'light' | 'dark') => void
  toggleSidebar: () => void
  setMobileSidebarOpen: (open: boolean) => void
  setCommandPaletteOpen: (open: boolean) => void
  setNotificationsOpen: (open: boolean) => void
  setUploadModalOpen: (open: boolean) => void

  bootstrapSession: () => Promise<void>
  hydrateWorkspace: () => Promise<void>
  setAuthSession: (token: string, user: { id: string; name: string; email: string; role: 'ADMIN' | 'USER' | 'VIEWER'; storageQuotaBytes?: string; storageUsedBytes?: string }) => void
  signOut: () => Promise<void>
  updateLiveMetrics: (throughputMbps: number, latencyMs: number) => void
  applyNodeHeartbeat: (payload: { nodeId: string; status: string; cpuUsage: number; memoryUsage: number; latencyMs: number }) => void

  addToast: (toast: Omit<ToastItem, 'id'>) => void
  removeToast: (id: string) => void
  markNotificationRead: (id: string) => Promise<void>
  markAllNotificationsRead: () => Promise<void>

  createFolder: (name: string, parentId: string | null) => Promise<void>
  renameFile: (id: string, newName: string) => Promise<void>
  toggleFavorite: (id: string) => Promise<void>
  moveToTrash: (ids: string[]) => Promise<void>
  restoreFromTrash: (ids: string[]) => Promise<void>
  permanentlyDelete: (ids: string[]) => Promise<void>
  moveFile: (id: string, targetFolderId: string | null) => Promise<void>
  uploadRealFile: (file: File, parentId?: string | null) => Promise<void>
  controlUpload: (id: string, action: 'pause' | 'resume' | 'cancel') => void

  drainNode: (nodeId: string) => Promise<void>
  removeNode: (nodeId: string) => Promise<void>
  rebalanceNodes: (nodeId?: string) => Promise<void>
  updateReplicationPolicy: (id: string, factor: number, autoHeal: boolean) => Promise<void>
  triggerBackup: (type: 'FULL' | 'INCREMENTAL') => Promise<void>
  resolveSecurityEvent: (id: string, status: SecurityEvent['status']) => Promise<void>
}

export const useSynapseStore = create<SynapseState>((set, get) => ({
  theme: 'light',
  sidebarCollapsed: false,
  mobileSidebarOpen: false,
  commandPaletteOpen: false,
  notificationsOpen: false,
  uploadModalOpen: false,
  authChecked: false,
  authenticated: false,
  userId: '',
  userRole: 'user',
  backendRole: 'USER',
  userName: '',
  userEmail: '',
  storageQuotaBytes: 0,
  storageUsedBytes: 0,
  aiConsentGranted: false,
  lastSyncTime: '—',
  liveThroughputMbps: 0,
  liveLatencyMs: 0,

  files: [],
  nodes: [],
  uploads: [],
  notifications: [],
  toasts: [],
  securityEvents: [],
  backups: [],
  auditLogs: [],
  replicationPolicies: [],
  loadingWorkspace: false,

  toggleTheme: () =>
    set((state) => {
      const next = state.theme === 'light' ? 'dark' : 'light'
      document.documentElement.classList.toggle('dark', next === 'dark')
      return { theme: next }
    }),
  setTheme: (theme) => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    set({ theme })
  },
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileSidebarOpen: (open) => set({ mobileSidebarOpen: open }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setNotificationsOpen: (open) => set({ notificationsOpen: open }),
  setUploadModalOpen: (open) => set({ uploadModalOpen: open }),

  bootstrapSession: async () => {
    try {
      const token = await apiClient.tryRefreshToken()
      if (!token) {
        set({ authChecked: true, authenticated: false })
        return
      }
      const user = await authApi.me()
      set({
        authChecked: true,
        authenticated: true,
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        backendRole: user.role,
        userRole: user.role === 'ADMIN' ? 'admin' : 'user',
        storageQuotaBytes: Number(user.storageQuotaBytes || 0),
        storageUsedBytes: Number(user.storageUsedBytes || 0),
        aiConsentGranted: Boolean(user.aiConsentGranted),
      })
      await get().hydrateWorkspace()
    } catch {
      set({ authChecked: true, authenticated: false })
    }
  },

  setAuthSession: (token, user) => {
    apiClient.setAccessToken(token)
    set({
      authChecked: true,
      authenticated: true,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      backendRole: user.role,
      userRole: user.role === 'ADMIN' ? 'admin' : 'user',
      storageQuotaBytes: Number(user.storageQuotaBytes || 0),
      storageUsedBytes: Number(user.storageUsedBytes || 0),
    })
  },

  signOut: async () => {
    try {
      await authApi.logout()
    } catch {
      // Ignore logout network failure
    }
    apiClient.setAccessToken(null)
    set({
      authenticated: false,
      userId: '',
      userName: '',
      userEmail: '',
      files: [],
      nodes: [],
      notifications: [],
      securityEvents: [],
      backups: [],
      auditLogs: [],
      replicationPolicies: [],
    })
  },

  hydrateWorkspace: async () => {
    if (!get().authenticated) return
    set({ loadingWorkspace: true })
    try {
      const [activeFiles, trashedFiles, folders, nodes, notifs, policies, backups, logsRes] =
        await Promise.all([
          filesApi.list({ trashed: false }),
          filesApi.list({ trashed: true }),
          foldersApi.list(),
          nodesApi.list(),
          notificationsApi.list(),
          replicationApi.policies(),
          backupsApi.snapshots(),
          securityApi.logs(1, 50),
        ])

      const secEvents =
        get().backendRole === 'ADMIN' ? await securityApi.events().catch(() => []) : []

      const mappedFolders = folders.map(mapBackendFolder)
      const mappedFiles = [...activeFiles, ...trashedFiles].map(mapBackendFile)
      const mappedNodes = nodes.map(mapBackendNode)

      const onlineNodes = mappedNodes.filter((n) => n.status === 'online' || n.status === 'degraded')
      const avgLat =
        onlineNodes.length > 0
          ? Math.round(onlineNodes.reduce((a, b) => a + b.latencyMs, 0) / onlineNodes.length)
          : 0

      set({
        files: [...mappedFolders, ...mappedFiles],
        nodes: mappedNodes,
        notifications: notifs.map((n: any) => ({
          id: n.id,
          title: n.title,
          message: n.message,
          time: new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          read: Boolean(n.read),
          type: n.type || 'info',
          link: n.link || undefined,
        })),
        replicationPolicies: policies.map((p: any) => ({
          id: p.id,
          tierName: p.name,
          description: p.description || '',
          replicationFactor: p.replicationFactor,
          erasureCoding: p.erasureCoding || 'None',
          priority: p.priority,
          autoHeal: Boolean(p.autoHeal),
        })),
        backups: backups.map((b: any) => ({
          id: b.id,
          name: b.name,
          type: b.backupType === 'FULL' ? 'Full' : 'Incremental',
          timestamp: b.startedAt,
          sizeGb: Number((Number(b.sizeBytes || 0) / 1024 ** 3).toFixed(4)),
          status: b.status === 'COMPLETED' ? 'Completed' : b.status === 'FAILED' ? 'Failed' : 'In Progress',
          verified: Boolean(b.verified),
          durationSec: Math.round(Number(b.durationMs || 0) / 1000),
          filesCount: Number(b._count?.items || 0),
          targetNodes: [],
        })),
        auditLogs: (logsRes.items || []).map((l: any) => ({
          id: l.id,
          user: l.user?.name || l.user?.email || 'System',
          action: l.action,
          resource: l.resource || l.resourceId || '—',
          timestamp: l.createdAt,
          ipAddress: l.ipAddress || '—',
          device: l.userAgent || '—',
          severity: l.severity === 'CRITICAL' || l.severity === 'HIGH' ? 'Critical' : l.severity === 'MEDIUM' ? 'Warning' : 'Info',
          status: l.status === 'DENIED' ? 'Denied' : l.status === 'FAILED' ? 'Failed' : 'Success',
        })),
        securityEvents: secEvents.map((e: any) => ({
          id: e.id,
          eventType: e.eventType,
          timestamp: e.createdAt,
          affectedUser: e.user?.email || 'System',
          affectedFile: e.file?.name || 'Cluster',
          severity:
            e.severity === 'CRITICAL'
              ? 'Critical'
              : e.severity === 'HIGH'
                ? 'High'
                : e.severity === 'MEDIUM'
                  ? 'Medium'
                  : 'Low',
          detectionReason: e.detectionReason,
          status:
            e.status === 'RESOLVED'
              ? 'Resolved'
              : e.status === 'MITIGATED'
                ? 'Mitigated'
                : e.status === 'INVESTIGATING'
                  ? 'Investigating'
                  : 'Open',
          sourceIp: e.sourceIp || '—',
        })),
        liveLatencyMs: avgLat,
        lastSyncTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        loadingWorkspace: false,
      })
    } catch (err) {
      set({ loadingWorkspace: false })
      get().addToast({
        title: 'Backend sync failed',
        description: err instanceof Error ? err.message : 'Unable to reach Synapse backend',
        type: 'error',
      })
    }
  },

  updateLiveMetrics: (liveThroughputMbps, liveLatencyMs) =>
    set({
      liveThroughputMbps,
      liveLatencyMs,
      lastSyncTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    }),

  applyNodeHeartbeat: (payload) =>
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === payload.nodeId
          ? {
              ...n,
              status: payload.status.toLowerCase() as NodeStatus,
              cpuPercent: Math.round(payload.cpuUsage),
              ramPercent: Math.round(payload.memoryUsage),
              latencyMs: Math.round(payload.latencyMs),
              lastHeartbeat: new Date().toLocaleTimeString(),
            }
          : n
      ),
      lastSyncTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    })),

  addToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }))
    setTimeout(() => get().removeToast(id), 4200)
  },
  removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  markNotificationRead: async (id) => {
    await notificationsApi.markRead(id)
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }))
  },
  markAllNotificationsRead: async () => {
    await notificationsApi.readAll()
    set((s) => ({ notifications: s.notifications.map((n) => ({ ...n, read: true })) }))
  },

  createFolder: async (name, parentId) => {
    try {
      await foldersApi.create(name, parentId)
      await get().hydrateWorkspace()
      get().addToast({ title: 'Folder created', description: name, type: 'success' })
    } catch (err) {
      get().addToast({
        title: 'Failed to create folder',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  renameFile: async (id, newName) => {
    const item = get().files.find((f) => f.id === id)
    try {
      if (item?.isFolder) await foldersApi.rename(id, newName)
      else await filesApi.update(id, { name: newName })
      await get().hydrateWorkspace()
      get().addToast({ title: 'Renamed successfully', description: newName, type: 'success' })
    } catch (err) {
      get().addToast({
        title: 'Rename failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  toggleFavorite: async (id) => {
    const item = get().files.find((f) => f.id === id)
    if (!item || item.isFolder) return
    try {
      await filesApi.update(id, { favorite: !item.favorite })
      await get().hydrateWorkspace()
    } catch (err) {
      get().addToast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  moveToTrash: async (ids) => {
    try {
      await Promise.all(
        ids.map((id) => {
          const item = get().files.find((f) => f.id === id)
          return item?.isFolder ? foldersApi.remove(id) : filesApi.remove(id, false)
        })
      )
      await get().hydrateWorkspace()
      get().addToast({ title: `Moved ${ids.length} item(s) to Recycle Bin`, type: 'warning' })
    } catch (err) {
      get().addToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  restoreFromTrash: async (ids) => {
    try {
      await Promise.all(ids.map((id) => filesApi.restore(id)))
      await get().hydrateWorkspace()
      get().addToast({ title: `Restored ${ids.length} item(s)`, type: 'success' })
    } catch (err) {
      get().addToast({
        title: 'Restore failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  permanentlyDelete: async (ids) => {
    try {
      await Promise.all(ids.map((id) => filesApi.remove(id, true)))
      await get().hydrateWorkspace()
      get().addToast({ title: `Permanently deleted ${ids.length} item(s)`, type: 'info' })
    } catch (err) {
      get().addToast({
        title: 'Permanent delete failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  moveFile: async (id, targetFolderId) => {
    try {
      await filesApi.update(id, { folderId: targetFolderId })
      await get().hydrateWorkspace()
      get().addToast({ title: 'Item moved', type: 'success' })
    } catch (err) {
      get().addToast({
        title: 'Move failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  uploadRealFile: async (file, parentId = null) => {
    const taskId = `upl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`
    set((s) => ({
      uploads: [
        {
          id: taskId,
          fileName: file.name,
          sizeBytes: file.size,
          progress: 25,
          status: 'uploading',
          targetNode: 'Cluster Coordinator',
        },
        ...s.uploads,
      ],
    }))

    try {
      const formData = new FormData()
      formData.append('file', file)
      if (parentId) formData.append('folderId', parentId)

      await filesApi.uploadFile(formData)

      set((s) => ({
        uploads: s.uploads.map((u) => (u.id === taskId ? { ...u, progress: 100, status: 'completed' } : u)),
      }))
      await get().hydrateWorkspace()
      get().addToast({
        title: 'File uploaded & replicated',
        description: `${file.name} persisted across active storage nodes`,
        type: 'success',
      })
    } catch (err) {
      set((s) => ({
        uploads: s.uploads.map((u) => (u.id === taskId ? { ...u, status: 'cancelled' } : u)),
      }))
      get().addToast({
        title: 'Upload failed',
        description: err instanceof Error ? err.message : 'Storage nodes unavailable',
        type: 'error',
      })
    }
  },

  controlUpload: (id, action) =>
    set((s) => ({
      uploads: s.uploads.map((u) => {
        if (u.id !== id) return u
        if (action === 'pause') return { ...u, status: 'paused' }
        if (action === 'resume') return { ...u, status: 'uploading' }
        return { ...u, status: 'cancelled' }
      }),
    })),

  drainNode: async (nodeId) => {
    try {
      await nodesApi.drain(nodeId)
      await get().hydrateWorkspace()
      get().addToast({ title: `${nodeId} draining initiated`, type: 'warning' })
    } catch (err) {
      get().addToast({
        title: 'Drain failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  removeNode: async (nodeId) => {
    try {
      await nodesApi.remove(nodeId)
      await get().hydrateWorkspace()
      get().addToast({ title: `Removed ${nodeId} from cluster`, type: 'info' })
    } catch (err) {
      get().addToast({
        title: 'Remove failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  rebalanceNodes: async (nodeId = 'SYN-NODE-03') => {
    try {
      await nodesApi.rebalance(nodeId)
      await get().hydrateWorkspace()
      get().addToast({ title: 'Storage rebalance completed', type: 'success' })
    } catch (err) {
      get().addToast({
        title: 'Rebalance failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  updateReplicationPolicy: async (id, factor, autoHeal) => {
    try {
      await replicationApi.updatePolicy(id, factor, autoHeal)
      await get().hydrateWorkspace()
      get().addToast({ title: 'Replication policy updated', type: 'success' })
    } catch (err) {
      get().addToast({
        title: 'Policy update failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  triggerBackup: async (type) => {
    try {
      await backupsApi.create(type)
      await get().hydrateWorkspace()
      get().addToast({ title: `${type} backup completed`, type: 'success' })
    } catch (err) {
      get().addToast({
        title: 'Backup failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },

  resolveSecurityEvent: async (id, status) => {
    try {
      const mapped = status.toUpperCase()
      await securityApi.updateEvent(id, mapped)
      await get().hydrateWorkspace()
      get().addToast({ title: `Security event marked ${status}`, type: 'success' })
    } catch (err) {
      get().addToast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      })
    }
  },
}))
