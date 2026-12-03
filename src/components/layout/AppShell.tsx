import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { GlobalOverlays } from './GlobalOverlays'
import { ErrorBoundary } from '@/components/ui/SynapseBrand'

export function AppShell() {
  return (
    <div className="relative flex min-h-screen w-full bg-gradient-to-br from-[#EAF3FC] via-[#F5F9FE] to-[#E6EFFA] dark:from-[#08101C] dark:via-[#0C1628] dark:to-[#0A1322] text-[#0F172A] dark:text-[#F1F5F9]">
      {/* Subtle Ambient Sky-Blue Backdrop Mesh for Glassmorphism Depth */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div className="absolute -top-32 left-1/4 h-[420px] w-[420px] rounded-full bg-sky-300/25 dark:bg-sky-500/10 blur-[110px]" />
        <div className="absolute bottom-0 right-1/5 h-[360px] w-[360px] rounded-full bg-cyan-200/25 dark:bg-cyan-500/10 blur-[110px]" />
        <div className="absolute top-1/2 -left-24 h-[300px] w-[300px] rounded-full bg-blue-200/20 dark:bg-blue-600/10 blur-[100px]" />
      </div>

      <Sidebar />
      <div className="relative z-10 flex flex-1 flex-col min-w-0">
        <Topbar />
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1600px] w-full mx-auto">
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
      <GlobalOverlays />
    </div>
  )
}
