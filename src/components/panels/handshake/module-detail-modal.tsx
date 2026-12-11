'use client'

import { useState, useEffect, useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { useHandshakeStore } from '@/store/handshake-store'
import { useMissionControl } from '@/store'
import {
  listContacts,
  addContact,
  removeContact,
  HandshakeApiError,
} from '@/lib/handshake-client'
import type { ModuleEntry, ContactEntry, ConnectionStatus } from '@/lib/handshake-types'
import { ContactsAssignDialog, canOperate, REASON_MANUAL } from './contacts-assign-dialog'

const statusColors: Record<ConnectionStatus, string> = {
  ONLINE: 'bg-green-500',
  SUSPECT: 'bg-yellow-500',
  OFFLINE: 'bg-gray-500',
  STOPPED: 'bg-red-500',
}

const statusLabels: Record<ConnectionStatus, string> = {
  ONLINE: '上線',
  SUSPECT: '可疑',
  OFFLINE: '離線',
  STOPPED: '停止',
}

interface Props {
  module: ModuleEntry
  onClose: () => void
}

export function ModuleDetailModal({ module, onClose }: Props) {
  const { contacts, setContacts, modules } = useHandshakeStore()
  const currentUser = useMissionControl((s) => s.currentUser)
  const operable = canOperate(currentUser?.role)

  const [activeTab, setActiveTab] = useState<'info' | 'contacts' | 'stats'>('info')
  const [loading, setLoading] = useState(false)
  const [rosterQuery, setRosterQuery] = useState('')
  const [rosterPick, setRosterPick] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)
  const [assignOpen, setAssignOpen] = useState(false)
  const [contactsUnavailable, setContactsUnavailable] = useState(false)

  const moduleContacts = useMemo(
    () => contacts[module.name] || [],
    [contacts, module.name]
  )
  const contactNames = useMemo(
    () => new Set(moduleContacts.map((c) => c.name)),
    [moduleContacts]
  )

  const rosterOptions = useMemo(() => {
    const q = rosterQuery.trim().toLowerCase()
    return modules.filter((m) => {
      if (m.name === module.name) return false
      if (contactNames.has(m.name)) return false
      if (!q) return true
      return (
        m.name.toLowerCase().includes(q) ||
        m.module_type.toLowerCase().includes(q)
      )
    })
  }, [modules, module.name, contactNames, rosterQuery])

  const refreshContacts = async () => {
    setLoading(true)
    try {
      const res = await listContacts(module.name)
      setContacts(module.name, res.contacts || [])
      setContactsUnavailable(false)
    } catch (err) {
      if (err instanceof HandshakeApiError && err.status === 404) {
        setContactsUnavailable(true)
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refreshContacts()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 僅在模組名稱變更時重載
  }, [module.name, setContacts])

  const handleAddFromRoster = async () => {
    const name = rosterPick.trim()
    if (!name || !operable || busy || contactsUnavailable) return
    if (name === module.name) {
      setError('不能把自己加進自己的小名單（Panel 端暫時保護）')
      return
    }
    if (contactNames.has(name)) {
      setNotice(`${name} 已在小名單`)
      return
    }

    setBusy(true)
    setError(null)
    try {
      const res = (await addContact(module.name, name, REASON_MANUAL)) as {
        ok?: boolean
        error?: string
        contact?: ContactEntry
      }
      if (res && res.ok === false) {
        setError(
          res.error === 'CONTACT_NOT_FOUND'
            ? '這個名稱已不在總名單'
            : res.error || '新增失敗'
        )
        await refreshContacts()
        return
      }
      await refreshContacts()
      setRosterPick('')
      setRosterQuery('')
      setNotice(`已把 ${name} 加入 ${module.name} 的小名單（原因：${REASON_MANUAL}）`)
    } catch (err) {
      if (err instanceof HandshakeApiError && err.status === 404) {
        setContactsUnavailable(true)
      } else if (err instanceof HandshakeApiError && err.status === 403) {
        setError('權限不足，需要 operator 以上')
      } else {
        setError(err instanceof Error ? err.message : '新增失敗')
      }
    } finally {
      setBusy(false)
    }
  }

  const handleRemoveConfirmed = async (targetName: string) => {
    if (!operable || busy) return
    setBusy(true)
    setError(null)
    setConfirmRemove(null)
    try {
      const res = (await removeContact(targetName, module.name, REASON_MANUAL)) as {
        ok?: boolean
        error?: string
      }
      if (res && res.ok === false) {
        setError(
          res.error === 'CONTACT_NOT_FOUND'
            ? '小名單上已沒有這個名稱'
            : res.error || '移除失敗'
        )
        await refreshContacts()
        return
      }
      await refreshContacts()
      setNotice(
        `已從 ${module.name} 的小清單移除 ${targetName}（原因：${REASON_MANUAL}）`
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : '移除失敗')
    } finally {
      setBusy(false)
    }
  }

  const formatTime = (iso?: string) => {
    if (!iso) return '-'
    return new Date(iso).toLocaleString()
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-card border border-border rounded-lg shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`w-3 h-3 rounded-full ${statusColors[module.status]}`}
            />
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                {module.name}
              </h2>
              <span className="text-sm text-muted-foreground capitalize">
                {module.module_type.replace('_', ' ')}
              </span>
            </div>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose}>
            ×
          </Button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-border px-5">
          {(['info', 'contacts', 'stats'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab === 'info' && '基本資訊'}
              {tab === 'contacts' && '小清單'}
              {tab === 'stats' && '統計'}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-5">
          {activeTab === 'info' && (
            <div className="space-y-4">
              <InfoRow label="實例 ID" value={module.instance_id} mono />
              <InfoRow label="狀態" value={statusLabels[module.status]} />
              <InfoRow
                label="能力"
                value={
                  module.capabilities.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {module.capabilities.map((cap) => (
                        <span
                          key={cap}
                          className="px-2 py-0.5 rounded bg-surface-2 text-muted-foreground text-xs"
                        >
                          {cap}
                        </span>
                      ))}
                    </div>
                  ) : (
                    '-'
                  )
                }
              />
              <InfoRow
                label="通道"
                value={
                  module.channels.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {module.channels.map((ch) => (
                        <span
                          key={ch}
                          className="px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 text-xs"
                        >
                          {ch}
                        </span>
                      ))}
                    </div>
                  ) : (
                    '-'
                  )
                }
              />
              <InfoRow label="合約版本" value={module.contract_version || '-'} />
              <InfoRow label="軟體版本" value={module.software_version || '-'} />
              <InfoRow label="環境" value={module.environment || '-'} />
              <InfoRow label="註冊時間" value={formatTime(module.created_at)} />
              <InfoRow
                label="最後心跳"
                value={formatTime(module.last_heartbeat_at)}
              />
            </div>
          )}

          {activeTab === 'contacts' && (
            <div className="space-y-4">
              {contactsUnavailable && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-200 text-sm"
                >
                  交握尚未提供小名單功能
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm"
                >
                  {error}
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm"
                >
                  {notice}
                </div>
              )}

              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[12rem]">
                  <label
                    htmlFor="module-contacts-roster-search"
                    className="block text-xs text-muted-foreground mb-1"
                  >
                    從總名單加入
                  </label>
                  <input
                    id="module-contacts-roster-search"
                    type="search"
                    value={rosterQuery}
                    onChange={(e) => setRosterQuery(e.target.value)}
                    placeholder="搜尋總名單…"
                    disabled={!operable || contactsUnavailable || busy}
                    className="w-full mb-2 px-3 py-1.5 h-9 bg-surface-1 border border-border rounded-lg text-sm text-foreground placeholder-muted-foreground focus:border-primary/50 focus:outline-none"
                  />
                  <select
                    id="module-contacts-roster-pick"
                    value={rosterPick}
                    onChange={(e) => setRosterPick(e.target.value)}
                    disabled={!operable || contactsUnavailable || busy}
                    className="w-full h-9 px-3 bg-surface-1 border border-border rounded-lg text-sm text-foreground"
                  >
                    <option value="">選擇名稱…</option>
                    {rosterOptions.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.name}（{m.module_type}）
                      </option>
                    ))}
                  </select>
                </div>
                <Button
                  size="sm"
                  onClick={() => void handleAddFromRoster()}
                  disabled={
                    !rosterPick || !operable || contactsUnavailable || busy
                  }
                >
                  加入
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAssignOpen(true)}
                  disabled={contactsUnavailable}
                >
                  開啟指派視窗
                </Button>
              </div>

              {loading ? (
                <div className="text-center py-8 text-muted-foreground">
                  載入中...
                </div>
              ) : moduleContacts.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground/60">
                  小清單是空的
                </div>
              ) : (
                <div className="space-y-2">
                  {moduleContacts.map((contact) => (
                    <div
                      key={contact.name}
                      className="flex items-center justify-between p-3 rounded-lg bg-surface-1"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-2 h-2 rounded-full ${
                            statusColors[contact.status]
                          }`}
                        />
                        <div>
                          <div className="text-sm font-medium text-foreground">
                            {contact.name}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            原因：{contact.add_reason || REASON_MANUAL}
                            {contact.last_seen_at
                              ? ` · 最後同步 ${new Date(contact.last_seen_at).toLocaleString()}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <Button
                        size="xs"
                        variant="ghost"
                        className="text-red-400 hover:text-red-300 hover:bg-red-500/10"
                        disabled={!operable || contactsUnavailable || busy}
                        onClick={() => setConfirmRemove(contact.name)}
                      >
                        移除
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'stats' && (
            <div className="text-center py-8 text-muted-foreground/60">
              後端尚未提供
            </div>
          )}
        </div>
      </div>

      {confirmRemove && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation()
            setConfirmRemove(null)
          }}
        >
          <div
            className="bg-card border border-border rounded-lg shadow-xl max-w-md w-full p-5"
            onClick={(e) => e.stopPropagation()}
            role="alertdialog"
            aria-labelledby="module-remove-title"
          >
            <h3
              id="module-remove-title"
              className="text-base font-semibold text-foreground mb-2"
            >
              確認移除
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              從 {module.name} 的小名單移除 {confirmRemove}？不會刪除{' '}
              {confirmRemove} 這個名稱
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmRemove(null)}
                disabled={busy}
              >
                取消
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={() => void handleRemoveConfirmed(confirmRemove)}
              >
                確定移除
              </Button>
            </div>
          </div>
        </div>
      )}

      <ContactsAssignDialog
        open={assignOpen}
        onClose={() => {
          setAssignOpen(false)
          void refreshContacts()
        }}
        initialOwner={module.name}
      />
    </div>
  )
}

function InfoRow({
  label,
  value,
  mono,
}: {
  label: string
  value: React.ReactNode
  mono?: boolean
}) {
  return (
    <div className="flex items-start gap-4">
      <div className="w-24 shrink-0 text-sm text-muted-foreground">{label}</div>
      <div
        className={`text-sm text-foreground ${mono ? 'font-mono text-xs' : ''}`}
      >
        {value}
      </div>
    </div>
  )
}
