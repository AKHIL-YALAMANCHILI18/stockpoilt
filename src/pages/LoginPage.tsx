import React, { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Clock, Layers, Lock, Mail, ShieldCheck, Truck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/AuthContext'

export function LoginPage() {
  const { session, isConfigured, signIn, sendPasswordReset } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'login' | 'reset'>('login')
  const [submitting, setSubmitting] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  if (session) {
    return <Navigate to="/" replace />
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setSubmitting(true)
    try {
      if (mode === 'login') {
        await signIn(email, password)
        toast.success('Signed in to StockPilot')
      } else {
        await sendPasswordReset(email)
        setResetSent(true)
        toast.success('Password reset instructions sent')
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed'
      setErrorMsg(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const fillDemoAccount = (demoEmail: string) => {
    setEmail(demoEmail)
    setPassword('StockPilot@2026')
    setMode('login')
    setErrorMsg(null)
  }

  return (
    <div className="flex min-h-screen bg-[#F7F9F7] text-[#24332C]">
      {/* Left Brand & Operations Panel (Desktop) */}
      <div className="hidden lg:flex lg:w-[46%] flex-col justify-between border-r border-[#E2E8E4] bg-white p-10 xl:p-14">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#278765] text-white shadow-xs">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <path
                d="M12 12L20 7.5M12 12V21M12 12L4 7.5"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div>
            <span className="text-base font-semibold tracking-tight text-[#24332C]">StockPilot</span>
            <span className="block text-[11px] font-medium text-[#69776F]">
              Dark-Store Inventory & Dispatch
            </span>
          </div>
        </div>

        <div className="space-y-6 max-w-md">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#C5E4CE] bg-[#E9F5EC] px-3 py-1 text-xs font-medium text-[#216C51]">
            Smarter stock. Faster dispatch. Less waste.
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#24332C] leading-snug">
            Precision batch control for quick-commerce dark stores.
          </h2>
          <p className="text-sm text-[#69776F] leading-relaxed">
            Eliminate stockouts and perishable spoilage with deterministic FEFO allocation,
            atomic order reservations, and real-time waste &amp; sales accounting.
          </p>

          <div className="grid grid-cols-1 gap-3 pt-2">
            {[
              {
                icon: Layers,
                title: 'FEFO Batch Allocation',
                desc: 'Automatically prioritizes earliest valid expiry dates and blocks expired stock.',
              },
              {
                icon: Truck,
                title: 'Single-Deduction Dispatch',
                desc: 'Physical inventory deducts once on dispatch with full rider handover logs.',
              },
              {
                icon: Clock,
                title: 'Automated Low-Stock & Expiry Alerts',
                desc: 'Real-time threshold detection linked directly to supplier restocking.',
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3 rounded-[12px] border border-[#E2E8E4] bg-[#F7F9F7] p-3.5"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#E9F5EC] text-[#278765]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[#24332C]">{item.title}</div>
                    <div className="mt-0.5 text-xs text-[#69776F]">{item.desc}</div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#69776F]">
          <ShieldCheck className="h-4 w-4 text-[#278765]" />
          <span>Role-based access enforced via PostgreSQL Row Level Security</span>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center lg:hidden">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#278765] text-white shadow-xs">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path
                  d="M12 12L20 7.5M12 12V21M12 12L4 7.5"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-[#24332C]">StockPilot</h1>
            <p className="mt-1 text-xs text-[#69776F]">Smarter stock. Faster dispatch. Less waste.</p>
          </div>

          <h1 className="hidden lg:block text-xl font-semibold tracking-tight text-[#24332C]">
            StockPilot
          </h1>

          {!isConfigured && (
            <div
              role="alert"
              className="rounded-[12px] border border-[#F6DFB0] bg-[#FEF6E7] p-4 text-xs text-[#8A5A14]"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B7791F]" />
                <div className="space-y-1">
                  <p className="font-semibold">Supabase environment not configured</p>
                  <p>
                    Set <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
                    <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code> in{' '}
                    <code className="font-mono">.env</code> and run the SQL migrations in{' '}
                    <code className="font-mono">supabase/migrations/</code>.
                  </p>
                </div>
              </div>
            </div>
          )}

          <Card className="border-[#E2E8E4] shadow-[0_2px_10px_rgba(36,51,44,0.04)]">
            <CardHeader>
              <CardTitle>{mode === 'login' ? 'Employee Sign In' : 'Reset Password'}</CardTitle>
              <CardDescription>
                {mode === 'login'
                  ? 'Sign in with your assigned dark-store employee credentials.'
                  : 'Enter your work email to receive a password reset link.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {resetSent ? (
                <div className="space-y-4 py-2 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-[#218C5B]" />
                  <p className="text-sm text-[#24332C]">
                    Reset instructions sent to <span className="font-medium">{email}</span>.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => {
                      setResetSent(false)
                      setMode('login')
                    }}
                  >
                    Back to Sign In
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-[10px] border border-[#F5C6C6] bg-[#FDF0F0] px-3 py-2 text-xs text-[#DC5656]"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="email">Work Email</Label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#69776F]" />
                      <Input
                        id="email"
                        type="email"
                        required
                        autoComplete="email"
                        placeholder="manager@stockpilot.demo"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="pl-9"
                      />
                    </div>
                  </div>

                  {mode === 'login' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="password">Password</Label>
                        <button
                          type="button"
                          onClick={() => {
                            setMode('reset')
                            setErrorMsg(null)
                          }}
                          className="text-xs font-medium text-[#278765] hover:underline"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#69776F]" />
                        <Input
                          id="password"
                          type="password"
                          required
                          autoComplete="current-password"
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="pl-9"
                        />
                      </div>
                    </div>
                  )}

                  <Button type="submit" className="w-full" disabled={submitting || !isConfigured}>
                    {submitting
                      ? 'Please wait...'
                      : mode === 'login'
                        ? 'Sign In'
                        : 'Send Reset Link'}
                  </Button>

                  {mode === 'reset' && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="w-full"
                      onClick={() => {
                        setMode('login')
                        setErrorMsg(null)
                      }}
                    >
                      Back to Sign In
                    </Button>
                  )}
                </form>
              )}

              <div className="mt-5 border-t border-[#E2E8E4] pt-4">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[#69776F]">
                  Demo Role Credentials (Pre-fill)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => fillDemoAccount('manager@stockpilot.demo')}
                  >
                    Manager
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => fillDemoAccount('packer@stockpilot.demo')}
                  >
                    Packer
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => fillDemoAccount('dispatch@stockpilot.demo')}
                  >
                    Dispatch
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
