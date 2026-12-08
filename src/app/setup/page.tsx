'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { LanguageSwitcherSelect } from '@/components/ui/language-switcher'
import { apiFetch, ApiError } from '@/lib/api-client'
import { navigateWithFullReload } from '@/lib/full-page-navigation'
import { fetchSetupStatusWithRetry } from '@/lib/setup-status'

type SetupStep = 'form' | 'creating'

interface ProgressStep {
  label: string
  status: 'pending' | 'active' | 'done' | 'error'
}

const SETUP_STATUS_TIMEOUT_MS = 5000
const SETUP_STATUS_ATTEMPTS = 3

function getInitialProgress(t: (key: string) => string): ProgressStep[] {
  return [
    { label: t('validatingCredentials'), status: 'pending' },
    { label: t('creatingAdminAccount'), status: 'pending' },
    { label: t('configuringSession'), status: 'pending' },
    { label: t('launchingDashboard'), status: 'pending' },
  ]
}

function ProgressIndicator({ steps }: { steps: ProgressStep[] }) {
  return (
    <div className="space-y-3">
      {steps.map((step, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center">
            {step.status === 'done' && (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-success/20 text-xs text-success">
                ✓
              </span>
            )}
            {step.status === 'active' && (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
            )}
            {step.status === 'pending' && (
              <span className="h-2 w-2 rounded-full bg-muted-foreground/30" />
            )}
            {step.status === 'error' && (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-destructive/20 text-xs text-destructive">
                ✗
              </span>
            )}
          </div>
          <span className={`text-sm ${
            step.status === 'active' ? 'font-medium text-foreground' :
            step.status === 'done' ? 'text-success' :
            step.status === 'error' ? 'text-destructive' :
            'text-muted-foreground'
          }`}>
            {step.label}
          </span>
        </div>
      ))}
    </div>
  )
}

export default function SetupPage() {
  const t = useTranslations('auth')
  const tc = useTranslations('common')
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [step, setStep] = useState<SetupStep>('form')
  const [progress, setProgress] = useState<ProgressStep[]>(() => getInitialProgress(t))
  const [checking, setChecking] = useState(true)
  const [setupAvailable, setSetupAvailable] = useState(false)
  const [setupCheckTick, setSetupCheckTick] = useState(0)

  const checkSetupStatus = useCallback(async () => {
    setChecking(true)
    setError('')

    try {
      const data = await fetchSetupStatusWithRetry(fetch, {
        attempts: SETUP_STATUS_ATTEMPTS,
        timeoutMs: SETUP_STATUS_TIMEOUT_MS,
      })

      if (!data.needsSetup) {
        navigateWithFullReload('/login')
        return
      }

      setSetupAvailable(true)
      setChecking(false)
    } catch {
      setSetupAvailable(false)
      setError(t('failedToCheckSetup'))
      setChecking(false)
    }
  }, [t])

  useEffect(() => {
    checkSetupStatus()
  }, [checkSetupStatus, setupCheckTick])

  const updateProgress = useCallback((index: number, status: ProgressStep['status']) => {
    setProgress((prev) => prev.map((s, i) => (i === index ? { ...s, status } : s)))
  }, [])

  const handleSubmit = useCallback(async (e: FormEvent) => {
    e.preventDefault()
    setError('')

    if (password !== confirmPassword) {
      setError(t('passwordsDoNotMatch'))
      return
    }
    if (password.length < 12) {
      setError(t('passwordTooShort'))
      return
    }

    setStep('creating')
    setProgress(getInitialProgress(t))

    updateProgress(0, 'active')
    await new Promise((r) => setTimeout(r, 400))
    updateProgress(0, 'done')

    updateProgress(1, 'active')
    try {
      const res = await apiFetch<Response>('/api/setup', {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          displayName: displayName || undefined,
        }),
        redirectOnUnauthenticated: false,
        raw: true,
      })

      if (!res.ok) {
        const data = await res.json().catch(() => null)
        updateProgress(1, 'error')
        setError(data?.error || t('setupFailed'))
        await new Promise((r) => setTimeout(r, 1500))
        setStep('form')
        setProgress(getInitialProgress(t))
        return
      }

      updateProgress(1, 'done')

      updateProgress(2, 'active')
      await new Promise((r) => setTimeout(r, 500))
      updateProgress(2, 'done')

      updateProgress(3, 'active')
      await new Promise((r) => setTimeout(r, 300))
      updateProgress(3, 'done')

      await new Promise((r) => setTimeout(r, 500))
      navigateWithFullReload('/')
    } catch (error) {
      updateProgress(1, 'error')
      const payload = error instanceof ApiError ? error.payload : null
      const message =
        payload && typeof payload === 'object' && 'error' in payload &&
        typeof (payload as { error?: unknown }).error === 'string'
          ? (payload as { error: string }).error
          : null
      const fallback =
        error instanceof ApiError && error.status > 0
          ? t('setupFailed')
          : t('networkError')
      setError(message || fallback)
      await new Promise((r) => setTimeout(r, 1500))
      setStep('form')
      setProgress(getInitialProgress(t))
    }
  }, [username, password, confirmPassword, displayName, updateProgress, t])

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
          {t('checkingSetupStatus')}
        </div>
      </div>
    )
  }

  if (!setupAvailable) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="w-full max-w-sm space-y-4 rounded-xl border border-destructive/30 bg-destructive/5 p-6">
          <div className="flex items-start gap-3">
            <span className="shrink-0 text-lg text-destructive" aria-hidden="true">⚠</span>
            <p className="text-sm text-destructive">{error || t('failedToCheckSetup')}</p>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setSetupCheckTick((v) => v + 1)}
            className="w-full"
          >
            {tc('retry')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background p-4 md:p-8">
      {/* Background gradient */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-success/5 via-transparent to-primary/5"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-border/50 to-transparent"
        aria-hidden="true"
      />

      {/* Language switcher */}
      <div className="absolute right-4 top-4 z-10">
        <LanguageSwitcherSelect />
      </div>

      <div className="relative z-10 w-full max-w-sm">
        {/* Branding */}
        <header className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-border/50 bg-surface-0 shadow-lg shadow-success/10 ring-1 ring-inset ring-white/5">
            <Image
              src="/brand/mc-logo-128.png"
              alt="Mission Control"
              width={64}
              height={64}
              className="h-full w-full object-cover"
              priority
            />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {step === 'form' ? t('welcomeToMC') : t('settingUpMC')}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {step === 'form' ? t('createAdminToStart') : t('creatingAdmin')}
          </p>
        </header>

        {/* Progress indicator during creation */}
        {step === 'creating' && (
          <div className="mb-6 rounded-xl border border-border/50 bg-surface-0/80 p-6 shadow-xl shadow-black/10 backdrop-blur-sm">
            <ProgressIndicator steps={progress} />
            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
              >
                <span className="shrink-0" aria-hidden="true">⚠</span>
                <span>{error}</span>
              </div>
            )}
          </div>
        )}

        {/* Setup form */}
        {step === 'form' && (
          <div className="overflow-hidden rounded-2xl border border-border/50 bg-surface-0/80 shadow-xl shadow-black/10 backdrop-blur-sm">
            <div className="p-6">
              {/* Error alert */}
              {error && (
                <div
                  role="alert"
                  className="mb-6 flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
                >
                  <span className="shrink-0 text-lg" aria-hidden="true">⚠</span>
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-foreground">
                    {t('username')}
                  </label>
                  <input
                    id="username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="h-11 w-full rounded-xl border border-border/50 bg-surface-1 px-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    placeholder="admin"
                    autoComplete="username"
                    autoFocus
                    required
                    minLength={2}
                    maxLength={64}
                    pattern="[a-z0-9_.\-]+"
                    title={t('usernameHint')}
                  />
                </div>

                <div>
                  <label htmlFor="displayName" className="mb-1.5 block text-sm font-medium text-foreground">
                    {t('displayName')}{' '}
                    <span className="font-normal text-muted-foreground">({tc('optional')})</span>
                  </label>
                  <input
                    id="displayName"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="h-11 w-full rounded-xl border border-border/50 bg-surface-1 px-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    placeholder="Admin"
                    maxLength={100}
                  />
                </div>

                <div>
                  <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-foreground">
                    {t('password')}
                  </label>
                  <input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-11 w-full rounded-xl border border-border/50 bg-surface-1 px-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    placeholder={t('atLeast12Chars')}
                    autoComplete="new-password"
                    required
                    minLength={12}
                  />
                  {password.length > 0 && password.length < 12 && (
                    <p className="mt-1.5 text-xs text-warning">
                      {t('moreCharsNeeded', { count: 12 - password.length })}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="confirmPassword" className="mb-1.5 block text-sm font-medium text-foreground">
                    {t('confirmPassword')}
                  </label>
                  <input
                    id="confirmPassword"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="h-11 w-full rounded-xl border border-border/50 bg-surface-1 px-4 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    placeholder={t('repeatPassword')}
                    autoComplete="new-password"
                    required
                    minLength={12}
                  />
                  {confirmPassword.length > 0 && password !== confirmPassword && (
                    <p className="mt-1.5 text-xs text-destructive">{t('passwordsDoNotMatch')}</p>
                  )}
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="h-11 w-full rounded-xl text-sm font-medium"
                >
                  {t('createAdminAccount')}
                </Button>
              </form>
            </div>
          </div>
        )}

        {/* Footer note */}
        {step === 'form' && (
          <p className="mt-8 text-center text-xs text-muted-foreground/60">
            {t('firstTimeSetupOnly')}
          </p>
        )}
      </div>
    </div>
  )
}
