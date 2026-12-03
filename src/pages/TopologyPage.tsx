import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { motion } from 'framer-motion'
import {
  Activity,
  Bot,
  Cpu,
  Database,
  DatabaseBackup,
  Globe,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Server,
  Zap,
} from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { nodesApi } from '@/services/api/endpoints'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'

type TopologyStatus = 'healthy' | 'degraded' | 'offline' | 'processing' | 'inactive'

interface CustomNodeData extends Record<string, unknown> {
  label: string
  subtitle: string
  role: string
  status: TopologyStatus
  latencyText: string
  throughputText: string
  nodeId?: string
}

const STATUS_STYLES: Record<
  TopologyStatus,
  { ring: string; dot: string; badge: string; label: string }
> = {
  healthy: {
    ring: 'border-emerald-400/60 shadow-[0_10px_24px_-8px_rgba(16,185,129,0.28)]',
    dot: 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]',
    badge: 'text-emerald-600 dark:text-emerald-300 bg-emerald-500/12',
    label: 'Healthy',
  },
  degraded: {
    ring: 'border-amber-400/70 shadow-[0_10px_24px_-8px_rgba(245,158,11,0.3)]',
    dot: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.8)]',
    badge: 'text-amber-700 dark:text-amber-300 bg-amber-500/12',
    label: 'Degraded',
  },
  offline: {
    ring: 'border-rose-400/75 shadow-[0_10px_24px_-8px_rgba(239,68,68,0.32)]',
    dot: 'bg-rose-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]',
    badge: 'text-rose-600 dark:text-rose-300 bg-rose-500/12',
    label: 'Offline',
  },
  processing: {
    ring: 'border-sky-400/70 shadow-[0_10px_24px_-8px_rgba(14,165,233,0.32)]',
    dot: 'bg-[#0EA5E9] shadow-[0_0_8px_rgba(14,165,233,0.8)]',
    badge: 'text-[#0284C7] dark:text-sky-300 bg-sky-500/15',
    label: 'Active',
  },
  inactive: {
    ring: 'border-slate-300/80 dark:border-slate-600/60',
    dot: 'bg-slate-400',
    badge: 'text-slate-600 dark:text-slate-300 bg-slate-400/15',
    label: 'Idle',
  },
}

function getRoleIcon(role: string) {
  switch (role) {
    case 'gateway':
      return Globe
    case 'coordinator':
      return Cpu
    case 'metadata':
      return Database
    case 'cache':
      return Zap
    case 'ai':
      return Bot
    case 'backup':
      return DatabaseBackup
    default:
      return Server
  }
}

function SynapseTopologyNode({ data }: NodeProps<Node<CustomNodeData>>) {
  const style = STATUS_STYLES[data.status]
  const Icon = getRoleIcon(data.role)

  return (
    <div
      className={`min-w-[205px] rounded-2xl border-2 bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl px-4 py-3 transition-all ${style.ring}`}
    >
      <Handle type="target" position={Position.Top} className="!h-2.5 !w-2.5 !bg-[#0EA5E9] !border-white" />
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className={`synapse-neu flex h-8 w-8 items-center justify-center ${style.badge}`}>
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">{data.label}</p>
            <p className="text-[10px] text-[#64748B]">{data.subtitle}</p>
          </div>
        </div>
        <span className={`mt-1 h-2.5 w-2.5 rounded-full ${style.dot}`} />
      </div>
      <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/60 flex items-center justify-between text-[10px] text-[#64748B]">
        <span className={`font-bold px-2 py-0.5 rounded-full ${style.badge}`}>{style.label}</span>
        <span className="font-mono font-semibold">
          {data.latencyText} · {data.throughputText}
        </span>
      </div>
      <Handle type="source" position={Position.Bottom} className="!h-2.5 !w-2.5 !bg-[#0EA5E9] !border-white" />
    </div>
  )
}

const nodeTypes = { synapseNode: SynapseTopologyNode }

export default function TopologyPage() {
  const navigate = useNavigate()
  const { nodes: storeNodes, files, backups } = useSynapseStore()
  const [animated, setAnimated] = React.useState(true)
  const [fullscreen, setFullscreen] = React.useState(false)
  const [selectedNode, setSelectedNode] = React.useState<CustomNodeData | null>(null)
  const [selectedEdge, setSelectedEdge] = React.useState<Edge | null>(null)

  const topologyQuery = useQuery({
    queryKey: ['cluster-topology'],
    queryFn: () => nodesApi.topology(),
    refetchInterval: 15000,
  })

  const activeReplicationJobs =
    ((topologyQuery.data as { activeReplicationJobs?: number } | undefined)?.activeReplicationJobs ?? 0)
  const onlineNodeCount = storeNodes.filter((n) => n.status === 'online').length
  const totalChunks = storeNodes.reduce((acc, n) => acc + n.storedChunks, 0)

  const initialNodes: Node<CustomNodeData>[] = React.useMemo(() => {
    const mapStoreStatus = (s: string): TopologyStatus =>
      s === 'online' ? 'healthy' : s === 'degraded' ? 'degraded' : s === 'draining' ? 'processing' : 'offline'

    const storageFlowNodes: Node<CustomNodeData>[] = storeNodes.map((n, idx) => ({
      id: n.id,
      type: 'synapseNode',
      position: { x: 40 + idx * 245, y: 375 },
      data: {
        label: n.name,
        subtitle: n.ip,
        role: 'storage',
        status: mapStoreStatus(n.status),
        latencyText: `${n.latencyMs}ms`,
        throughputText: `${n.storedChunks} chunks`,
        nodeId: n.id,
      },
    }))

    return [
      {
        id: 'api-gateway',
        type: 'synapseNode',
        position: { x: 420, y: 20 },
        data: {
          label: 'API Gateway',
          subtitle: 'Express · JWT & RBAC',
          role: 'gateway',
          status: 'healthy',
          latencyText: 'REST + WS',
          throughputText: `${files.filter((f) => !f.isFolder).length} files`,
        },
      },
      {
        id: 'cache-service',
        type: 'synapseNode',
        position: { x: 100, y: 155 },
        data: {
          label: 'Redis Queue & Cache',
          subtitle: 'BullMQ Workers',
          role: 'cache',
          status: activeReplicationJobs > 0 ? 'processing' : 'healthy',
          latencyText: 'Queue',
          throughputText: `${activeReplicationJobs} active jobs`,
        },
      },
      {
        id: 'coordinator',
        type: 'synapseNode',
        position: { x: 420, y: 180 },
        data: {
          label: 'Storage Coordinator',
          subtitle: 'Consistent Hash Ring',
          role: 'coordinator',
          status: onlineNodeCount > 0 ? 'healthy' : storeNodes.length === 0 ? 'inactive' : 'degraded',
          latencyText: `${onlineNodeCount}/${storeNodes.length} online`,
          throughputText: `${totalChunks} chunks`,
        },
      },
      {
        id: 'ai-service',
        type: 'synapseNode',
        position: { x: 750, y: 155 },
        data: {
          label: 'AI Service (FastAPI)',
          subtitle: 'OCR · Embeddings · Summary',
          role: 'ai',
          status: 'healthy',
          latencyText: 'HTTP',
          throughputText: 'On-Demand',
        },
      },
      {
        id: 'metadata-db',
        type: 'synapseNode',
        position: { x: 130, y: 540 },
        data: {
          label: 'PostgreSQL + pgvector',
          subtitle: 'Prisma Metadata Store',
          role: 'metadata',
          status: 'healthy',
          latencyText: 'ORM',
          throughputText: `${files.length} items`,
        },
      },
      {
        id: 'backup-service',
        type: 'synapseNode',
        position: { x: 730, y: 540 },
        data: {
          label: 'Backup & Snapshot Vault',
          subtitle: 'Manifest Verification',
          role: 'backup',
          status: backups.length > 0 ? 'healthy' : 'inactive',
          latencyText: 'Snapshot',
          throughputText: `${backups.length} snapshots`,
        },
      },
      ...storageFlowNodes,
    ]
  }, [storeNodes, files, backups.length, activeReplicationJobs, onlineNodeCount, totalChunks])

  const initialEdges: Edge[] = React.useMemo(() => {
    const base: Edge[] = [
      {
        id: 'e-gw-coord',
        source: 'api-gateway',
        target: 'coordinator',
        label: 'Chunk Placement',
        animated,
        style: { stroke: '#0EA5E9', strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: '#0EA5E9' },
      },
      {
        id: 'e-gw-cache',
        source: 'api-gateway',
        target: 'cache-service',
        label: 'BullMQ Jobs',
        animated: animated && activeReplicationJobs > 0,
        style: { stroke: '#10B981', strokeWidth: 1.8 },
      },
      {
        id: 'e-gw-ai',
        source: 'api-gateway',
        target: 'ai-service',
        label: 'AI / Search RPC',
        animated,
        style: { stroke: '#0EA5E9', strokeWidth: 1.8 },
      },
      {
        id: 'e-coord-meta',
        source: 'coordinator',
        target: 'metadata-db',
        label: 'Chunk Metadata',
        animated,
        style: { stroke: '#6366F1', strokeWidth: 1.8 },
      },
      {
        id: 'e-coord-backup',
        source: 'coordinator',
        target: 'backup-service',
        label: `${backups.length} Snapshots`,
        animated: false,
        style: { stroke: '#94A3B8', strokeDasharray: '5 5', strokeWidth: 1.6 },
      },
    ]

    const nodeEdges: Edge[] = storeNodes.map((n) => {
      const color =
        n.status === 'offline' ? '#EF4444' : n.status === 'degraded' ? '#F59E0B' : '#10B981'
      return {
        id: `e-coord-${n.id}`,
        source: 'coordinator',
        target: n.id,
        label: n.status === 'offline' ? 'OFFLINE' : `${n.latencyMs} ms · ${n.storedChunks} blk`,
        animated: animated && n.status !== 'offline',
        style: { stroke: color, strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color },
      }
    })

    return [...base, ...nodeEdges]
  }, [storeNodes, animated, activeReplicationJobs, backups.length])

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState(initialNodes)
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState(initialEdges)

  React.useEffect(() => {
    setRfNodes(initialNodes)
  }, [initialNodes, setRfNodes])

  React.useEffect(() => {
    setRfEdges(initialEdges)
  }, [initialEdges, setRfEdges])

  const onConnect = React.useCallback(
    (params: Connection) => setRfEdges((eds) => addEdge({ ...params, animated }, eds)),
    [setRfEdges, animated]
  )

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className={
        fullscreen
          ? 'fixed inset-0 z-50 bg-gradient-to-br from-[#EAF3FC] via-[#F5F9FE] to-[#E6EFFA] dark:from-[#08101C] dark:to-[#0C1628] p-4 flex flex-col gap-3'
          : 'space-y-4'
      }
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
              Interactive Network Topology
            </h1>
            <Badge variant={onlineNodeCount > 0 ? 'success' : 'secondary'}>
              {onlineNodeCount} / {storeNodes.length} Nodes Active
            </Badge>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Live architectural topology graph synchronized with coordinator node heartbeats and queue state.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setAnimated((a) => !a)}>
            {animated ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {animated ? 'Pause Flows' : 'Resume Flows'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setFullscreen((f) => !f)}>
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            {fullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs synapse-card px-4 py-2.5">
        <span className="font-bold text-[#0F172A] dark:text-[#F1F5F9]">Status Legend:</span>
        {(Object.keys(STATUS_STYLES) as TopologyStatus[]).map((key) => (
          <span key={key} className="inline-flex items-center gap-1.5 text-[#475569] dark:text-[#94A3B8] font-medium">
            <span className={`h-2.5 w-2.5 rounded-full ${STATUS_STYLES[key].dot}`} />
            {STATUS_STYLES[key].label}
          </span>
        ))}
      </div>

      <div className={`grid grid-cols-1 lg:grid-cols-12 gap-4 ${fullscreen ? 'flex-1 min-h-0' : ''}`}>
        <div
          className={`lg:col-span-9 synapse-card overflow-hidden ${
            fullscreen ? 'h-full' : 'h-[620px]'
          }`}
        >
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            onNodeClick={(_, node) => {
              setSelectedNode(node.data)
              setSelectedEdge(null)
            }}
            onEdgeClick={(_, edge) => {
              setSelectedEdge(edge)
              setSelectedNode(null)
            }}
            fitView
          >
            <Background gap={22} size={1.2} color="#94A3B8" />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </div>

        <div className="lg:col-span-3 synapse-card p-4 space-y-4 h-fit">
          <div className="flex items-center gap-2 border-b border-slate-200/60 dark:border-slate-700/50 pb-3">
            <Activity className="h-4 w-4 text-[#0EA5E9]" />
            <h2 className="text-sm font-bold">Topology Inspector</h2>
          </div>

          {selectedNode ? (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-sm font-extrabold">{selectedNode.label}</span>
                <Badge
                  variant={
                    selectedNode.status === 'healthy'
                      ? 'success'
                      : selectedNode.status === 'degraded'
                        ? 'warning'
                        : selectedNode.status === 'offline'
                          ? 'destructive'
                          : 'default'
                  }
                >
                  {STATUS_STYLES[selectedNode.status].label}
                </Badge>
              </div>
              <p className="text-[#64748B]">{selectedNode.subtitle}</p>
              <div className="synapse-surface p-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Protocol / Latency</span>
                  <span className="font-bold">{selectedNode.latencyText}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Workload</span>
                  <span className="font-bold">{selectedNode.throughputText}</span>
                </div>
              </div>
              {selectedNode.nodeId && (
                <Button
                  size="sm"
                  className="w-full"
                  onClick={() => navigate(`/nodes/${selectedNode.nodeId}`)}
                >
                  Inspect Storage Node
                </Button>
              )}
            </div>
          ) : selectedEdge ? (
            <div className="space-y-3 text-xs">
              <p className="font-bold text-sm">Link Connection</p>
              <div className="synapse-surface p-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Source</span>
                  <span className="font-mono font-bold">{selectedEdge.source}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Target</span>
                  <span className="font-mono font-bold">{selectedEdge.target}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Traffic</span>
                  <span className="font-bold">{String(selectedEdge.label || 'Active')}</span>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#64748B] leading-relaxed">
              Click any service node or network edge on the graph to inspect real-time coordinator status, chunk counts, and node latency.
            </p>
          )}
        </div>
      </div>
    </motion.div>
  )
}
