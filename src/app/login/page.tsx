'use client'

import { useCallback, useEffect, useRef, useState, FormEvent } from 'react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { LanguageSwitcherSelect } from '@/components/ui/language-switcher'
import { apiFetch } from '@/lib/api-client'
import { navigateWithFullReload } from '@/lib/full-page-navigation'
import { STORAGE_GATEWAY_URL } from '@/lib/device-identity'

interface GoogleCredentialResponse {
  credential?: string
}

interface GoogleAccountsIdApi {
  initialize(config: {
    client_id: string
    callback: (response: GoogleCredentialResponse) => void
  }): void
  prompt(): void
}

interface GoogleApi {
  accounts: {
    id: GoogleAccountsIdApi
  }
}

type LoginRequestBody =
  | { username: string; password: string }
  | { credential?: string }

type LoginErrorPayload = {
  code?: string
  error?: string
  hint?: string
}

function readLoginErrorPayload(value: unknown): LoginErrorPayload {
  if (!value || typeof value !== 'object') return {}
  const record = value as Record<string, unknown>
  return {
    code: typeof record.code === 'string' ? record.code : undefined,
    error: typeof record.error === 'string' ? record.error : undefined,
    hint: typeof record.hint === 'string' ? record.hint : undefined,
  }
}

declare global {
  interface Window {
    google?: GoogleApi
  }
}

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A10.96 10.96 0 001 12c0 1.77.42 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
  )
}

const GATEWAY_URL_PRESETS = [
  'ws://127.0.0.1:18789',
  'wss://127.0.0.1:18789',
  'ws://localhost:18789',
  'wss://localhost:18789',
  'wss://gateway:18789',
]

const GATEWAY_CONNECTION_TIMEOUT_MS = 5000

type ConnectionStatus = 'idle' | 'testing' | 'success' | 'failed'

export default function LoginPage() {
  const t = useTranslations('auth')
  const tc = useTranslations('common')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pendingApproval, setPendingApproval] = useState(false)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [googleReady, setGoogleReady] = useState(false)
  const googleCallbackRef = useRef<((response: GoogleCredentialResponse) => void) | null>(null)

  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [gatewayPreset, setGatewayPreset] = useState<string>(() => {
    if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
      return 'wss://127.0.0.1:18789'
    }
    return 'ws://127.0.0.1:18789'
  })
  const [gatewayCustom, setGatewayCustom] = useState('')
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('idle')
  const [connectionError, setConnectionError] = useState('')

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_GATEWAY_URL)
    if (saved) {
      if (GATEWAY_URL_PRESETS.includes(saved)) {
        setGatewayPreset(saved)
      } else {
        setGatewayPreset('custom')
        setGatewayCustom(saved)
      }
    }
  }, [])

  const getEffectiveGatewayUrl = (): string => {
    return gatewayPreset === 'custom' ? gatewayCustom.trim() : gatewayPreset
  }

  const handleGatewayUrlChange = (value: string) => {
    setGatewayPreset(value)
    if (value !== 'custom') {
      localStorage.setItem(STORAGE_GATEWAY_URL, value)
      setConnectionStatus('idle')
    }
  }

  const handleGatewayCustomChange = (value: string) => {
    setGatewayCustom(value)
    const trimmed = value.trim()
    if (trimmed) {
      localStorage.setItem(STORAGE_GATEWAY_URL, trimmed)
      setConnectionStatus('idle')
    }
  }

  const handleTestConnection = () => {
    const url = getEffectiveGatewayUrl()
    if (!url) return
    setConnectionStatus('testing')
    setConnectionError('')

    return new Promise<void>((resolve) => {
      try {
        const ws = new WebSocket(url)
        const timeout = setTimeout(() => {
          ws.close()
          setConnectionStatus('failed')
          setConnectionError('Connection timed out')
          resolve()
        }, GATEWAY_CONNECTION_TIMEOUT_MS)

        ws.onopen = () => {
          clearTimeout(timeout)
          ws.close()
          setConnectionStatus('success')
          resolve()
        }

        ws.onerror = () => {
          clearTimeout(timeout)
          ws.close()
          setConnectionStatus('failed')
          setConnectionError('Could not connect')
          resolve()
        }
      } catch {
        setConnectionStatus('failed')
        setConnectionError('Invalid URL')
        resolve()
      }
    })
  }

  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || ''

  useEffect(() => {
    apiFetch<{ needsSetup?: boolean }>('/api/setup', {
      redirectOnUnauthenticated: false,
    })
      .then((data) => {
        if (data.needsSetup) {
          navigateWithFullReload('/setup')
        }
      })
      .catch(() => {})
  }, [])

  const completeLogin = useCallback(async (path: string, body: LoginRequestBody) => {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    if (!res.ok) {
      const data = readLoginErrorPayload(await res.json().catch(() => null))
      if (data.code === 'PENDING_APPROVAL') {
        setPendingApproval(true)
        setNeedsSetup(false)
        setError('')
        setLoading(false)
        setGoogleLoading(false)
        return false
      }
      if (data.code === 'NO_USERS') {
        setNeedsSetup(true)
        setError('')
        setLoading(false)
        setGoogleLoading(false)
        return false
      }
      setError(data.error || t('loginFailed'))
      setPendingApproval(false)
      setNeedsSetup(false)
      setLoading(false)
      setGoogleLoading(false)
      return false
    }

    navigateWithFullReload('/')
    return true
  }, [t])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)

    const form = e.target as HTMLFormElement
    const formUsername = (form.elements.namedItem('username') as HTMLInputElement)?.value || username
    const formPassword = (form.elements.namedItem('password') as HTMLInputElement)?.value || password

    try {
      await completeLogin('/api/auth/login', { username: formUsername, password: formPassword })
    } catch {
      setError(t('networkError'))
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!googleClientId) return

    const onScriptLoad = () => {
      if (!window.google) return
      googleCallbackRef.current = async (response: GoogleCredentialResponse) => {
        setError('')
        setGoogleLoading(true)
        try {
          const ok = await completeLogin('/api/auth/google', { credential: response?.credential })
          if (!ok) return
        } catch {
          setError(t('googleSignInFailed'))
          setGoogleLoading(false)
        }
      }
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response: GoogleCredentialResponse) => googleCallbackRef.current?.(response),
      })
      setGoogleReady(true)
    }

    const existing = document.querySelector('script[data-google-gsi="1"]') as HTMLScriptElement | null
    if (existing) {
      if (window.google) onScriptLoad()
      return
    }

    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.setAttribute('data-google-gsi', '1')
    script.onload = onScriptLoad
    script.onerror = () => setError(t('googleSignInFailed'))
    document.head.appendChild(script)
  }, [googleClientId, completeLogin, t])

  const handleGoogleSignIn = () => {
    if (!window.google || !googleReady) return
    window.google.accounts.id.prompt()
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background p-4 md:p-8">
      {/* Background gradient */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-void-violet/5"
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

      {/* Main card */}
      <div className="relative z-10 w-full max-w-sm">
        {/* Branding */}
        <header className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-border/50 bg-surface-0 shadow-lg shadow-primary/10 ring-1 ring-inset ring-white/5">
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
            {t('missionControl')}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {t('signInToContinue')}
          </p>
        </header>

        {/* Pending approval state */}
        {pendingApproval && (
          <div className="mb-6 overflow-hidden rounded-xl border border-warning/30 bg-warning/5 p-4 text-center">
            <div className="mb-3 flex justify-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-warning/10">
                <span className="text-2xl text-warning" aria-hidden="true">⏳</span>
              </div>
            </div>
            <div className="text-sm font-medium text-warning">{t('accessRequestSubmitted')}</div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {t('accessRequestDescription')}
            </p>
            <Button
              onClick={() => { setPendingApproval(false); setError(''); setGoogleLoading(false) }}
              variant="ghost"
              size="sm"
              className="mt-4 text-xs"
            >
              {t('tryAgain')}
            </Button>
          </div>
        )}

        {/* Needs setup state */}
        {needsSetup && (
          <div className="mb-6 overflow-hidden rounded-xl border border-info/30 bg-info/5 p-4 text-center">
            <div className="mb-3 flex justify-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-info/10">
                <span className="text-2xl text-info" aria-hidden="true">ℹ</span>
              </div>
            </div>
            <div className="text-sm font-medium text-info">{t('noAdminAccount')}</div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {t('noAdminDescription')}
            </p>
            <Button
              onClick={() => { navigateWithFullReload('/setup') }}
              size="sm"
              className="mt-4"
            >
              {t('createAdminAccount')}
            </Button>
          </div>
        )}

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

        {/* Login card */}
        <div className="overflow-hidden rounded-2xl border border-border/50 bg-surface-0/80 shadow-xl shadow-black/10 backdrop-blur-sm">
          <div className="p-6">
            {/* Advanced settings */}
            <details
              open={advancedOpen}
              onToggle={(e) => setAdvancedOpen((e.target as HTMLDetailsElement).open)}
              className="group mb-6"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-surface-1 hover:text-foreground [&::-webkit-details-marker]:hidden">
                <span>{t('advancedSettings')}</span>
                <span
                  className={`text-xs transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                >
                  ▼
                </span>
              </summary>

              <div className="mt-3 space-y-3 rounded-lg border border-border/50 bg-surface-1/50 p-4">
                <div>
                  <label htmlFor="gateway-url" className="mb-1.5 block text-xs font-medium text-foreground">
                    {t('gatewayUrl')}
                  </label>
                  <select
                    id="gateway-url"
                    value={gatewayPreset}
                    onChange={e => handleGatewayUrlChange(e.target.value)}
                    className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  >
                    {GATEWAY_URL_PRESETS.map(url => (
                      <option key={url} value={url}>{url}</option>
                    ))}
                    <option value="custom">Custom</option>
                  </select>
                  {gatewayPreset === 'custom' && (
                    <input
                      type="text"
                      value={gatewayCustom}
                      onChange={e => handleGatewayCustomChange(e.target.value)}
                      placeholder={t('gatewayUrlPlaceholder')}
                      className="mt-2 h-10 w-full rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={connectionStatus === 'testing' || !getEffectiveGatewayUrl()}
                    className="flex h-9 items-center gap-1.5 rounded-lg border border-border/50 bg-surface-0 px-3 text-xs text-foreground transition-colors hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {connectionStatus === 'testing' ? (
                      <>
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-muted-foreground/40 border-t-muted-foreground" />
                        {t('testConnection')}...
                      </>
                    ) : (
                      t('testConnection')
                    )}
                  </button>

                  {connectionStatus === 'success' && (
                    <span className="flex items-center gap-1 text-xs text-success">
                      <span aria-hidden="true">✓</span>
                      {t('connectionSuccess')}
                    </span>
                  )}
                  {connectionStatus === 'failed' && (
                    <span className="flex items-center gap-1 text-xs text-destructive">
                      <span aria-hidden="true">✗</span>
                      {t('connectionFailed')}{connectionError ? `: ${connectionError}` : ''}
                    </span>
                  )}
                </div>
              </div>
            </details>

            {/* Google Sign-In */}
            {googleClientId && (
              <div className={pendingApproval ? 'pointer-events-none opacity-50' : ''}>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={!googleReady || googleLoading || loading}
                  className="flex h-11 w-full items-center justify-center gap-3 rounded-xl border border-border bg-white text-sm font-medium text-[#3c4043] transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {googleLoading ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-gray-600" />
                      {t('signingIn')}
                    </>
                  ) : (
                    <>
                      <GoogleIcon className="h-[18px] w-[18px]" />
                      {t('signInWithGoogle')}
                    </>
                  )}
                </button>
                {!googleReady && (
                  <p className="mt-2 text-center text-xs text-muted-foreground">{t('loadingGoogleSignIn')}</p>
                )}

                {/* Divider */}
                <div className="my-6 flex items-center gap-3">
                  <div className="h-px flex-1 bg-border/50" />
                  <span className="text-xs text-muted-foreground/60">{tc('or')}</span>
                  <div className="h-px flex-1 bg-border/50" />
                </div>
              </div>
            )}

            {/* Login form */}
            <form onSubmit={handleSubmit} className={`space-y-5 ${pendingApproval ? 'pointer-events-none opacity-50' : ''}`}>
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
                  placeholder={t('enterUsername')}
                  autoComplete="username"
                  autoFocus
                  required
                  aria-required="true"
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
                  placeholder={t('enterPassword')}
                  autoComplete="current-password"
                  required
                  aria-required="true"
                />
              </div>

              <Button
                type="submit"
                disabled={loading}
                size="lg"
                className="h-11 w-full rounded-xl text-sm font-medium"
              >
                {loading ? (
                  <>
                    <span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" />
                    {t('signingIn')}
                  </>
                ) : (
                  t('signIn')
                )}
              </Button>
            </form>
          </div>
        </div>

        {/* Tagline */}
        <p className="mt-8 text-center text-xs text-muted-foreground/60">
          {t('orchestrationTagline')}
        </p>
      </div>
    </div>
  )
}
