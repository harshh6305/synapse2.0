import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Bot,
  Check,
  Copy,
  Download,
  FileSearch,
  FileText,
  FolderOpen,
  GitCompare,
  RefreshCw,
  ScanText,
  Send,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react'
import { useSynapseStore } from '@/store/useSynapseStore'
import { aiApi, filesApi } from '@/services/api/endpoints'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { formatBytes } from '@/lib/utils'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: string[]
  timestamp: string
}

const SUGGESTED_QUESTIONS = [
  'Summarize the key points in this document.',
  'Extract key technical parameters and metrics.',
  'Classify this document and suggest tags.',
]

export default function AiAssistantPage() {
  const navigate = useNavigate()
  const { files, aiConsentGranted, addToast } = useSynapseStore()
  const docs = files.filter((f) => !f.isFolder && !f.trashed)

  const [selectedDocId, setSelectedDocId] = React.useState(docs[0]?.id || '')
  const [compareDocId, setCompareDocId] = React.useState(docs[1]?.id || '')
  const [compareMode, setCompareMode] = React.useState(false)
  const [ocrResult, setOcrResult] = React.useState<string | null>(null)
  const [docPreviewText, setDocPreviewText] = React.useState<string>('')
  const [generatedTags, setGeneratedTags] = React.useState<string[]>([])
  const [input, setInput] = React.useState('')
  const [sending, setSending] = React.useState(false)
  const [busyTool, setBusyTool] = React.useState<'summarize' | 'ocr' | 'tag' | null>(null)
  const [copiedId, setCopiedId] = React.useState<string | null>(null)
  const [messages, setMessages] = React.useState<ChatMessage[]>([])

  React.useEffect(() => {
    if (!selectedDocId && docs.length > 0) {
      setSelectedDocId(docs[0].id)
    }
    if (!compareDocId && docs.length > 1) {
      setCompareDocId(docs[1].id)
    }
  }, [docs, selectedDocId, compareDocId])

  const conversationsQuery = useQuery({
    queryKey: ['ai-conversations'],
    queryFn: () => aiApi.conversations(),
  })

  React.useEffect(() => {
    const history = (
      conversationsQuery.data as {
        conversations?: Array<{ id: string; prompt?: string; response?: string; createdAt?: string }>
      } | undefined
    )?.conversations
    if (history && history.length > 0 && messages.length === 0) {
      const hydrated: ChatMessage[] = []
      history.slice(0, 10).reverse().forEach((c) => {
        const ts = c.createdAt
          ? new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : ''
        if (c.prompt) {
          hydrated.push({ id: `${c.id}-u`, role: 'user', content: c.prompt, timestamp: ts })
        }
        if (c.response) {
          hydrated.push({ id: `${c.id}-a`, role: 'assistant', content: c.response, timestamp: ts })
        }
      })
      setMessages(hydrated)
    }
  }, [conversationsQuery.data, messages.length])

  React.useEffect(() => {
    let active = true
    if (!selectedDocId) {
      setDocPreviewText('')
      return
    }
    filesApi
      .preview(selectedDocId)
      .then((res) => {
        if (!active) return
        const payload = res as { text?: string; preview?: string; summary?: string }
        setDocPreviewText(payload.text || payload.preview || payload.summary || '')
      })
      .catch(() => {
        if (active) setDocPreviewText('')
      })
    return () => {
      active = false
    }
  }, [selectedDocId])

  const selectedDoc = docs.find((d) => d.id === selectedDocId)
  const compareDoc = docs.find((d) => d.id === compareDocId)

  const sendPrompt = async (promptText: string) => {
    if (!promptText.trim() || sending) return
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    const finalPrompt =
      compareMode && compareDoc && selectedDoc
        ? `Compare "${selectedDoc.name}" and "${compareDoc.name}": ${promptText}`
        : promptText

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', content: finalPrompt, timestamp: nowLabel },
    ])
    setInput('')
    setSending(true)

    try {
      const res = (await aiApi.chat(finalPrompt, selectedDocId || undefined)) as {
        answer?: string
        reply?: string
        response?: string
        sources?: string[]
      }
      const replyText = res.answer || res.reply || res.response || 'No response generated.'
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: replyText,
          sources: res.sources || (selectedDoc ? [selectedDoc.name] : undefined),
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ])
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI request failed'
      addToast({ title: 'AI request failed', description: msg, type: 'error' })
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: `Error: ${msg}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ])
    } finally {
      setSending(false)
    }
  }

  const runSummarize = async () => {
    if (!selectedDocId) return
    setBusyTool('summarize')
    try {
      const res = (await aiApi.summarize(selectedDocId)) as { summary?: string }
      const summary = res.summary || 'No summary returned.'
      setMessages((prev) => [
        ...prev,
        {
          id: `s-${Date.now()}`,
          role: 'assistant',
          content: summary,
          sources: selectedDoc ? [selectedDoc.name] : undefined,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ])
      addToast({ title: 'Summary generated', type: 'success' })
    } catch (err) {
      addToast({
        title: 'Summarization failed',
        description: err instanceof Error ? err.message : 'Unable to summarize file',
        type: 'error',
      })
    } finally {
      setBusyTool(null)
    }
  }

  const runOcr = async () => {
    if (!selectedDocId) return
    setBusyTool('ocr')
    try {
      const res = (await aiApi.extractText(selectedDocId)) as { text?: string; extractedText?: string }
      setOcrResult(res.text || res.extractedText || 'No text extracted from document.')
      addToast({ title: 'OCR text extraction complete', type: 'success' })
    } catch (err) {
      addToast({
        title: 'OCR extraction failed',
        description: err instanceof Error ? err.message : 'Unable to extract text',
        type: 'error',
      })
    } finally {
      setBusyTool(null)
    }
  }

  const runTagGeneration = async () => {
    if (!selectedDoc) return
    setBusyTool('tag')
    try {
      const text = ocrResult || docPreviewText || selectedDoc.aiSummary || selectedDoc.name
      const res = (await aiApi.classify(text, selectedDoc.name)) as {
        tags?: string[]
        category?: string
      }
      const nextTags = Array.from(
        new Set([...(res.tags || []), ...(res.category ? [res.category] : [])])
      )
      setGeneratedTags(nextTags)
      addToast({ title: 'Document classified via AI service', type: 'success' })
    } catch (err) {
      addToast({
        title: 'Classification failed',
        description: err instanceof Error ? err.message : 'Unable to classify document',
        type: 'error',
      })
    } finally {
      setBusyTool(null)
    }
  }

  const exportSummary = () => {
    if (messages.length === 0) return
    const content = messages.map((m) => `[${m.role.toUpperCase()}] ${m.content}`).join('\n\n')
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `synapse-ai-chat-${Date.now()}.txt`
    a.click()
    URL.revokeObjectURL(url)
    addToast({ title: 'Exported conversation transcript', type: 'success' })
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
              AI Assistant & Document Intelligence
            </h1>
            <Badge variant={aiConsentGranted ? 'success' : 'warning'}>
              {aiConsentGranted ? 'AI Enabled' : 'Consent Required'}
            </Badge>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
            Chat with documents, run Tesseract OCR, summarize, and classify files via the FastAPI AI service & backend proxy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={compareMode ? 'default' : 'outline'}
            size="sm"
            disabled={docs.length < 2}
            onClick={() => setCompareMode((v) => !v)}
          >
            <GitCompare className="h-3.5 w-3.5" />
            {compareMode ? 'Compare Mode ON' : 'Compare Documents'}
          </Button>
          <Button variant="outline" size="sm" disabled={messages.length === 0} onClick={exportSummary}>
            <Download className="h-3.5 w-3.5 text-[#0EA5E9]" />
            Export Chat
          </Button>
        </div>
      </div>

      {!aiConsentGranted && (
        <div className="rounded-2xl border border-amber-400/50 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              AI document processing consent is disabled on your account. Enable it in Settings before running AI summarization or chat.
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={() => navigate('/settings')}>
            Open Settings
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-5 flex flex-col">
          <CardHeader className="border-b border-slate-200/60 dark:border-slate-700/50 pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#0EA5E9]" />
                Document Workspace
              </CardTitle>
              {selectedDoc && <Badge variant="info">{selectedDoc.category}</Badge>}
            </div>
            {docs.length === 0 ? (
              <p className="text-xs text-[#64748B] pt-2">
                Upload a document in File Manager to inspect it with AI.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                <select
                  value={selectedDocId}
                  onChange={(e) => {
                    setSelectedDocId(e.target.value)
                    setOcrResult(null)
                    setGeneratedTags([])
                  }}
                  className="synapse-select h-9 w-full px-3 text-xs font-semibold"
                >
                  {docs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({formatBytes(d.sizeBytes)})
                    </option>
                  ))}
                </select>
                {compareMode && (
                  <select
                    value={compareDocId}
                    onChange={(e) => setCompareDocId(e.target.value)}
                    className="synapse-select h-9 w-full px-3 text-xs font-semibold border-sky-400/50"
                  >
                    {docs.map((d) => (
                      <option key={d.id} value={d.id}>
                        Compare with: {d.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </CardHeader>

          <CardContent className="p-4 space-y-4 flex-1">
            {docs.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#64748B] space-y-2">
                <FolderOpen className="h-8 w-8 mx-auto text-slate-400" />
                <p>No files uploaded yet.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyTool !== null || !selectedDocId}
                    onClick={() => void runSummarize()}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#0EA5E9]" />
                    {busyTool === 'summarize' ? 'Summarizing...' : 'Summarize'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyTool !== null || !selectedDocId}
                    onClick={() => void runOcr()}
                  >
                    <ScanText className="h-3.5 w-3.5 text-teal-500" />
                    {busyTool === 'ocr' ? 'Extracting...' : 'Extract OCR'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyTool !== null || !selectedDocId}
                    onClick={() => void runTagGeneration()}
                  >
                    <Tag className="h-3.5 w-3.5 text-indigo-500" />
                    {busyTool === 'tag' ? 'Classifying...' : 'Auto-Tag'}
                  </Button>
                </div>

                <div className="synapse-surface p-4 text-xs font-mono leading-relaxed max-h-72 overflow-y-auto scrollbar-thin whitespace-pre-wrap">
                  {ocrResult ||
                    docPreviewText ||
                    selectedDoc?.aiSummary ||
                    'Select an action above or ask the assistant about this file.'}
                </div>

                <div>
                  <p className="text-[11px] font-bold text-[#64748B] mb-1.5">Tags</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(generatedTags.length > 0 ? generatedTags : selectedDoc?.tags || []).length ===
                    0 ? (
                      <span className="text-[11px] text-[#64748B]">No tags assigned yet</span>
                    ) : (
                      (generatedTags.length > 0 ? generatedTags : selectedDoc?.tags || []).map(
                        (t) => (
                          <Badge key={t} variant="secondary">
                            #{t}
                          </Badge>
                        )
                      )
                    )}
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7 flex flex-col h-[620px]">
          <CardHeader className="flex-row items-center justify-between border-b border-slate-200/60 dark:border-slate-700/50 pb-3 space-y-0">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-[#0284C7] text-white shadow-sm">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>Synapse AI Assistant</CardTitle>
                <p className="text-[11px] text-[#64748B]">
                  Live backend AI conversation & document Q&A
                </p>
              </div>
            </div>

            <Button variant="secondary" size="sm" onClick={() => setMessages([])}>
              <Trash2 className="h-3.5 w-3.5" />
              Clear View
            </Button>
          </CardHeader>

          <div className="flex-1 overflow-y-auto scrollbar-thin p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-xs text-[#64748B] px-6">
                <Bot className="h-9 w-9 text-[#0EA5E9] mb-2 opacity-80" />
                <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  Ask a question about your uploaded files
                </p>
                <p className="mt-1">
                  Prompts are routed through `/api/ai/chat` to the Python FastAPI AI service.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-gradient-to-br from-sky-400 to-[#0284C7] text-white shadow-md'
                        : 'synapse-surface text-[#0F172A] dark:text-[#F1F5F9]'
                    }`}
                  >
                    {msg.content}
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-slate-700/50 flex flex-wrap items-center gap-1.5 text-[10px]">
                        <FileSearch className="h-3 w-3 text-[#0EA5E9]" />
                        {msg.sources.map((s) => (
                          <span key={s} className="font-bold text-[#0284C7] dark:text-sky-300">
                            {s}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {msg.role === 'assistant' && msg.content && (
                    <div className="mt-1.5 flex items-center gap-2.5 text-[11px] text-[#64748B]">
                      <span>{msg.timestamp}</span>
                      <button
                        onClick={() => {
                          navigator.clipboard?.writeText(msg.content)
                          setCopiedId(msg.id)
                          setTimeout(() => setCopiedId(null), 1500)
                        }}
                        className="inline-flex items-center gap-1 hover:text-[#0EA5E9]"
                      >
                        {copiedId === msg.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        Copy
                      </button>
                      <button
                        disabled={sending}
                        onClick={() =>
                          void sendPrompt('Regenerate previous analysis with deeper technical detail.')
                        }
                        className="inline-flex items-center gap-1 hover:text-[#0EA5E9]"
                      >
                        <RefreshCw className="h-3 w-3" /> Regenerate
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
            {sending && (
              <div className="text-xs text-[#64748B] italic">Generating response via AI service...</div>
            )}
          </div>

          <div className="border-t border-slate-200/60 dark:border-slate-700/50 p-3.5 space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  disabled={sending}
                  onClick={() => void sendPrompt(q)}
                  className="synapse-neu px-2.5 py-1 text-[11px] font-medium text-[#475569] dark:text-[#94A3B8] hover:text-[#0284C7] dark:hover:text-sky-300"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                void sendPrompt(input)
              }}
              className="flex items-center gap-2"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask a question across your distributed documents..."
                className="synapse-select h-10 flex-1 px-4 text-xs"
              />
              <Button type="submit" disabled={sending || !input.trim()}>
                <Send className="h-3.5 w-3.5" />
                {sending ? 'Sending...' : 'Send'}
              </Button>
            </form>
          </div>
        </Card>
      </div>
    </motion.div>
  )
}
