import { apiClient } from './client'

export const authApi = {
  signIn: (email: string, password: string, totpCode?: string) =>
    apiClient.request<{
      accessToken: string
      user: {
        id: string
        name: string
        email: string
        role: 'ADMIN' | 'USER' | 'VIEWER'
        twoFactorEnabled: boolean
        storageQuotaBytes: string
        storageUsedBytes: string
      }
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, ...(totpCode ? { totpCode } : {}) }),
    }),
  register: (name: string, email: string, password: string) =>
    apiClient.request<{ id: string; name: string; email: string; verificationToken?: string }>(
      '/api/auth/register',
      { method: 'POST', body: JSON.stringify({ name, email, password }) }
    ),
  logout: () => apiClient.request('/api/auth/logout', { method: 'POST' }),
  setup2FA: () =>
    apiClient.request<{ secret: string; otpauthUrl: string }>('/api/auth/2fa/setup', {
      method: 'POST',
    }),
  verify2FA: (code: string) =>
    apiClient.request<{ twoFactorEnabled: boolean }>('/api/auth/2fa/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  requestPasswordReset: (email: string) =>
    apiClient.request<{ sent: boolean; resetToken?: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  resetPassword: (token: string, newPassword: string) =>
    apiClient.request<{ reset: boolean }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    }),
  verifyEmail: (token: string) =>
    apiClient.request<{ verified: boolean }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  me: () =>
    apiClient.request<{
      id: string
      name: string
      email: string
      role: 'ADMIN' | 'USER' | 'VIEWER'
      emailVerified: boolean
      twoFactorEnabled: boolean
      storageQuotaBytes: string
      storageUsedBytes: string
      aiConsentGranted: boolean
    }>('/api/auth/me'),
}

export const usersApi = {
  list: () => apiClient.request<any[]>('/api/users'),
  updateProfile: (payload: { name?: string; aiConsentGranted?: boolean }) =>
    apiClient.request('/api/users/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  adminUpdate: (id: string, payload: { role?: string; storageQuotaBytes?: number; isActive?: boolean }) =>
    apiClient.request(`/api/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
}

export const filesApi = {
  list: (params?: { trashed?: boolean; favorite?: boolean; folderId?: string }) =>
    apiClient.request<any[]>('/api/files', { params }),
  uploadFile: (formData: FormData) =>
    apiClient.request<any>('/api/files/upload', {
      method: 'POST',
      body: formData,
    }),
  download: (id: string) => apiClient.downloadBlob(`/api/files/${id}/download`),
  preview: (id: string) =>
    apiClient.request<{ id: string; name: string; mimeType: string; textPreview: string | null; sizeBytes: string }>(
      `/api/files/${id}/preview`
    ),
  update: (id: string, payload: { name?: string; favorite?: boolean; folderId?: string | null }) =>
    apiClient.request(`/api/files/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  remove: (id: string, permanent = false) =>
    apiClient.request(`/api/files/${id}`, {
      method: 'DELETE',
      params: { permanent },
    }),
  restore: (id: string) => apiClient.request(`/api/files/${id}/restore`, { method: 'POST' }),
  chunks: (id: string) => apiClient.request<any[]>(`/api/files/${id}/chunks`),
  versions: (id: string) => apiClient.request<any[]>(`/api/files/${id}/versions`),
  restoreVersion: (id: string, versionId: string) =>
    apiClient.request(`/api/files/${id}/versions/${versionId}/restore`, { method: 'POST' }),
  share: (id: string, payload: { permission: string; password?: string; expiresInHours?: number }) =>
    apiClient.request<{ shareId: string; shareUrl: string; token: string; permission: string; expiresAt: string | null }>(
      `/api/files/${id}/share`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
}

export const foldersApi = {
  list: () => apiClient.request<any[]>('/api/folders'),
  create: (name: string, parentId: string | null) =>
    apiClient.request<any>('/api/folders', {
      method: 'POST',
      body: JSON.stringify({ name, parentId }),
    }),
  rename: (id: string, name: string) =>
    apiClient.request(`/api/folders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  remove: (id: string) => apiClient.request(`/api/folders/${id}`, { method: 'DELETE' }),
}

export const nodesApi = {
  list: () => apiClient.request<any[]>('/api/nodes'),
  get: (id: string) => apiClient.request<any>(`/api/nodes/${id}`),
  metrics: (id: string) => apiClient.request<any[]>(`/api/nodes/${id}/metrics`),
  chunks: (id: string) => apiClient.request<any[]>(`/api/nodes/${id}/chunks`),
  drain: (id: string) => apiClient.request(`/api/nodes/${id}/drain`, { method: 'POST' }),
  rebalance: (id: string) => apiClient.request(`/api/nodes/${id}/rebalance`, { method: 'POST' }),
  remove: (id: string) => apiClient.request(`/api/nodes/${id}`, { method: 'DELETE' }),
  topology: () => apiClient.request<{ coordinator: any; storageNodes: any[] }>('/api/network/topology'),
  hashRing: () => apiClient.request<any>('/api/network/hash-ring'),
}

export const replicationApi = {
  status: () => apiClient.request<any>('/api/replication/status'),
  jobs: () => apiClient.request<any[]>('/api/replication/jobs'),
  repair: (nodeId: string) =>
    apiClient.request('/api/replication/repair', {
      method: 'POST',
      body: JSON.stringify({ nodeId }),
    }),
  policies: () => apiClient.request<any[]>('/api/replication/policies'),
  updatePolicy: (id: string, replicationFactor: number, autoHeal: boolean) =>
    apiClient.request('/api/replication/policies', {
      method: 'PATCH',
      body: JSON.stringify({ id, replicationFactor, autoHeal }),
    }),
}

export const recoveryApi = {
  status: () => apiClient.request<any>('/api/recovery/status'),
  events: () => apiClient.request<any[]>('/api/recovery/events'),
  trigger: (nodeId: string) =>
    apiClient.request('/api/recovery/trigger', {
      method: 'POST',
      body: JSON.stringify({ nodeId }),
    }),
  simulate: (nodeId: string, mode: 'disconnect' | 'corruption' | 'restore') =>
    apiClient.request<any>('/api/recovery/simulations', {
      method: 'POST',
      body: JSON.stringify({ nodeId, mode }),
    }),
}

export const optimizationApi = {
  overview: () => apiClient.request<any>('/api/optimization/overview'),
  deduplication: () => apiClient.request<any[]>('/api/optimization/deduplication'),
  compression: () => apiClient.request<any[]>('/api/optimization/compression'),
  tiers: () => apiClient.request<any>('/api/optimization/tiers'),
  scan: () => apiClient.request('/api/optimization/scan', { method: 'POST' }),
  migrate: () => apiClient.request('/api/optimization/migrate', { method: 'POST' }),
  rebalance: () => apiClient.request('/api/optimization/rebalance', { method: 'POST' }),
}

export const analyticsApi = {
  dashboard: () => apiClient.request<any>('/api/analytics/dashboard'),
  storage: () => apiClient.request<any[]>('/api/analytics/storage'),
  network: () => apiClient.request<any[]>('/api/analytics/network'),
  performance: () => apiClient.request<any[]>('/api/analytics/performance'),
  loadBalancing: () => apiClient.request<any>('/api/analytics/load-balancing'),
  setLoadBalancingAlgorithm: (algorithm: string) =>
    apiClient.request('/api/analytics/load-balancing', {
      method: 'PATCH',
      body: JSON.stringify({ algorithm }),
    }),
  forecast: () => apiClient.request<any>('/api/analytics/forecast'),
}

export const securityApi = {
  overview: () => apiClient.request<any>('/api/security/overview'),
  events: () => apiClient.request<any[]>('/api/security/events'),
  updateEvent: (id: string, status: string) =>
    apiClient.request(`/api/security/events/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  scanFile: (fileId: string) => apiClient.request(`/api/security/scan/${fileId}`, { method: 'POST' }),
  sessions: () => apiClient.request<any[]>('/api/security/sessions'),
  revokeSession: (id: string) => apiClient.request(`/api/security/sessions/${id}`, { method: 'DELETE' }),
  logs: (page = 1, limit = 25) =>
    apiClient.request<{ items: any[]; total: number; page: number; limit: number }>('/api/audit-logs', {
      params: { page, limit },
    }),
}

export const backupsApi = {
  snapshots: () => apiClient.request<any[]>('/api/backups'),
  create: (backupType: 'FULL' | 'INCREMENTAL') =>
    apiClient.request('/api/backups', {
      method: 'POST',
      body: JSON.stringify({ backupType }),
    }),
  verify: (id: string) => apiClient.request(`/api/backups/${id}/verify`, { method: 'POST' }),
  restore: (id: string) => apiClient.request(`/api/backups/${id}/restore`, { method: 'POST' }),
}

export const searchApi = {
  semantic: (query: string) =>
    apiClient.request<{ query: string; results: any[] }>('/api/search/semantic', {
      method: 'POST',
      body: JSON.stringify({ query }),
    }),
}

export const aiApi = {
  summarize: (fileId: string) =>
    apiClient.request<any>('/api/ai/summarize', {
      method: 'POST',
      body: JSON.stringify({ fileId }),
    }),
  extractText: (fileId: string) =>
    apiClient.request<any>('/api/ai/extract-text', {
      method: 'POST',
      body: JSON.stringify({ fileId }),
    }),
  classify: (text: string, fileName?: string) =>
    apiClient.request<any>('/api/ai/classify', {
      method: 'POST',
      body: JSON.stringify({ text, fileName }),
    }),
  chat: (prompt: string, fileId?: string) =>
    apiClient.request<{ conversationId: string; answer: string; sources: string[]; tokensUsed?: number }>(
      '/api/ai/chat',
      { method: 'POST', body: JSON.stringify({ prompt, fileId }) }
    ),
  conversations: () => apiClient.request<any[]>('/api/ai/conversations'),
  insights: () => apiClient.request<any[]>('/api/ai/insights'),
}

export const notificationsApi = {
  list: () => apiClient.request<any[]>('/api/notifications'),
  markRead: (id: string) => apiClient.request(`/api/notifications/${id}/read`, { method: 'PATCH' }),
  readAll: () => apiClient.request('/api/notifications/read-all', { method: 'POST' }),
}
