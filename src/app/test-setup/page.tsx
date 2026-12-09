'use client'

import { useState, type FormEvent } from 'react'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { LanguageSwitcherSelect } from '@/components/ui/language-switcher'

export default function TestSetupPage() {
  const t = useTranslations('auth')
  const tc = useTranslations('common')
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error] = useState('')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background p-4 md:p-8">
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-success/5 via-transparent to-primary/5"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-border/50 to-transparent"
        aria-hidden="true"
      />

      <div className="absolute right-4 top-4 z-10">
        <LanguageSwitcherSelect />
      </div>

      <div className="relative z-10 w-full max-w-sm">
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
            {t('welcomeToMC')}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {t('createAdminToStart')}
          </p>
        </header>

        <div className="overflow-hidden rounded-2xl border border-border/50 bg-surface-0/80 shadow-xl shadow-black/10 backdrop-blur-sm">
          <div className="p-6">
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

        <p className="mt-8 text-center text-xs text-muted-foreground/60">
          {t('firstTimeSetupOnly')}
        </p>
      </div>
    </div>
  )
}
