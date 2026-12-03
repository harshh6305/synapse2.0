import * as React from 'react'
import { cn } from '@/lib/utils'

interface SynapseLogoProps {
  className?: string
  showWordmark?: boolean
  collapsed?: boolean
}

export function SynapseLogo({ className, showWordmark = true, collapsed = false }: SynapseLogoProps) {
  return (
    <div className={cn('flex items-center gap-3 select-none', className)}>
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 via-[#0EA5E9] to-[#0284C7] shadow-[0_8px_18px_-4px_rgba(14,165,233,0.55),inset_0_1px_0_rgba(255,255,255,0.65)] shrink-0">
        <svg
          width="24"
          height="24"
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="Synapse Logo"
        >
          <path
            d="M18 7L8.5 13M18 7L27.5 13M8.5 13L18 18M27.5 13L18 18M8.5 13V23M27.5 13V23M8.5 23L18 29M27.5 23L18 29M18 18V29"
            stroke="#E0F2FE"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <circle cx="18" cy="7" r="2.4" fill="#FFFFFF" />
          <circle cx="8.5" cy="13" r="2.2" fill="#FFFFFF" />
          <circle cx="27.5" cy="13" r="2.2" fill="#FFFFFF" />
          <circle cx="8.5" cy="23" r="2.2" fill="#FFFFFF" />
          <circle cx="27.5" cy="23" r="2.2" fill="#FFFFFF" />
          <circle cx="18" cy="29" r="2.4" fill="#FFFFFF" />
          <circle cx="18" cy="18" r="3.4" fill="#FFFFFF" />
          <circle cx="18" cy="18" r="1.4" fill="#0EA5E9" />
        </svg>
      </div>
      {showWordmark && !collapsed && (
        <div className="flex flex-col leading-none">
          <span className="text-[15px] font-extrabold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            SYNAPSE
          </span>
          <span className="mt-0.5 text-[10px] font-semibold tracking-wider uppercase text-[#0284C7] dark:text-sky-400">
            Neural Cloud OS
          </span>
        </div>
      )}
    </div>
  )
}

interface ErrorBoundaryState {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center p-8 text-center">
          <div className="synapse-card max-w-md p-6">
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-[#F1F5F9]">
              Something went wrong
            </h2>
            <p className="mt-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
              {this.state.error?.message || 'An unexpected UI rendering error occurred.'}
            </p>
            <button
              onClick={() => this.setState({ hasError: false, error: null })}
              className="mt-4 rounded-xl bg-gradient-to-r from-sky-400 to-[#0284C7] px-4 py-2 text-xs font-semibold text-white shadow-md"
            >
              Recover View
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
