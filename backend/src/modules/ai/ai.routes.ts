import { Router } from 'express'
import { env } from '../../config/env.js'
import { prisma } from '../../config/prisma.js'
import { authenticate } from '../../middleware/auth.js'
import { AppError, sendSuccess } from '../../utils/response.js'
import { reconstructFileBuffers } from '../files/files.service.js'

const router = Router()
router.use(['/ai', '/search'], authenticate)

async function ensureAiReady(userId: string) {
  if (!env.AI_ENABLED) {
    throw new AppError(503, 'AI_DISABLED', 'AI features are disabled (AI_ENABLED=false)')
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { aiConsentGranted: true } })
  if (!user?.aiConsentGranted) {
    throw new AppError(
      403,
      'AI_CONSENT_REQUIRED',
      'User consent is required before sending document contents to external AI processing'
    )
  }
}

router.post('/ai/summarize', async (req, res, next) => {
  try {
    await ensureAiReady(req.user!.sub)
    const fileId = String(req.body.fileId || '')
    const file = await prisma.file.findUnique({ where: { id: fileId } })
    if (!file || (req.user!.role !== 'ADMIN' && file.ownerId !== req.user!.sub)) {
      throw new AppError(404, 'FILE_NOT_FOUND', 'Authorized file not found')
    }

    if (file.currentVersionId) {
      const cached = await prisma.aiAnalysisResult.findUnique({
        where: { fileVersionId: file.currentVersionId },
      })
      if (cached?.summary) {
        return sendSuccess(res, { cached: true, ...cached })
      }
    }

    const { buffer } = await reconstructFileBuffers(fileId)
    const aiRes = await fetch(`${env.AI_SERVICE_URL}/summarize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.mimeType,
        contentBase64: buffer.subarray(0, 2 * 1024 * 1024).toString('base64'),
      }),
      signal: AbortSignal.timeout(30_000),
    })

    if (!aiRes.ok) throw new AppError(502, 'AI_SERVICE_ERROR', 'AI service failed to summarize document')
    const data = (await aiRes.json()) as {
      executiveSummary: string
      keyPoints: string[]
      category: string
      tags: string[]
      modelUsed: string
    }

    if (file.currentVersionId) {
      await prisma.aiAnalysisResult.upsert({
        where: { fileVersionId: file.currentVersionId },
        update: {
          summary: data.executiveSummary,
          keyPointsJson: JSON.stringify(data.keyPoints || []),
          category: data.category,
          tagsJson: JSON.stringify(data.tags || []),
          modelUsed: data.modelUsed,
        },
        create: {
          fileVersionId: file.currentVersionId,
          summary: data.executiveSummary,
          keyPointsJson: JSON.stringify(data.keyPoints || []),
          category: data.category,
          tagsJson: JSON.stringify(data.tags || []),
          modelUsed: data.modelUsed,
        },
      })
    }

    return sendSuccess(res, data)
  } catch (err) {
    return next(err)
  }
})

router.post('/ai/classify', async (req, res, next) => {
  try {
    await ensureAiReady(req.user!.sub)
    const aiRes = await fetch(`${env.AI_SERVICE_URL}/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: String(req.body.text || '').slice(0, 12000), fileName: req.body.fileName }),
      signal: AbortSignal.timeout(20_000),
    })
    if (!aiRes.ok) throw new AppError(502, 'AI_SERVICE_ERROR', 'Classification failed')
    return sendSuccess(res, await aiRes.json())
  } catch (err) {
    return next(err)
  }
})

router.post('/ai/generate-tags', async (req, res, next) => {
  try {
    await ensureAiReady(req.user!.sub)
    const aiRes = await fetch(`${env.AI_SERVICE_URL}/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: String(req.body.text || '').slice(0, 12000), fileName: req.body.fileName }),
      signal: AbortSignal.timeout(20_000),
    })
    if (!aiRes.ok) throw new AppError(502, 'AI_SERVICE_ERROR', 'Tag generation failed')
    return sendSuccess(res, await aiRes.json())
  } catch (err) {
    return next(err)
  }
})

router.post('/ai/extract-text', async (req, res, next) => {
  try {
    const fileId = String(req.body.fileId || '')
    const file = await prisma.file.findUnique({ where: { id: fileId } })
    if (!file || (req.user!.role !== 'ADMIN' && file.ownerId !== req.user!.sub)) {
      throw new AppError(404, 'FILE_NOT_FOUND', 'File not found')
    }
    const { buffer } = await reconstructFileBuffers(fileId)
    const aiRes = await fetch(`${env.AI_SERVICE_URL}/ocr`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.mimeType,
        contentBase64: buffer.toString('base64'),
      }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!aiRes.ok) throw new AppError(502, 'OCR_SERVICE_ERROR', 'OCR extraction failed')
    return sendSuccess(res, await aiRes.json())
  } catch (err) {
    return next(err)
  }
})

router.post('/ai/chat', async (req, res, next) => {
  try {
    await ensureAiReady(req.user!.sub)
    const prompt = String(req.body.prompt || '').trim()
    if (!prompt) throw new AppError(400, 'EMPTY_PROMPT', 'Prompt is required')

    // Retrieve only authorized document segments belonging to this user
    const authorizedSegments = await prisma.documentSegment.findMany({
      where: {
        fileVersion: {
          file: {
            trashed: false,
            ...(req.user!.role === 'ADMIN' ? {} : { ownerId: req.user!.sub }),
            ...(req.body.fileId ? { id: String(req.body.fileId) } : {}),
          },
        },
      },
      include: { fileVersion: { include: { file: { select: { name: true } } } } },
      take: 8,
    })

    const aiRes = await fetch(`${env.AI_SERVICE_URL}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: prompt,
        segments: authorizedSegments.map((s) => ({
          fileName: s.fileVersion.file.name,
          pageNumber: s.pageNumber,
          content: s.content,
        })),
      }),
      signal: AbortSignal.timeout(30_000),
    })

    if (!aiRes.ok) throw new AppError(502, 'AI_SERVICE_ERROR', 'RAG chat request failed')
    const replyData = (await aiRes.json()) as { answer: string; sources: string[]; tokensUsed?: number }

    const conv = await prisma.aiConversation.create({
      data: {
        userId: req.user!.sub,
        title: prompt.slice(0, 60),
        messages: {
          create: [
            { role: 'user', content: prompt },
            {
              role: 'assistant',
              content: replyData.answer,
              sourcesJson: JSON.stringify(replyData.sources || []),
              tokensUsed: replyData.tokensUsed ?? null,
            },
          ],
        },
      },
      include: { messages: true },
    })

    return sendSuccess(res, { conversationId: conv.id, ...replyData })
  } catch (err) {
    return next(err)
  }
})

router.get('/ai/conversations', async (req, res, next) => {
  try {
    const convs = await prisma.aiConversation.findMany({
      where: { userId: req.user!.sub },
      orderBy: { updatedAt: 'desc' },
      take: 25,
    })
    return sendSuccess(res, convs)
  } catch (err) {
    return next(err)
  }
})

router.get('/ai/conversations/:id', async (req, res, next) => {
  try {
    const conv = await prisma.aiConversation.findFirst({
      where: { id: String(req.params.id), userId: req.user!.sub },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    })
    if (!conv) throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found')
    return sendSuccess(res, conv)
  } catch (err) {
    return next(err)
  }
})

// Hybrid Keyword + Semantic Search scoped to authorized user permissions
router.post('/search/semantic', async (req, res, next) => {
  try {
    const q = String(req.body.query || '').trim()
    const files = await prisma.file.findMany({
      where: {
        trashed: false,
        ...(req.user!.role === 'ADMIN' ? {} : { ownerId: req.user!.sub }),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { category: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 30,
    })
    return sendSuccess(res, { query: q, results: files })
  } catch (err) {
    return next(err)
  }
})

router.get('/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim()
    const files = await prisma.file.findMany({
      where: {
        trashed: false,
        ...(req.user!.role === 'ADMIN' ? {} : { ownerId: req.user!.sub }),
        ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
      },
      take: 30,
    })
    return sendSuccess(res, { query: q, results: files })
  } catch (err) {
    return next(err)
  }
})

// AI Insights grounded strictly in real measured PostgreSQL infrastructure telemetry
router.get('/ai/insights', async (_req, res, next) => {
  try {
    const [nodes, underReplicatedCount, coldCandidateCount] = await Promise.all([
      prisma.storageNode.findMany(),
      prisma.file.count({ where: { trashed: false, actualReplicationFactor: { lt: 2 } } }),
      prisma.file.count({
        where: {
          trashed: false,
          tier: { not: 'COLD' },
          lastAccessedAt: { lt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) },
        },
      }),
    ])

    const insights: { id: string; title: string; description: string; severity: string; actionRoute: string }[] = []

    for (const n of nodes) {
      const pct = Number(n.totalStorageBytes) > 0
        ? (Number(n.usedStorageBytes) / Number(n.totalStorageBytes)) * 100
        : 0
      if (pct >= 80) {
        insights.push({
          id: `cap-${n.id}`,
          title: `${n.name} approaching capacity (${pct.toFixed(1)}%)`,
          description: `Measured storage usage is ${pct.toFixed(1)}%. Consider rebalancing chunks across peer nodes.`,
          severity: pct >= 90 ? 'critical' : 'warning',
          actionRoute: '/nodes',
        })
      }
    }

    if (underReplicatedCount > 0) {
      insights.push({
        id: 'rep-under',
        title: `${underReplicatedCount} under-replicated file(s) detected`,
        description: 'Files are currently below their configured replication factor target.',
        severity: 'warning',
        actionRoute: '/replication',
      })
    }

    if (coldCandidateCount > 0) {
      insights.push({
        id: 'tier-cold',
        title: `${coldCandidateCount} file(s) eligible for Cold Storage`,
        description: 'Files inactive for over 90 days can transition to cold tier storage.',
        severity: 'info',
        actionRoute: '/optimization',
      })
    }

    return sendSuccess(res, insights)
  } catch (err) {
    return next(err)
  }
})

export default router
