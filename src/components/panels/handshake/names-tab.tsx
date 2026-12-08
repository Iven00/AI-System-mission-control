'use client'

import { useState } from 'react'
import { useHandshakeStore } from '@/store/handshake-store'
import { Button } from '@/components/ui/button'
import {
  createName,
  deleteName,
  revokeCredential,
  HandshakeApiError,
} from '@/lib/handshake-client'
import type { ModuleType, NameEntry } from '@/lib/handshake-types'

const typeLabels: Record<ModuleType, string> = {
  grok_bot: 'Grok Bot',
  cursor: 'Cursor',
  work_expansion: '工作展開',
  dispatch: '派工',
}

export function HandshakeNamesTab() {
  const { names, addName, removeName, updateNameRevoked, modules } =
    useHandshakeStore()

  const [showCreateModal, setShowCreateModal] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handleDelete = async (name: string) => {
    setBusy(true)
    setError(null)
    try {
      await deleteName(name)
      removeName(name)
      setConfirmDelete(null)
    } catch (err) {
      setError(err instanceof HandshakeApiError ? err.message : '刪除失敗')
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async (name: string) => {
    setBusy(true)
    setError(null)
    try {
      await revokeCredential(name)
      updateNameRevoked(name, true)
      setConfirmRevoke(null)
    } catch (err) {
      setError(err instanceof HandshakeApiError ? err.message : '撤銷失敗')
    } finally {
      setBusy(false)
    }
  }

  const getRegisteredModule = (name: string) =>
    modules.find((m) => m.name === name)

  return (
    <div className="flex h-full flex-col p-4 md:p-6">
      {/* 標題區 */}
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">名稱管理</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            預先建立名稱並綁定憑證，模組才能註冊
          </p>
        </div>
        <Button
          onClick={() => setShowCreateModal(true)}
          className="w-full sm:w-auto"
        >
          建立名稱
        </Button>
      </header>

      {/* 錯誤提示 */}
      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="shrink-0 rounded p-1 hover:bg-destructive/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
            aria-label="關閉錯誤訊息"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
      )}

      {/* 名稱列表 */}
      <div className="flex-1 overflow-auto">
        {names.length === 0 ? (
          <div className="flex h-full min-h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-border/50 bg-surface-0/30 p-8 text-center">
            <p className="mb-4 text-sm text-muted-foreground">尚未建立任何名稱</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowCreateModal(true)}
            >
              建立第一個名稱
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {names.map((entry) => {
              const registeredModule = getRegisteredModule(entry.name)
              const isRevoked = entry.revoked === true

              return (
                <article
                  key={entry.name}
                  className={`rounded-xl border p-4 transition-colors ${
                    isRevoked
                      ? 'border-destructive/30 bg-destructive/5'
                      : 'border-border/50 bg-surface-0/50'
                  }`}
                >
                  {/* 標題 */}
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold text-foreground">
                        {entry.name}
                      </h3>
                      <span className="text-xs text-muted-foreground">
                        {typeLabels[entry.module_type]}
                      </span>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {isRevoked && (
                        <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-xs text-destructive">
                          已撤銷
                        </span>
                      )}
                      {registeredModule && !isRevoked && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs ${
                            registeredModule.status === 'ONLINE'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : registeredModule.status === 'SUSPECT'
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-zinc-500/15 text-zinc-400'
                          }`}
                        >
                          已註冊
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 資訊 */}
                  <dl className="mb-4 space-y-1.5 text-sm">
                    <div className="flex items-center gap-2">
                      <dt className="text-muted-foreground">憑證:</dt>
                      <dd className="max-w-[150px] truncate font-mono text-xs text-foreground">
                        {entry.credential.slice(0, 8)}…
                      </dd>
                    </div>
                    {entry.allowed_channels.length > 0 && (
                      <div className="flex items-start gap-2">
                        <dt className="shrink-0 text-muted-foreground">通道:</dt>
                        <dd className="flex flex-wrap gap-1">
                          {entry.allowed_channels.slice(0, 2).map((ch) => (
                            <span
                              key={ch}
                              className="rounded bg-info/10 px-1.5 py-0.5 text-xs text-info"
                            >
                              {ch}
                            </span>
                          ))}
                          {entry.allowed_channels.length > 2 && (
                            <span className="text-xs text-muted-foreground">
                              +{entry.allowed_channels.length - 2}
                            </span>
                          )}
                        </dd>
                      </div>
                    )}
                    <div className="text-xs text-muted-foreground/70">
                      建立於{' '}
                      {new Intl.DateTimeFormat(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      }).format(new Date(entry.created_at))}
                      {entry.created_by && ` · ${entry.created_by}`}
                    </div>
                  </dl>

                  {/* 操作按鈕 */}
                  <div className="flex gap-2">
                    {!isRevoked && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-warning hover:bg-warning/10 hover:text-warning"
                        onClick={() => setConfirmRevoke(entry.name)}
                      >
                        撤銷憑證
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setConfirmDelete(entry.name)}
                    >
                      刪除
                    </Button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      {/* 建立 Modal */}
      {showCreateModal && (
        <CreateNameModal
          onClose={() => setShowCreateModal(false)}
          onCreated={(entry) => {
            addName(entry)
            setShowCreateModal(false)
          }}
        />
      )}

      {/* 確認刪除 Modal */}
      {confirmDelete && (
        <ConfirmModal
          title="確認刪除"
          message={`確定要刪除名稱「${confirmDelete}」嗎？此操作無法復原。`}
          confirmLabel="刪除"
          variant="destructive"
          busy={busy}
          onConfirm={() => handleDelete(confirmDelete)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}

      {/* 確認撤銷 Modal */}
      {confirmRevoke && (
        <ConfirmModal
          title="確認撤銷憑證"
          message={`確定要撤銷「${confirmRevoke}」的憑證嗎？撤銷後該模組將無法註冊。`}
          confirmLabel="撤銷"
          variant="warning"
          busy={busy}
          onConfirm={() => handleRevoke(confirmRevoke)}
          onCancel={() => setConfirmRevoke(null)}
        />
      )}
    </div>
  )
}

function CreateNameModal({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (entry: NameEntry) => void
}) {
  const [form, setForm] = useState({
    name: '',
    credential: '',
    module_type: 'grok_bot' as ModuleType,
    allowed_channels: '',
    created_by: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!form.name.trim() || !form.credential.trim()) {
      setError('名稱和憑證為必填')
      return
    }

    setBusy(true)
    setError(null)
    try {
      const res = await createName({
        name: form.name.trim(),
        credential: form.credential.trim(),
        module_type: form.module_type,
        allowed_channels: form.allowed_channels
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        created_by: form.created_by.trim() || undefined,
      })

      onCreated({
        name: res.name,
        credential: form.credential.trim(),
        module_type: form.module_type,
        allowed_channels: form.allowed_channels
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        created_by: form.created_by.trim() || 'admin',
        created_at: res.created_at,
      })
    } catch (err) {
      setError(err instanceof HandshakeApiError ? err.message : '建立失敗')
    } finally {
      setBusy(false)
    }
  }

  const generateCredential = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    let result = ''
    for (let i = 0; i < 32; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    setForm({ ...form, credential: result })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-lg font-semibold text-foreground">建立名稱</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-surface-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="關閉"
          >
            <span aria-hidden="true" className="text-xl">×</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5">
          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {error}
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label htmlFor="create-name" className="mb-1.5 block text-sm font-medium text-foreground">
                名稱 <span className="text-destructive">*</span>
              </label>
              <input
                id="create-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="例如: grok-bot-1…"
                autoComplete="off"
                className="h-10 w-full rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 touch-action-manipulation"
              />
            </div>

            <div>
              <label htmlFor="create-credential" className="mb-1.5 block text-sm font-medium text-foreground">
                憑證 <span className="text-destructive">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  id="create-credential"
                  type="text"
                  value={form.credential}
                  onChange={(e) => setForm({ ...form, credential: e.target.value })}
                  placeholder="輸入或產生憑證…"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-10 flex-1 rounded-lg border border-border/50 bg-surface-0 px-3 font-mono text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 touch-action-manipulation"
                />
                <Button type="button" variant="outline" onClick={generateCredential}>
                  產生
                </Button>
              </div>
            </div>

            <div>
              <label htmlFor="create-module-type" className="mb-1.5 block text-sm font-medium text-foreground">
                模組類型
              </label>
              <select
                id="create-module-type"
                value={form.module_type}
                onChange={(e) => setForm({ ...form, module_type: e.target.value as ModuleType })}
                className="h-10 w-full cursor-pointer rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 touch-action-manipulation"
              >
                <option value="grok_bot">Grok Bot</option>
                <option value="cursor">Cursor</option>
                <option value="work_expansion">工作展開</option>
                <option value="dispatch">派工</option>
              </select>
            </div>

            <div>
              <label htmlFor="create-channels" className="mb-1.5 block text-sm font-medium text-foreground">
                允許通道 <span className="text-muted-foreground font-normal">(逗號分隔)</span>
              </label>
              <input
                id="create-channels"
                type="text"
                value={form.allowed_channels}
                onChange={(e) => setForm({ ...form, allowed_channels: e.target.value })}
                placeholder="例如: slack, github…"
                autoComplete="off"
                className="h-10 w-full rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 touch-action-manipulation"
              />
            </div>

            <div>
              <label htmlFor="create-by" className="mb-1.5 block text-sm font-medium text-foreground">
                建立者 <span className="text-muted-foreground font-normal">(選填)</span>
              </label>
              <input
                id="create-by"
                type="text"
                value={form.created_by}
                onChange={(e) => setForm({ ...form, created_by: e.target.value })}
                placeholder="選填…"
                autoComplete="off"
                className="h-10 w-full rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 touch-action-manipulation"
              />
            </div>
          </div>

          <div className="mt-6 flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="ghost" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? '建立中…' : '建立'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ConfirmModal({
  title,
  message,
  confirmLabel,
  variant,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string
  message: string
  confirmLabel: string
  variant: 'destructive' | 'warning'
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm rounded-xl border border-border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
      >
        <div className="border-b border-border px-5 py-4">
          <h2 id="confirm-title" className="text-lg font-semibold text-foreground">
            {title}
          </h2>
        </div>
        <div className="p-5">
          <p id="confirm-message" className="text-sm text-muted-foreground">
            {message}
          </p>
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-4">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            取消
          </Button>
          <Button
            onClick={onConfirm}
            disabled={busy}
            className={
              variant === 'destructive'
                ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                : 'bg-warning text-warning-foreground hover:bg-warning/90'
            }
          >
            {busy ? '處理中…' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
