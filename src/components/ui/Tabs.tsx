import { cn } from '@/lib/utils'

interface TabsProps<T extends string> {
  tabs: { id: T; label: string; count?: number }[]
  activeTab: T
  onChange: (id: T) => void
  className?: string
}

export function Tabs<T extends string>({ tabs, activeTab, onChange, className }: TabsProps<T>) {
  return (
    <div
      className={cn(
        'inline-flex flex-wrap items-center gap-1 rounded-2xl synapse-surface p-1.5',
        className
      )}
    >
      {tabs.map((tab) => {
        const active = tab.id === activeTab
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all',
              active
                ? 'bg-white/95 dark:bg-slate-800 text-[#0284C7] dark:text-sky-300 shadow-neu-raised dark:shadow-neu-raised-dark'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]'
            )}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.2 text-[10px]',
                  active
                    ? 'bg-sky-500/15 text-[#0284C7] dark:text-sky-300'
                    : 'bg-slate-200/70 dark:bg-slate-700 text-[#64748B] dark:text-[#94A3B8]'
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
