import * as React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppShell } from '@/components/layout/AppShell'
import { Skeleton } from '@/components/ui/Feedback'
import { synapseWs } from '@/services/websocket'
import { useSynapseStore } from '@/store/useSynapseStore'

const OverviewPage = React.lazy(() => import('@/pages/OverviewPage'))
const FilesPage = React.lazy(() => import('@/pages/FilesPage'))
const NodesPage = React.lazy(() => import('@/pages/NodesPage'))
const NodeDetailPage = React.lazy(() => import('@/pages/NodeDetailPage'))
const TopologyPage = React.lazy(() => import('@/pages/TopologyPage'))
const DistributionPage = React.lazy(() => import('@/pages/DistributionPage'))
const ReplicationPage = React.lazy(() => import('@/pages/ReplicationPage'))
const RecoveryPage = React.lazy(() => import('@/pages/RecoveryPage'))
const LoadBalancingPage = React.lazy(() => import('@/pages/LoadBalancingPage'))
const AiAssistantPage = React.lazy(() => import('@/pages/AiAssistantPage'))
const SearchPage = React.lazy(() => import('@/pages/SearchPage'))
const OptimizationPage = React.lazy(() => import('@/pages/OptimizationPage'))
const AnalyticsPage = React.lazy(() => import('@/pages/AnalyticsPage'))
const SecurityPage = React.lazy(() => import('@/pages/SecurityPage'))
const AccessManagementPage = React.lazy(() => import('@/pages/AccessManagementPage'))
const LogsPage = React.lazy(() => import('@/pages/LogsPage'))
const BackupsPage = React.lazy(() => import('@/pages/BackupsPage'))
const SettingsPage = React.lazy(() => import('@/pages/SettingsPage'))
const HelpPage = React.lazy(() => import('@/pages/HelpPage'))
const AuthPage = React.lazy(() => import('@/pages/AuthPage'))
const NotFoundPage = React.lazy(() => import('@/pages/NotFoundPage'))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      refetchOnWindowFocus: false,
    },
  },
})

function PageSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-28 w-full" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
      <Skeleton className="h-72 w-full" />
    </div>
  )
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { authChecked, authenticated } = useSynapseStore()
  if (!authChecked) {
    return (
      <div className="p-8">
        <PageSkeleton />
      </div>
    )
  }
  if (!authenticated) {
    return <Navigate to="/auth/signin" replace />
  }
  return <>{children}</>
}

export function App() {
  const { authenticated, bootstrapSession, applyNodeHeartbeat, hydrateWorkspace, addToast } =
    useSynapseStore()

  React.useEffect(() => {
    void bootstrapSession()
  }, [bootstrapSession])

  React.useEffect(() => {
    if (!authenticated) {
      synapseWs.disconnect()
      return
    }
    synapseWs.connect()
    const unsub = synapseWs.subscribe((msg) => {
      if (msg.type === 'node:heartbeat') {
        applyNodeHeartbeat(
          msg.payload as {
            nodeId: string
            status: string
            cpuUsage: number
            memoryUsage: number
            latencyMs: number
          }
        )
      } else if (
        msg.type === 'node:online' ||
        msg.type === 'node:offline' ||
        msg.type === 'recovery:completed' ||
        msg.type === 'backup:completed'
      ) {
        void hydrateWorkspace()
      } else if (msg.type === 'security:alert') {
        addToast({ title: 'Security Alert', description: 'New security event recorded.', type: 'warning' })
        void hydrateWorkspace()
      }
    })
    return () => {
      unsub()
      synapseWs.disconnect()
    }
  }, [authenticated, applyNodeHeartbeat, hydrateWorkspace, addToast])

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <React.Suspense fallback={<div className="p-6"><PageSkeleton /></div>}>
          <Routes>
            <Route path="/auth/signin" element={<AuthPage mode="signin" />} />
            <Route path="/auth/signup" element={<AuthPage mode="signup" />} />
            <Route path="/auth/forgot-password" element={<AuthPage mode="forgot" />} />
            <Route path="/auth/reset-password" element={<AuthPage mode="reset" />} />
            <Route path="/auth/2fa" element={<AuthPage mode="2fa" />} />
            <Route path="/auth/verify-email" element={<AuthPage mode="verify" />} />

            <Route
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            >
              <Route path="/" element={<OverviewPage />} />
              <Route path="/files" element={<FilesPage mode="all" />} />
              <Route path="/files/shared" element={<FilesPage mode="shared" />} />
              <Route path="/files/recent" element={<FilesPage mode="recent" />} />
              <Route path="/files/favorites" element={<FilesPage mode="favorites" />} />
              <Route path="/files/trash" element={<FilesPage mode="trash" />} />

              <Route path="/nodes" element={<NodesPage />} />
              <Route path="/nodes/:nodeId" element={<NodeDetailPage />} />
              <Route path="/topology" element={<TopologyPage />} />
              <Route path="/distribution" element={<DistributionPage />} />
              <Route path="/replication" element={<ReplicationPage />} />
              <Route path="/recovery" element={<RecoveryPage />} />
              <Route path="/load-balancing" element={<LoadBalancingPage />} />

              <Route path="/ai-assistant" element={<AiAssistantPage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/optimization" element={<OptimizationPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />

              <Route path="/security" element={<SecurityPage />} />
              <Route path="/access" element={<AccessManagementPage />} />
              <Route path="/logs" element={<LogsPage />} />
              <Route path="/backups" element={<BackupsPage />} />

              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/help" element={<HelpPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </React.Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App
