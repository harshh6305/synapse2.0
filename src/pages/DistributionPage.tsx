import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import {
  CheckCircle2,
  Cpu,
  FileCode2,
  FolderOpen,
  Hash,
  Layers,
  Play,
  RotateCcw,
  Server,
  ShieldCheck,
} from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { filesApi } from '@/services/api/endpoints'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'

const PIPELINE_STEPS = [
  '1. Original File',
  '2. Chunk Division',
  '3. SHA-256 Checksum',
  '4. Node Selection',
  '5. Chunk Distribution',
  '6. Replica Creation',
  '7. Storage Confirmation',
]

const CHUNK_COLORS = [
  'bg-gradient-to-br from-sky-400 to-[#0284C7]',
  'bg-gradient-to-br from-indigo-400 to-indigo-600',
  'bg-gradient-to-br from-cyan-400 to-teal-600',
  'bg-gradient-to-br from-blue-400 to-blue-600',
  'bg-gradient-to-br from-sky-500 to-indigo-500',
  'bg-gradient-to-br from-teal-400 to-emerald-600',
]

interface ApiReplica {
  id: string
  nodeId: string
  isPrimary: boolean
  verified: boolean
  corrupted: boolean
}

interface ApiChunkMapping {
  id: string
  sequenceIndex: number
  chunkId: string
  chunk?: {
    id: string
    originalSizeBytes: number
    storedSizeBytes: number
    sha256: string
    replicas?: ApiReplica[]
  }
}

interface VisualChunk {
  id: string
  sequence: number
  sizeMb: number
  sha256: string
  primaryNode: string
  replicas: string[]
  integrity: string
  colorClass: string
}

export default function DistributionPage() {
  const { files, nodes } = useSynapseStore()
  const nonFolders = files.filter((f) => !f.isFolder && !f.trashed)

  const [selectedFileId, setSelectedFileId] = React.useState(nonFolders[0]?.id || '')
  const [activeStep, setActiveStep] = React.useState<number>(7)
  const [isAnimating, setIsAnimating] = React.useState(false)
  const [reconstructing, setReconstructing] = React.useState(false)
  const [reconstructedCount, setReconstructedCount] = React.useState(0)
  const [inspectedChunk, setInspectedChunk] = React.useState<VisualChunk | null>(null)

  React.useEffect(() => {
    if (!selectedFileId && nonFolders.length > 0) {
      setSelectedFileId(nonFolders[0].id)
    }
  }, [nonFolders, selectedFileId])

  const chunksQuery = useQuery({
    queryKey: ['file-chunks', selectedFileId],
    queryFn: () => filesApi.chunks(selectedFileId),
    enabled: Boolean(selectedFileId),
  })

  const selectedFile = nonFolders.find((f) => f.id === selectedFileId)

  const realChunks: VisualChunk[] = React.useMemo(() => {
    const raw: ApiChunkMapping[] = Array.isArray(chunksQuery.data)
      ? (chunksQuery.data as ApiChunkMapping[])
      : ((chunksQuery.data as { chunks?: ApiChunkMapping[] } | undefined)?.chunks ?? [])
    return raw.map((m, idx) => {
      const replicas = m.chunk?.replicas ?? []
      const primaryRep = replicas.find((r) => r.isPrimary) || replicas[0]
      const primaryNode = primaryRep?.nodeId || 'Unassigned'
      const replicaNodes = replicas
        .map((r) => r.nodeId)
        .filter((id) => Boolean(id) && id !== primaryNode)
      const allHealthy =
        replicas.length > 0 && replicas.every((r) => r.verified && !r.corrupted)
      const seq = (m.sequenceIndex ?? idx) + 1
      return {
        id: `CHK-${String(seq).padStart(3, '0')}`,
        sequence: seq,
        sizeMb: Number(((m.chunk?.originalSizeBytes ?? 0) / (1024 * 1024)).toFixed(2)),
        sha256: m.chunk?.sha256 || '',
        primaryNode,
        replicas: replicaNodes,
        integrity: allHealthy ? 'Verified' : 'Degraded',
        colorClass: CHUNK_COLORS[idx % CHUNK_COLORS.length],
      }
    })
  }, [chunksQuery.data])

  React.useEffect(() => {
    setInspectedChunk(realChunks[0] || null)
    setReconstructedCount(0)
  }, [realChunks])

  const runDistributionPipeline = () => {
    setIsAnimating(true)
    setActiveStep(1)
    let step = 1
    const timer = window.setInterval(() => {
      step += 1
      setActiveStep(step)
      if (step >= 7) {
        clearInterval(timer)
        setIsAnimating(false)
      }
    }, 450)
  }

  const runReconstruction = () => {
    if (realChunks.length === 0) return
    setReconstructing(true)
    setReconstructedCount(0)
    let count = 0
    const timer = window.setInterval(() => {
      count += 1
      setReconstructedCount(count)
      if (count >= realChunks.length) {
        clearInterval(timer)
        setReconstructing(false)
      }
    }, 300)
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
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
              File Distribution Inspector
            </h1>
            <Badge variant="info">{realChunks.length} Chunks</Badge>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Inspect actual chunk partitions, SHA-256 checksums, and node placements persisted in PostgreSQL & storage nodes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={runDistributionPipeline} disabled={isAnimating || realChunks.length === 0}>
            <Play className="h-3.5 w-3.5" />
            {isAnimating ? 'Inspecting...' : 'Replay Pipeline'}
          </Button>
          <Button
            variant="outline"
            onClick={runReconstruction}
            disabled={reconstructing || realChunks.length === 0}
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#0EA5E9]" />
            {reconstructing ? 'Merging...' : 'Trace Reconstruction'}
          </Button>
        </div>
      </div>

      {nonFolders.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center space-y-2">
            <FolderOpen className="h-10 w-10 text-slate-400 mx-auto" />
            <p className="text-sm font-bold">No uploaded files to inspect</p>
            <p className="text-xs text-[#64748B]">
              Upload a file in the File Manager to see its real chunk partition layout and SHA-256 digests.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardContent className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-end text-xs">
              <div>
                <label className="font-semibold">Select Uploaded File</label>
                <select
                  value={selectedFileId}
                  onChange={(e) => setSelectedFileId(e.target.value)}
                  className="synapse-select mt-1.5 h-9 w-full px-3"
                >
                  {nonFolders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="synapse-surface p-2.5 flex items-center justify-between">
                <span className="font-medium">File Size</span>
                <span className="font-bold">
                  {selectedFile ? `${(selectedFile.sizeBytes / (1024 * 1024)).toFixed(2)} MB` : '0 MB'}
                </span>
              </div>
              <div className="synapse-surface p-2.5 flex items-center justify-between">
                <span className="font-medium">Persisted Layout</span>
                <span className="font-bold text-[#0284C7] dark:text-sky-300">
                  {realChunks.length} Chunks · RF {selectedFile?.replicationFactor ?? 0}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>7-Stage Chunk Distribution Pipeline</CardTitle>
              <CardDescription>Cryptographic partitioning & node placement flow</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                {PIPELINE_STEPS.map((label, idx) => {
                  const stepNum = idx + 1
                  const completed = activeStep >= stepNum
                  const active = activeStep === stepNum && isAnimating
                  return (
                    <div
                      key={label}
                      className={`rounded-2xl border p-3 text-xs transition-all ${
                        active
                          ? 'border-sky-400 bg-sky-500/12 ring-2 ring-sky-400/35'
                          : completed
                            ? 'synapse-neu border-emerald-400/40'
                            : 'synapse-surface opacity-50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-bold text-[#64748B]">STEP {stepNum}</span>
                        {completed && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                      </div>
                      <p className="font-bold text-[#0F172A] dark:text-[#F1F5F9] leading-snug">
                        {label.replace(/^\d+\.\s*/, '')}
                      </p>
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle>Chunk Placement Across Storage Nodes</CardTitle>
                <CardDescription>Click any block to inspect its real SHA-256 digest and replicas</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {nodes.map((node) => {
                    const hosted = realChunks.filter(
                      (c) =>
                        c.primaryNode === node.id ||
                        c.primaryNode === node.name ||
                        c.replicas.includes(node.id) ||
                        c.replicas.includes(node.name)
                    )
                    return (
                      <div key={node.id} className="synapse-surface p-4">
                        <div className="flex items-center justify-between mb-3">
                          <span className="flex items-center gap-2 text-xs font-extrabold">
                            <Server className="h-4 w-4 text-[#0EA5E9]" />
                            {node.name}
                          </span>
                          <Badge variant={node.status === 'offline' ? 'destructive' : 'success'}>
                            {hosted.length} blocks
                          </Badge>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {activeStep >= 5 && hosted.length > 0 ? (
                            hosted.map((chk) => {
                              const isPrimary =
                                chk.primaryNode === node.id || chk.primaryNode === node.name
                              return (
                                <button
                                  key={`${node.id}-${chk.id}`}
                                  onClick={() => setInspectedChunk(chk)}
                                  className={`rounded-xl px-2.5 py-1.5 text-[11px] font-mono font-bold text-white shadow-md transition-transform hover:scale-105 ${
                                    chk.colorClass
                                  } ${
                                    inspectedChunk?.id === chk.id ? 'ring-2 ring-offset-2 ring-sky-400' : ''
                                  } ${!isPrimary ? 'opacity-80' : ''}`}
                                  title={`${chk.id} (${isPrimary ? 'Primary' : 'Replica'})`}
                                >
                                  {chk.id} {isPrimary ? '★' : 'R'}
                                </button>
                              )
                            })
                          ) : (
                            <span className="text-[11px] text-[#64748B]">
                              {realChunks.length === 0 ? 'No chunks for this file' : 'No blocks on this node'}
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="synapse-surface p-4">
                  <div className="flex items-center justify-between text-xs mb-2.5">
                    <span className="font-bold flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5 text-[#0EA5E9]" />
                      File Reconstruction Order
                    </span>
                    <span className="text-[#64748B] font-semibold">
                      {reconstructedCount} / {realChunks.length} chunks verified
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {realChunks.map((chk, idx) => {
                      const merged = idx < reconstructedCount
                      return (
                        <div
                          key={chk.id}
                          className={`h-7 flex-1 min-w-[44px] rounded-xl flex items-center justify-center text-[10px] font-mono font-bold transition-all ${
                            merged
                              ? `${chk.colorClass} text-white shadow-sm`
                              : 'bg-white/60 dark:bg-slate-900/70 text-[#64748B]'
                          }`}
                        >
                          #{chk.sequence}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle>Chunk Inspector</CardTitle>
                <CardDescription>Verified block metadata from coordinator</CardDescription>
              </CardHeader>
              <CardContent>
                {inspectedChunk ? (
                  <div className="space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-extrabold font-mono text-[#0EA5E9]">
                        {inspectedChunk.id}
                      </span>
                      <Badge variant={inspectedChunk.integrity === 'Verified' ? 'success' : 'warning'}>
                        {inspectedChunk.integrity}
                      </Badge>
                    </div>

                    <div className="synapse-surface p-3.5 space-y-2">
                      <div className="flex justify-between">
                        <span className="text-[#64748B] flex items-center gap-1">
                          <FileCode2 className="h-3.5 w-3.5" /> Sequence #
                        </span>
                        <span className="font-bold">
                          {inspectedChunk.sequence} of {realChunks.length}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#64748B] flex items-center gap-1">
                          <Cpu className="h-3.5 w-3.5" /> Chunk Size
                        </span>
                        <span className="font-bold">{inspectedChunk.sizeMb} MB</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#64748B]">Primary Node</span>
                        <span className="font-bold">{inspectedChunk.primaryNode}</span>
                      </div>
                    </div>

                    <div>
                      <p className="text-[#64748B] mb-1 font-semibold flex items-center gap-1">
                        <Hash className="h-3.5 w-3.5" /> SHA-256 Digest
                      </p>
                      <p className="synapse-surface p-2.5 font-mono text-[11px] break-all">
                        {inspectedChunk.sha256}
                      </p>
                    </div>

                    <div>
                      <p className="text-[#64748B] mb-1.5 font-semibold flex items-center gap-1">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Replica Locations
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {inspectedChunk.replicas.length === 0 ? (
                          <span className="text-[11px] text-[#64748B]">None recorded</span>
                        ) : (
                          inspectedChunk.replicas.map((r) => (
                            <Badge key={r} variant="info">
                              {r}
                            </Badge>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[#64748B]">Select a file with stored chunks to inspect block metadata.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </motion.div>
  )
}
