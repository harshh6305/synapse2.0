import { cn } from '@/lib/utils'

interface ProgressProps {
  value: number
  className?: string
  indicatorClassName?: string
}

export function Progress({ value, className, indicatorClassName }: ProgressProps) {
  const clamped = Math.min(100, Math.max(0, value))
  return (
    <div
      className={cn(
        'h-2.5 w-full overflow-hidden rounded-full bg-[#E5EEF9] dark:bg-slate-950/80 shadow-neu-inset dark:shadow-neu-inset-dark p-0.5',
        className
      )}
    >
      <div
        className={cn(
          'h-full rounded-full bg-gradient-to-r from-sky-400 via-[#0EA5E9] to-[#0284C7] shadow-[0_0_10px_rgba(14,165,233,0.45)] transition-all duration-500 ease-out',
          indicatorClassName
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-2xl bg-white/50 dark:bg-slate-800/50 backdrop-blur-md border border-white/60 dark:border-slate-700/30',
        className
      )}
    />
  )
}

interface EmptyStateProps {
  icon: React.ReactNode
  title: string
  description: string
  action?: React.ReactNode
  className?: string
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-sky-300/60 dark:border-slate-700/60 bg-white/45 dark:bg-slate-900/45 backdrop-blur-xl px-6 py-12 text-center shadow-glass dark:shadow-glass-dark',
        className
      )}
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl synapse-neu text-[#0EA5E9]">
        {icon}
      </div>
      <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">{title}</h4>
      <p className="mt-1 max-w-sm text-xs text-[#64748B] dark:text-[#94A3B8]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
