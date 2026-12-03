import * as React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react'
import { authApi } from '@/services/api/endpoints'
import { useSynapseStore } from '@/store/useSynapseStore'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { SynapseLogo } from '@/components/ui/SynapseBrand'

export type AuthScreenMode =
  | 'signin'
  | 'signup'
  | 'forgot'
  | 'reset'
  | '2fa'
  | 'verify'

export default function AuthPage({ mode = 'signin' }: { mode?: AuthScreenMode }) {
  const navigate = useNavigate()
  const { setAuthSession, hydrateWorkspace, addToast } = useSynapseStore()

  const [email, setEmail] = React.useState('')
  const [name, setName] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [confirmPass, setConfirmPass] = React.useState('')
  const [tokenInput, setTokenInput] = React.useState('')
  const [otp, setOtp] = React.useState('')
  const [showPass, setShowPass] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [infoMsg, setInfoMsg] = React.useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfoMsg(null)

    if (['signin', 'signup', 'forgot'].includes(mode) && !email.includes('@')) {
      setError('Please enter a valid email address.')
      return
    }
    if (['signin', 'signup', 'reset'].includes(mode) && password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    if (mode === 'reset' && password !== confirmPass) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)
    try {
      if (mode === 'signin') {
        const res = await authApi.signIn(email, password, otp || undefined)
        setAuthSession(res.accessToken, res.user)
        await hydrateWorkspace()
        addToast({ title: 'Signed in to Synapse', type: 'success' })
        navigate('/')
      } else if (mode === 'signup') {
        await authApi.register(name, email, password)
        addToast({ title: 'Account created', description: 'Please sign in.', type: 'success' })
        navigate('/auth/signin')
      } else if (mode === 'forgot') {
        await authApi.requestPasswordReset(email)
        setInfoMsg('If an account exists for this email, reset instructions have been processed.')
      } else if (mode === 'reset') {
        await authApi.resetPassword(tokenInput, password)
        addToast({ title: 'Password updated successfully', type: 'success' })
        navigate('/auth/signin')
      } else if (mode === '2fa') {
        await authApi.verify2FA(otp)
        addToast({ title: 'Two-factor authentication verified', type: 'success' })
        navigate('/')
      } else if (mode === 'verify') {
        await authApi.verifyEmail(tokenInput)
        addToast({ title: 'Email verified', type: 'success' })
        navigate('/auth/signin')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication request failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-gradient-to-br from-[#EAF3FC] via-[#F5F9FE] to-[#E6EFFA] dark:from-[#08101C] dark:via-[#0C1628] dark:to-[#0A1322] overflow-hidden">
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        <div className="absolute top-12 left-1/4 h-96 w-96 rounded-full bg-sky-300/30 dark:bg-sky-500/15 blur-[120px]" />
        <div className="absolute bottom-12 right-1/4 h-80 w-80 rounded-full bg-cyan-200/30 dark:bg-cyan-500/15 blur-[120px]" />
      </div>

      <div className="relative z-10 hidden lg:flex flex-col justify-between p-12 bg-slate-900/90 text-white backdrop-blur-2xl border-r border-white/10">
        <div>
          <SynapseLogo className="[&_span]:text-white" />
          <p className="mt-4 text-sm text-sky-300 font-semibold">
            Intelligent Storage. Connected Infrastructure.
          </p>
        </div>

        <div className="my-auto flex flex-col items-center">
          <div className="rounded-3xl border border-sky-300/20 bg-white/5 backdrop-blur-xl p-8 shadow-2xl">
            <svg viewBox="0 0 380 260" className="w-full max-w-md" aria-hidden="true">
              <defs>
                <linearGradient id="authNodeGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="100%" stopColor="#0284C7" />
                </linearGradient>
              </defs>
              <g stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="1.8">
                <line x1="190" y1="130" x2="80" y2="60" />
                <line x1="190" y1="130" x2="300" y2="60" />
                <line x1="190" y1="130" x2="80" y2="200" />
                <line x1="190" y1="130" x2="300" y2="200" />
                <line x1="80" y1="60" x2="300" y2="60" strokeDasharray="4 4" />
                <line x1="80" y1="200" x2="300" y2="200" strokeDasharray="4 4" />
              </g>
              {[
                { x: 80, y: 60, label: 'NODE-01' },
                { x: 300, y: 60, label: 'NODE-02' },
                { x: 80, y: 200, label: 'NODE-03' },
                { x: 300, y: 200, label: 'NODE-04' },
              ].map((n) => (
                <g key={n.label}>
                  <circle cx={n.x} cy={n.y} r="23" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.5" />
                  <text x={n.x} y={n.y + 4} textAnchor="middle" className="fill-white text-[9px] font-mono font-bold">
                    {n.label}
                  </text>
                </g>
              ))}
              <circle cx="190" cy="130" r="34" fill="url(#authNodeGrad)" />
              <text x="190" y="134" textAnchor="middle" className="fill-white text-[10px] font-extrabold">
                SYNAPSE
              </text>
            </svg>
          </div>
          <p className="mt-6 text-center text-xs text-slate-300 max-w-sm leading-relaxed">
            Self-healing distributed file management with SHA-256 chunk integrity, AES-256-GCM encryption, and real-time cluster telemetry.
          </p>
        </div>

        <p className="text-[11px] text-slate-400">
          SYNAPSE — Intelligent Distributed File Management System
        </p>
      </div>

      <div className="relative z-10 flex items-center justify-center p-6 sm:p-12">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="w-full max-w-md synapse-card p-8 space-y-6"
        >
          <div className="lg:hidden">
            <SynapseLogo />
          </div>

          <div>
            <h1 className="text-xl font-extrabold text-[#0F172A] dark:text-[#F1F5F9]">
              {mode === 'signin' && 'Sign in to Synapse'}
              {mode === 'signup' && 'Create Synapse Account'}
              {mode === 'forgot' && 'Forgot Password'}
              {mode === 'reset' && 'Reset Password'}
              {mode === '2fa' && 'Two-Factor Authentication'}
              {mode === 'verify' && 'Verify Your Email'}
            </h1>
            <p className="mt-1 text-xs text-[#64748B]">
              {mode === 'signin' && 'Authenticate with your Synapse account credentials.'}
              {mode === 'signup' && 'Create a new account in the Synapse cluster.'}
              {mode === 'forgot' && 'Enter your email to request a password reset token.'}
              {mode === 'reset' && 'Enter your reset token and new passphrase.'}
              {mode === '2fa' && 'Enter the 6-digit TOTP code from your authenticator app.'}
              {mode === 'verify' && 'Enter your verification token to activate your account.'}
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/12 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}
          {infoMsg && (
            <div className="rounded-xl border border-sky-400/40 bg-sky-500/12 px-3.5 py-2.5 text-xs font-medium text-[#0284C7] dark:text-sky-300">
              {infoMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {mode === 'signup' && (
              <div>
                <label className="font-semibold">Full Name</label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  className="mt-1.5"
                />
              </div>
            )}

            {['signin', 'signup', 'forgot'].includes(mode) && (
              <div>
                <label className="font-semibold">Email Address</label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="mt-1.5"
                />
              </div>
            )}

            {['reset', 'verify'].includes(mode) && (
              <div>
                <label className="font-semibold">Verification / Reset Token</label>
                <Input
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Paste token"
                  className="mt-1.5 font-mono"
                />
              </div>
            )}

            {['signin', 'signup', 'reset'].includes(mode) && (
              <div>
                <label className="font-semibold">Password</label>
                <div className="relative mt-1.5">
                  <Input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-2.5 text-[#64748B]"
                    aria-label="Toggle password visibility"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'reset' && (
              <div>
                <label className="font-semibold">Confirm Password</label>
                <Input
                  type="password"
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  placeholder="Confirm password"
                  className="mt-1.5"
                />
              </div>
            )}

            {(mode === '2fa' || mode === 'signin') && (
              <div>
                <label className="font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#0EA5E9]" />
                  {mode === 'signin' ? '2FA Code (only if enabled)' : '6-Digit TOTP Code'}
                </label>
                <Input
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  maxLength={6}
                  placeholder="000000"
                  className="mt-1.5 font-mono text-center tracking-[0.35em]"
                />
              </div>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'signin' && 'Sign In'}
              {mode === 'signup' && 'Create Account'}
              {mode === 'forgot' && 'Send Reset Request'}
              {mode === 'reset' && 'Update Password'}
              {mode === '2fa' && 'Verify & Continue'}
              {mode === 'verify' && 'Verify Email'}
            </Button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/60 dark:border-slate-700/50 text-[11px] font-semibold text-[#64748B]">
            <Link to="/auth/signin" className="hover:text-[#0EA5E9]">Sign In</Link>
            <Link to="/auth/signup" className="hover:text-[#0EA5E9]">Create Account</Link>
            <Link to="/auth/forgot-password" className="hover:text-[#0EA5E9]">Forgot Password</Link>
            <Link to="/auth/2fa" className="hover:text-[#0EA5E9]">2FA Check</Link>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
