import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { FileText, Search, Sparkles } from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { filesApi, searchApi } from '@/services/api/endpoints'
import { Card, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Modal } from '@/components/ui/Modal'
import { formatBytes, formatDateTime } from '@/lib/utils'
import type { FileItem } from '@/types/synapse'

interface SemanticHit {
  fileId?: string
  id?: string
  name?: string
  score?: number
  similarity?: number
  summary?: string
  category?: string
  snippet?: string
}

export default function SearchPage() {
  const { files } = useSynapseStore()
  const [query, setQuery] = React.useState('')
  const [submittedQuery, setSubmittedQuery] = React.useState('')
  const [mode, setMode] = React.useState<'semantic' | 'keyword'>('semantic')
  const [previewDoc, setPreviewDoc] = React.useState<FileItem | null>(null)
  const [previewText, setPreviewText] = React.useState<string>('')
  const [loadingPreview, setLoadingPreview] = React.useState(false)

  const semanticQuery = useQuery({
    queryKey: ['semantic-search', submittedQuery],
    queryFn: () => searchApi.semantic(submittedQuery),
    enabled: mode === 'semantic' && submittedQuery.trim().length > 0,
  })

  const keywordMatches = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    const activeFiles = files.filter((f) => !f.trashed)
    if (!q) return activeFiles.map((f) => ({ file: f, scorePct: 100 }))
    return activeFiles
      .filter((f) => {
        const corpus = `${f.name} ${f.category} ${f.aiSummary} ${f.tags.join(' ')}`.toLowerCase()
        return corpus.includes(q)
      })
      .map((f) => ({ file: f, scorePct: 100 }))
  }, [files, query])

  const semanticHits = React.useMemo(() => {
    const raw = (semanticQuery.data as { results?: SemanticHit[] } | undefined)?.results ?? []
    return raw
      .map((hit) => {
        const fid = hit.fileId || hit.id || ''
        const file = files.find((f) => f.id === fid)
        if (!file) return null
        const rawScore = hit.similarity ?? hit.score ?? 0
        const scorePct = rawScore <= 1 ? Math.round(rawScore * 100) : Math.round(rawScore)
        return {
          file,
          scorePct,
          snippet: hit.snippet || hit.summary || file.aiSummary,
        }
      })
      .filter((x): x is { file: FileItem; scorePct: number; snippet: string } => Boolean(x))
  }, [semanticQuery.data, files])

  const openPreview = async (file: FileItem) => {
    setPreviewDoc(file)
    setPreviewText('')
    setLoadingPreview(true)
    try {
      const res = (await filesApi.preview(file.id)) as {
        text?: string
        preview?: string
        summary?: string
      }
      setPreviewText(res.text || res.preview || res.summary || 'Binary file — download to view.')
    } catch (err) {
      setPreviewText(err instanceof Error ? err.message : 'Preview unavailable.')
    } finally {
      setLoadingPreview(false)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-6"
    >
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
            Semantic Smart Search
          </h1>
          <Badge variant="info">
            {mode === 'semantic' ? 'pgvector Semantic Index' : 'Exact Metadata Match'}
          </Badge>
        </div>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          Query distributed files using vector embeddings via `/api/search` or exact metadata keyword matching.
        </p>
      </div>

      <Card>
        <CardContent className="p-5 space-y-3.5">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              setSubmittedQuery(query.trim())
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-[#0EA5E9]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by natural language intent or filename..."
                className="synapse-select h-10 w-full pl-10 pr-4 text-sm"
              />
            </div>

            {mode === 'semantic' && (
              <Button type="submit" disabled={!query.trim() || semanticQuery.isFetching}>
                {semanticQuery.isFetching ? 'Searching...' : 'Search'}
              </Button>
            )}

            <div className="inline-flex synapse-surface p-1 gap-1">
              <button
                type="button"
                onClick={() => setMode('semantic')}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                  mode === 'semantic'
                    ? 'bg-gradient-to-r from-sky-400 to-[#0284C7] text-white shadow-sm'
                    : 'text-[#64748B]'
                }`}
              >
                Semantic AI
              </button>
              <button
                type="button"
                onClick={() => setMode('keyword')}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                  mode === 'keyword'
                    ? 'bg-gradient-to-r from-sky-400 to-[#0284C7] text-white shadow-sm'
                    : 'text-[#64748B]'
                }`}
              >
                Keyword Exact
              </button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {mode === 'semantic' ? (
          !submittedQuery ? (
            <Card>
              <CardContent className="py-12 text-center text-xs text-[#64748B]">
                Enter a natural language query and press Search to query indexed vector embeddings.
              </CardContent>
            </Card>
          ) : semanticQuery.isError ? (
            <Card>
              <CardContent className="py-10 text-center text-xs text-rose-600">
                {semanticQuery.error instanceof Error
                  ? semanticQuery.error.message
                  : 'Semantic search request failed.'}
              </CardContent>
            </Card>
          ) : (
            <>
              <p className="text-xs font-semibold text-[#64748B]">
                Found {semanticHits.length} semantic match(es) for "{submittedQuery}"
              </p>
              {semanticHits.map(({ file, scorePct, snippet }) => (
                <Card key={file.id} className="hover:border-sky-300/80 dark:hover:border-sky-400/25">
                  <CardContent className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-2 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <FileText className="h-4 w-4 text-[#0EA5E9]" />
                        <span className="text-sm font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
                          {file.name}
                        </span>
                        <Badge variant="success">{scorePct}% Match</Badge>
                        <Badge variant="secondary">{file.category}</Badge>
                      </div>
                      {snippet && (
                        <p className="text-xs text-[#0F172A] dark:text-[#E2E8F0] flex items-start gap-1.5">
                          <Sparkles className="h-3.5 w-3.5 text-[#0EA5E9] shrink-0 mt-0.5" />
                          {snippet}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64748B]">
                        <span>Size: {formatBytes(file.sizeBytes)}</span>
                        <span>Owner: {file.owner}</span>
                        <span>Modified: {formatDateTime(file.modifiedAt)}</span>
                      </div>
                    </div>
                    <Button variant="secondary" size="sm" onClick={() => void openPreview(file)}>
                      Preview File
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </>
          )
        ) : (
          <>
            <p className="text-xs font-semibold text-[#64748B]">
              Found {keywordMatches.length} matching object(s)
            </p>
            {keywordMatches.map(({ file }) => (
              <Card key={file.id} className="hover:border-sky-300/80 dark:hover:border-sky-400/25">
                <CardContent className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <FileText className="h-4 w-4 text-[#0EA5E9]" />
                      <span className="text-sm font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
                        {file.name}
                      </span>
                      <Badge variant="secondary">{file.category}</Badge>
                    </div>
                    {file.aiSummary && (
                      <p className="text-xs text-[#0F172A] dark:text-[#E2E8F0]">{file.aiSummary}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64748B]">
                      <span>Size: {formatBytes(file.sizeBytes)}</span>
                      <span>Owner: {file.owner}</span>
                      <span>Modified: {formatDateTime(file.modifiedAt)}</span>
                    </div>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => void openPreview(file)}>
                    Preview File
                  </Button>
                </CardContent>
              </Card>
            ))}
          </>
        )}
      </div>

      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.name || ''}
        size="md"
      >
        {previewDoc && (
          <div className="space-y-3 text-xs">
            <pre className="synapse-surface p-4 font-mono whitespace-pre-wrap max-h-80 overflow-y-auto">
              {loadingPreview ? 'Loading preview...' : previewText}
            </pre>
          </div>
        )}
      </Modal>
    </motion.div>
  )
}
