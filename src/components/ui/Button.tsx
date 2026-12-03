import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/50 disabled:pointer-events-none disabled:opacity-50 hover:-translate-y-0.5 active:translate-y-0',
  {
    variants: {
      variant: {
        default:
          'bg-gradient-to-br from-sky-400 via-[#0EA5E9] to-[#0284C7] text-white border border-sky-300/60 shadow-[0_8px_20px_-6px_rgba(14,165,233,0.55),inset_0_1px_0_rgba(255,255,255,0.45)] hover:shadow-[0_12px_24px_-6px_rgba(14,165,233,0.65),inset_0_1px_0_rgba(255,255,255,0.6)] active:shadow-[inset_0_2px_6px_rgba(2,132,199,0.5)]',
        secondary:
          'bg-[#EDF4FC]/90 dark:bg-slate-800/80 text-[#0F172A] dark:text-[#F1F5F9] border border-white/80 dark:border-slate-700/50 shadow-neu-raised dark:shadow-neu-raised-dark hover:bg-white dark:hover:bg-slate-800 active:shadow-neu-inset dark:active:shadow-neu-inset-dark',
        outline:
          'bg-white/70 dark:bg-slate-900/65 backdrop-blur-md text-[#0F172A] dark:text-[#F1F5F9] border border-white/85 dark:border-slate-700/50 shadow-neu-raised dark:shadow-neu-raised-dark hover:border-sky-300/70 dark:hover:border-sky-400/30 active:shadow-neu-inset dark:active:shadow-neu-inset-dark',
        ghost:
          'text-[#475569] dark:text-[#94A3B8] hover:bg-white/70 dark:hover:bg-slate-800/70 hover:text-[#0F172A] dark:hover:text-[#F1F5F9] hover:shadow-neu-raised dark:hover:shadow-neu-raised-dark',
        destructive:
          'bg-gradient-to-br from-rose-500 to-red-600 text-white border border-rose-300/40 shadow-[0_8px_18px_-6px_rgba(239,68,68,0.5),inset_0_1px_0_rgba(255,255,255,0.35)] hover:brightness-105',
        success:
          'bg-gradient-to-br from-emerald-400 to-emerald-600 text-white border border-emerald-300/40 shadow-[0_8px_18px_-6px_rgba(16,185,129,0.45),inset_0_1px_0_rgba(255,255,255,0.35)] hover:brightness-105',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-xl px-3 text-xs',
        lg: 'h-10 rounded-xl px-5 text-sm',
        icon: 'h-9 w-9 rounded-xl',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonVariants({ variant, size, className }))} {...props} />
  )
)
Button.displayName = 'Button'
