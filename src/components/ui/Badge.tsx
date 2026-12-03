import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]',
  {
    variants: {
      variant: {
        default:
          'bg-sky-500/12 text-[#0284C7] dark:text-sky-300 border border-sky-400/30',
        secondary:
          'bg-[#EDF4FC]/85 dark:bg-slate-800/75 text-[#475569] dark:text-[#94A3B8] border border-white/80 dark:border-slate-700/50',
        success:
          'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-400/30',
        warning:
          'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-400/30',
        destructive:
          'bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-400/30',
        info:
          'bg-sky-400/15 text-sky-700 dark:text-sky-300 border border-sky-300/40',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
