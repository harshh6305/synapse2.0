export type UserRole = 'admin' | 'user'

export type FileCategory =
  | 'Documents'
  | 'Images'
  | 'Videos'
  | 'Audio'
  | 'Archives'
  | 'Code'
  | 'Other'

export type ReplicationStatus = 'Replicated' | 'Under-Replicated' | 'Syncing' | 'Degraded'
export type SecurityStatus = 'Encrypted' | 'Scanning' | 'Flagged' | 'Verified'
export type StorageTier = 'Hot' | 'Warm' | 'Cold'

export interface FileVersion {
  version: string
  modifiedAt: string
  sizeBytes: number
  modifiedBy: string
  checksum: string
  note: string
}

export interface FileItem {
  id: string
  name: string
  isFolder: boolean
  parentId: string | null
  category: FileCategory
  extension: string
  sizeBytes: number
  owner: string
  createdAt: string
  modifiedAt: string
  sha256: string
  encrypted: boolean
  encryptionAlgorithm: string
  replicationFactor: number
  targetReplicationFactor: number
  replicationStatus: ReplicationStatus
  securityStatus: SecurityStatus
  chunksCount: number
  storageNodes: string[]
  permissions: { user: string; role: 'Owner' | 'Editor' | 'Viewer' }[]
  versions: FileVersion[]
  aiSummary: string
  tags: string[]
  favorite: boolean
  shared: boolean
  trashed: boolean
  tier: StorageTier
  previewContent?: string
}

export type NodeStatus = 'online' | 'degraded' | 'offline' | 'draining'

export interface NodePerformancePoint {
  time: string
  cpu: number
  ram: number
  latencyMs: number
  throughputMbps: number
}

export interface StorageNode {
  id: string
  name: string
  status: NodeStatus
  ip: string
  region: string
  cpuPercent: number
  ramPercent: number
  totalStorageGb: number
  usedStorageGb: number
  storedChunks: number
  latencyMs: number
  uploadSpeedMbps: number
  downloadSpeedMbps: number
  lastHeartbeat: string
  uptime: string
  activeConnections: number
  weight: number
  performanceHistory: NodePerformancePoint[]
}

export interface ChunkBlock {
  id: string
  fileId: string
  fileName: string
  sequence: number
  sizeMb: number
  sha256: string
  primaryNode: string
  replicaNodes: string[]
  integrity: 'verified' | 'corrupted' | 'recovering'
}

export interface SystemActivity {
  id: string
  type: 'upload' | 'node' | 'replication' | 'recovery' | 'security' | 'backup' | 'optimization'
  title: string
  description: string
  timestamp: string
  severity: 'info' | 'success' | 'warning' | 'error'
  actor: string
}

export interface AiInsight {
  id: string
  title: string
  description: string
  severity: 'info' | 'warning' | 'critical'
  category: 'Deduplication' | 'Capacity' | 'Tiering' | 'Replication' | 'Forecast'
  actionLabel: string
  actionRoute: string
}

export interface SecurityEvent {
  id: string
  eventType: string
  timestamp: string
  affectedUser: string
  affectedFile: string
  severity: 'Low' | 'Medium' | 'High' | 'Critical'
  detectionReason: string
  status: 'Open' | 'Investigating' | 'Mitigated' | 'Resolved'
  sourceIp: string
}

export interface BackupSnapshot {
  id: string
  name: string
  type: 'Full' | 'Incremental'
  timestamp: string
  sizeGb: number
  status: 'Completed' | 'In Progress' | 'Failed'
  verified: boolean
  durationSec: number
  filesCount: number
  targetNodes: string[]
}

export interface AuditLogEntry {
  id: string
  user: string
  action: string
  resource: string
  timestamp: string
  ipAddress: string
  device: string
  severity: 'Info' | 'Warning' | 'Critical'
  status: 'Success' | 'Denied' | 'Failed'
}

export interface ReplicationPolicy {
  id: string
  tierName: 'Temporary Data' | 'Standard Data' | 'Frequently Accessed Data' | 'Critical Data'
  description: string
  replicationFactor: number
  erasureCoding: string
  priority: 'Low' | 'Normal' | 'High' | 'Critical'
  autoHeal: boolean
}

export interface UploadTask {
  id: string
  fileName: string
  sizeBytes: number
  progress: number
  status: 'uploading' | 'paused' | 'completed' | 'cancelled'
  targetNode: string
}

export interface AppNotification {
  id: string
  title: string
  message: string
  time: string
  read: boolean
  type: 'info' | 'success' | 'warning' | 'error'
  link?: string
}

export interface ToastItem {
  id: string
  title: string
  description?: string
  type: 'info' | 'success' | 'warning' | 'error'
}
