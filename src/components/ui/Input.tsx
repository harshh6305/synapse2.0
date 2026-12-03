import * as React from 'react'
import { cn } from '@/lib/utils'

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, type, ...props }, ref) => (
  <input
    type={type}
    ref={ref}
    className={cn(
      'flex h-9 w-full rounded-xl border border-white/80 dark:border-slate-700/40 bg-[#EDF4FC]/85 dark:bg-slate-950/65 px-3.5 py-1.5 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#64748B] dark:placeholder:text-[#94A3B8] shadow-neu-inset dark:shadow-neu-inset-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/45 focus-visible:border-sky-400/60 disabled:cursor-not-allowed disabled:opacity-50 transition-all',
      className
    )}
    {...props}
  />
))
Input.displayName = 'Input'

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex min-h-[84px] w-full rounded-xl border border-white/80 dark:border-slate-700/40 bg-[#EDF4FC]/85 dark:bg-slate-950/65 px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#64748B] shadow-neu-inset dark:shadow-neu-inset-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/45 focus-visible:border-sky-400/60 disabled:cursor-not-allowed disabled:opacity-50 transition-all',
      className
    )}
    {...props}
  />
))
Textarea.displayName = 'Textarea'
