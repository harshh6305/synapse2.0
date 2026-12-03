import { motion } from 'framer-motion'
import { BookOpen, Keyboard, Server, Shield } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'

const API_ENDPOINTS = [
  '/api/auth',
  '/api/users',
  '/api/files',
  '/api/folders',
  '/api/nodes',
  '/api/chunks',
  '/api/replication',
  '/api/recovery',
  '/api/analytics',
  '/api/security',
  '/api/backups',
  '/api/search',
  '/api/ai',
  '/api/notifications',
]

export default function HelpPage() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-6"
    >
      <div>
        <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
          Help & System Documentation
        </h1>
        <p className="text-xs text-[#475569] dark:text-[#94A3B8]">
          SYNAPSE — An AI-Powered, Self-Healing Distributed File Management System with Intelligent Storage Optimization and Fault Tolerance.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#0EA5E9]" />
              Architecture Overview
            </CardTitle>
            <CardDescription>B.Tech Final-Year Capstone Engineering Specification</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed">
            <p>
              <strong className="text-[#0F172A] dark:text-[#F1F5F9]">1. Chunking & Integrity:</strong> Files are segmented into 4 MB content-addressable chunks hashed with SHA-256 and placed across failure-isolated nodes.
            </p>
            <p>
              <strong className="text-[#0F172A] dark:text-[#F1F5F9]">2. Self-Healing Loop:</strong> Heartbeat timeouts trigger automatic replica discovery and reconstruction to maintain replication factor compliance.
            </p>
            <p>
              <strong className="text-[#0F172A] dark:text-[#F1F5F9]">3. Intelligent Optimization:</strong> Deduplication, Zstd compression, and Hot/Warm/Cold tiering reduce raw storage overhead.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Keyboard className="h-4 w-4 text-[#0EA5E9]" />
              Keyboard Shortcuts
            </CardTitle>
            <CardDescription>Power-user navigation bindings</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {[
              { keys: 'Ctrl + K', desc: 'Open Global Command Palette & Intelligent Search' },
              { keys: 'Esc', desc: 'Close active modal, drawer, or command palette' },
              { keys: 'Right-Click', desc: 'Open context menu on any file or folder row' },
            ].map((k) => (
              <div key={k.keys} className="synapse-surface flex items-center justify-between px-3 py-2.5">
                <span>{k.desc}</span>
                <kbd className="synapse-neu px-2 py-0.5 font-mono text-[11px] font-bold">
                  {k.keys}
                </kbd>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="h-4 w-4 text-[#0EA5E9]" />
            Backend REST & WebSocket Contract Readiness
          </CardTitle>
          <CardDescription>
            All 14 REST interfaces are wired directly in `src/services/api/endpoints.ts` with JWT authentication and live Socket.IO telemetry.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {API_ENDPOINTS.map((ep) => (
            <Badge key={ep} variant="info" className="font-mono">
              {ep}
            </Badge>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4 flex items-center gap-3 text-xs text-[#475569] dark:text-[#94A3B8]">
          <Shield className="h-4 w-4 text-emerald-500 shrink-0" />
          <span>
            Note: In Demonstration Mode, encryption, malware scanning, AI inference, and node recovery operate as interactive frontend simulations until connected to live backend microservices.
          </span>
        </CardContent>
      </Card>
    </motion.div>
  )
}
