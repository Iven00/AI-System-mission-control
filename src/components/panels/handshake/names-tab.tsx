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

  // 檢查名稱是否有對應的已註冊模組
  const getRegisteredModule = (name: string) =>
    modules.find((m) => m.name === name)

  return (
    <div className="p-4 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-lg font-semibold text-foreground">名稱管理</h3>
          <p className="text-sm text-muted-foreground">
            預先建立名稱並綁定憑證，模組才能註冊
          </p>
        </div>
        <Button onClick={() => setShowCreateModal(true)}>建立名稱</Button>
      </div>

      {/* Error */}
      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center justify-between">
          <span>{error}</span>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setError(null)}
          >
            ×
          </Button>
        </div>
      )}

      {/* Names List */}
      <div className="flex-1 overflow-auto">
        {names.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground/60">
            <div className="mb-2">尚未建立任何名稱</div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowCreateModal(true)}
            >
              建立第一個名稱
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {names.map((entry) => {
              const registeredModule = getRegisteredModule(entry.name)
              const isRevoked = entry.revoked === true

              return (
                <div
                  key={entry.name}
                  className={`bg-card border rounded-lg p-4 ${
                    isRevoked
                      ? 'border-red-500/30 bg-red-500/5'
                      : 'border-border'
                  }`}
                >
                  {/* Header */}
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <h4 className="font-semibold text-foreground">
                        {entry.name}
                      </h4>
                      <span className="text-xs text-muted-foreground">
                        {typeLabels[entry.module_type]}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {isRevoked && (
                        <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 text-xs">
                          已撤銷
                        </span>
                      )}
                      {registeredModule && !isRevoked && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs ${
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

                  {/* Info */}
                  <div className="space-y-1 text-sm mb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">憑證:</span>
                      <span className="font-mono text-xs text-foreground truncate max-w-[150px]">
                        {entry.credential.slice(0, 8)}...
                      </span>
                    </div>
                    {entry.allowed_channels.length > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">通道:</span>
                        <div className="flex gap-1">
                          {entry.allowed_channels.slice(0, 2).map((ch) => (
                            <span
                              key={ch}
                              className="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 text-xs"
                            >
                              {ch}
                            </span>
                          ))}
                          {entry.allowed_channels.length > 2 && (
                            <span className="text-xs text-muted-foreground">
                              +{entry.allowed_channels.length - 2}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="text-xs text-muted-foreground/70">
                      建立於 {new Date(entry.created_at).toLocaleDateString()}
                      {entry.created_by && ` · ${entry.created_by}`}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex gap-2">
                    {!isRevoked && (
                      <Button
                        variant="ghost"
                        size="xs"
                        className="text-yellow-400 hover:text-yellow-300 hover:bg-yellow-500/10"
                        onClick={() => setConfirmRevoke(entry.name)}
                      >
                        撤銷憑證
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="xs"
                      className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
                      onClick={() => setConfirmDelete(entry.name)}
                    >
                      刪除
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Create Modal */}
      {showCreateModal && (
        <CreateNameModal
          onClose={() => setShowCreateModal(false)}
          onCreated={(entry) => {
            addName(entry)
            setShowCreateModal(false)
          }}
        />
      )}

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <ConfirmModal
          title="確認刪除"
          message={`確定要刪除名稱「${confirmDelete}」嗎？此操作無法復原。`}
          confirmLabel="刪除"
          confirmVariant="danger"
          busy={busy}
          onConfirm={() => handleDelete(confirmDelete)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}

      {/* Confirm Revoke Modal */}
      {confirmRevoke && (
        <ConfirmModal
          title="確認撤銷憑證"
          message={`確定要撤銷「${confirmRevoke}」的憑證嗎？撤銷後該模組將無法註冊。`}
          confirmLabel="撤銷"
          confirmVariant="warning"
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

  const handleSubmit = async () => {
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

  // 產生隨機憑證
  const generateCredential = () => {
    const chars =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    let result = ''
    for (let i = 0; i < 32; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    setForm({ ...form, credential: result })
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-card border border-border rounded-lg shadow-2xl max-w-md w-full"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">建立名稱</h2>
          <Button variant="ghost" size="icon-sm" onClick={onClose}>
            ×
          </Button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="create-name" className="block text-sm font-medium text-foreground mb-1">
              名稱 *
            </label>
            <input
              id="create-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="例如: grok-bot-1"
              autoComplete="off"
              className="w-full px-3 py-2 min-h-[44px] bg-background border border-border/50 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 touch-action-manipulation"
            />
          </div>

          <div>
            <label htmlFor="create-credential" className="block text-sm font-medium text-foreground mb-1">
              憑證 *
            </label>
            <div className="flex gap-2">
              <input
                id="create-credential"
                type="text"
                value={form.credential}
                onChange={(e) =>
                  setForm({ ...form, credential: e.target.value })
                }
                placeholder="輸入或產生憑證…"
                autoComplete="off"
                spellCheck={false}
                className="flex-1 px-3 py-2 min-h-[44px] bg-background border border-border/50 rounded-lg text-sm text-foreground font-mono placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 touch-action-manipulation"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={generateCredential}
                className="min-h-[44px] touch-action-manipulation"
              >
                產生
              </Button>
            </div>
          </div>

          <div>
            <label htmlFor="create-module-type" className="block text-sm font-medium text-foreground mb-1">
              模組類型
            </label>
            <select
              id="create-module-type"
              value={form.module_type}
              onChange={(e) =>
                setForm({ ...form, module_type: e.target.value as ModuleType })
              }
              className="w-full px-3 py-2 min-h-[44px] bg-background border border-border/50 rounded-lg text-sm text-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 cursor-pointer touch-action-manipulation"
            >
              <option value="grok_bot">Grok Bot</option>
              <option value="cursor">Cursor</option>
              <option value="work_expansion">工作展開</option>
              <option value="dispatch">派工</option>
            </select>
          </div>

          <div>
            <label htmlFor="create-channels" className="block text-sm font-medium text-foreground mb-1">
              允許通道（逗號分隔）
            </label>
            <input
              id="create-channels"
              type="text"
              value={form.allowed_channels}
              onChange={(e) =>
                setForm({ ...form, allowed_channels: e.target.value })
              }
              placeholder="例如: slack, github"
              autoComplete="off"
              className="w-full px-3 py-2 min-h-[44px] bg-background border border-border/50 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 touch-action-manipulation"
            />
          </div>

          <div>
            <label htmlFor="create-by" className="block text-sm font-medium text-foreground mb-1">
              建立者
            </label>
            <input
              id="create-by"
              type="text"
              value={form.created_by}
              onChange={(e) =>
                setForm({ ...form, created_by: e.target.value })
              }
              placeholder="選填"
              autoComplete="off"
              className="w-full px-3 py-2 min-h-[44px] bg-background border border-border/50 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 touch-action-manipulation"
            />
          </div>
        </div>

        <div className="px-5 py-4 border-t border-border flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button onClick={handleSubmit} disabled={busy}>
            {busy ? '建立中...' : '建立'}
          </Button>
        </div>
      </div>
    </div>
  )
}

function ConfirmModal({
  title,
  message,
  confirmLabel,
  confirmVariant,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string
  message: string
  confirmLabel: string
  confirmVariant: 'danger' | 'warning'
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        className="bg-card border border-border rounded-lg shadow-2xl max-w-sm w-full"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-border">
          <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        </div>
        <div className="p-5">
          <p className="text-sm text-muted-foreground">{message}</p>
        </div>
        <div className="px-5 py-4 border-t border-border flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            取消
          </Button>
          <Button
            onClick={onConfirm}
            disabled={busy}
            className={
              confirmVariant === 'danger'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-yellow-600 hover:bg-yellow-700'
            }
          >
            {busy ? '處理中...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
