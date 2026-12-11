'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useHandshakeStore } from '@/store/handshake-store'
import { useMissionControl } from '@/store'
import {
  listContacts,
  listModules,
  addContact,
  removeContact,
  HandshakeApiError,
} from '@/lib/handshake-client'
import type { ConnectionStatus, ModuleEntry, ContactEntry } from '@/lib/handshake-types'

const REASON_MANUAL = 'manual'

const statusColors: Record<ConnectionStatus, string> = {
  ONLINE: 'bg-emerald-500',
  SUSPECT: 'bg-amber-500',
  OFFLINE: 'bg-zinc-500',
  STOPPED: 'bg-rose-500',
}

const statusLabels: Record<ConnectionStatus, string> = {
  ONLINE: '上線',
  SUSPECT: '可疑',
  OFFLINE: '離線',
  STOPPED: '停止',
}

type Props = {
  open: boolean
  onClose: () => void
  /** 開啟時預選的擁有者（例如從模組詳細頁進入） */
  initialOwner?: string | null
}

type PendingReassign = {
  owner: string
  oldName: string
  newName: string
}

function canOperate(role: string | undefined | null): boolean {
  return role === 'operator' || role === 'admin'
}

function isContactsRouteMissing(err: unknown): boolean {
  return err instanceof HandshakeApiError && err.status === 404
}

/**
 * S-05 小名單指派視窗：左欄總名單拖曳／[加入→]／Enter，右欄擁有者小名單與移除／重新指定。
 * reason 固定 manual。擋自己加自己（Panel 端暫時保護；交握 TI-2.5.2 之後才擋）。
 */
export function ContactsAssignDialog({ open, onClose, initialOwner }: Props) {
  const { modules, contacts, setContacts, setModules } = useHandshakeStore()
  const currentUser = useMissionControl((s) => s.currentUser)
  const operable = canOperate(currentUser?.role)

  const [owner, setOwner] = useState('')
  const [leftSearch, setLeftSearch] = useState('')
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [dropHint, setDropHint] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [contactsUnavailable, setContactsUnavailable] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)
  const [reassignTarget, setReassignTarget] = useState<string | null>(null)
  const [reassignPick, setReassignPick] = useState('')
  const [pendingReassign, setPendingReassign] = useState<PendingReassign | null>(null)
  const [loadingOwner, setLoadingOwner] = useState(false)

  /** 只在「關→開」或 initialOwner 變更時初始化；modules 每 10 秒換參考不得重設 */
  const wasOpenRef = useRef(false)
  const prevInitialOwnerRef = useRef(initialOwner)

  const ownerContacts: ContactEntry[] = useMemo(
    () => (owner ? contacts[owner] || [] : []),
    [owner, contacts]
  )
  const contactNames = useMemo(
    () => new Set(ownerContacts.map((c) => c.name)),
    [ownerContacts]
  )

  const refreshRosterModules = useCallback(async () => {
    try {
      const res = await listModules()
      setModules(res.entries || [], res.registry_version || 0)
    } catch {
      // 總名單重讀失敗時維持現況
    }
  }, [setModules])

  const refreshOwnerContacts = useCallback(
    async (ownerName: string) => {
      if (!ownerName) return
      setLoadingOwner(true)
      try {
        const res = await listContacts(ownerName)
        setContacts(ownerName, res.contacts || [])
        setContactsUnavailable(false)
      } catch (err) {
        if (isContactsRouteMissing(err)) {
          setContactsUnavailable(true)
        } else {
          setError(err instanceof Error ? err.message : '讀取小名單失敗')
        }
      } finally {
        setLoadingOwner(false)
      }
    },
    [setContacts]
  )

  useEffect(() => {
    const openedNow = open && !wasOpenRef.current
    const initialOwnerChanged =
      open && initialOwner !== prevInitialOwnerRef.current
    wasOpenRef.current = open
    prevInitialOwnerRef.current = initialOwner

    if (!open) return
    if (!openedNow && !initialOwnerChanged) return

    const preferred =
      initialOwner && modules.some((m) => m.name === initialOwner)
        ? initialOwner
        : modules[0]?.name || ''
    setOwner(preferred)
    setLeftSearch('')
    setSelectedLeft(null)
    setError(null)
    setNotice(null)
    setDropHint(null)
    setConfirmRemove(null)
    setReassignTarget(null)
    setReassignPick('')
    setPendingReassign(null)
    setContactsUnavailable(false)
    // modules 僅在開窗當下讀取偏好擁有者；之後 modules 參考變化不得重跑初始化
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 刻意忽略 modules 參考變化（B2）
  }, [open, initialOwner])

  // 開窗當下 modules 仍空、之後才載入：只補擁有者，不清掉提示／pending
  useEffect(() => {
    if (!open) return
    if (owner) return
    if (modules.length === 0) return
    const preferred =
      initialOwner && modules.some((m) => m.name === initialOwner)
        ? initialOwner
        : modules[0]?.name || ''
    if (preferred) setOwner(preferred)
  }, [open, owner, modules, initialOwner])

  useEffect(() => {
    if (!open || !owner) return
    void refreshOwnerContacts(owner)
  }, [open, owner, refreshOwnerContacts])

  const filteredLeft = useMemo(() => {
    const q = leftSearch.trim().toLowerCase()
    return modules.filter((m) => {
      if (!q) return true
      return (
        m.name.toLowerCase().includes(q) ||
        m.module_type.toLowerCase().includes(q)
      )
    })
  }, [modules, leftSearch])

  const showDropHint = (msg: string) => {
    setDropHint(msg)
    window.setTimeout(() => setDropHint(null), 2500)
  }

  const handleAdd = async (contactName: string) => {
    if (!operable || contactsUnavailable || busy) return
    if (!owner) {
      setError('請先選擇擁有者')
      return
    }
    if (contactName === owner) {
      showDropHint('不能把自己加進自己的小名單')
      setNotice('不能把自己加進自己的小名單（Panel 端暫時保護）')
      return
    }
    if (contactNames.has(contactName)) {
      showDropHint('已在小名單')
      setNotice(`${contactName} 已在 ${owner} 的小名單`)
      return
    }

    setBusy(true)
    setError(null)
    try {
      const res = (await addContact(owner, contactName, REASON_MANUAL)) as {
        ok?: boolean
        error?: string
        contact?: ContactEntry
      }
      if (res && res.ok === false) {
        if (res.error === 'CONTACT_NOT_FOUND') {
          setError('這個名稱已不在總名單')
          await refreshRosterModules()
        } else {
          setError(res.error || '新增失敗')
        }
        await refreshOwnerContacts(owner)
        return
      }
      await refreshOwnerContacts(owner)
      setNotice(`已把 ${contactName} 加入 ${owner} 的小名單（原因：${REASON_MANUAL}）`)
    } catch (err) {
      if (isContactsRouteMissing(err)) {
        setContactsUnavailable(true)
      } else if (err instanceof HandshakeApiError && err.status === 403) {
        setError('權限不足，需要 operator 以上')
      } else {
        setError(err instanceof Error ? err.message : '交握沒有回應')
      }
    } finally {
      setBusy(false)
    }
  }

  const handleRemoveConfirmed = async (contactName: string) => {
    if (!operable || !owner || busy) return
    setBusy(true)
    setError(null)
    setConfirmRemove(null)
    try {
      const res = (await removeContact(contactName, owner, REASON_MANUAL)) as {
        ok?: boolean
        error?: string
        reason?: string
      }
      if (res && res.ok === false) {
        if (res.error === 'CONTACT_NOT_FOUND') {
          setError('小名單上已沒有這個名稱')
        } else {
          setError(res.error || '移除失敗')
        }
        await refreshOwnerContacts(owner)
        return
      }
      await refreshOwnerContacts(owner)
      setNotice(
        `已從 ${owner} 的小清單移除 ${contactName}（原因：${REASON_MANUAL}）`
      )
    } catch (err) {
      if (isContactsRouteMissing(err)) {
        setContactsUnavailable(true)
      } else if (err instanceof HandshakeApiError && err.status === 403) {
        setError('權限不足，需要 operator 以上')
      } else {
        setError(err instanceof Error ? err.message : '交握沒有回應')
      }
    } finally {
      setBusy(false)
    }
  }

  const runReassign = async (oldName: string, newName: string) => {
    if (!operable || !owner || busy) return
    if (!newName || newName === oldName) {
      setError('請選擇不同的新名稱')
      return
    }
    if (newName === owner) {
      setError('不能把自己加進自己的小名單（Panel 端暫時保護）')
      return
    }
    if (contactNames.has(newName) && newName !== oldName) {
      setError(`${newName} 已在小名單`)
      return
    }

    setBusy(true)
    setError(null)
    setReassignTarget(null)
    setReassignPick('')
    setPendingReassign(null)

    let removedOld = false
    try {
      const delRes = (await removeContact(oldName, owner, REASON_MANUAL)) as {
        ok?: boolean
        error?: string
      }
      if (delRes && delRes.ok === false) {
        setError(delRes.error === 'CONTACT_NOT_FOUND'
          ? '小名單上已沒有這個名稱'
          : delRes.error || '移除舊名稱失敗')
        await refreshOwnerContacts(owner)
        return
      }
      removedOld = true

      const addRes = (await addContact(owner, newName, REASON_MANUAL)) as {
        ok?: boolean
        error?: string
      }
      if (addRes && addRes.ok === false) {
        setPendingReassign({ owner, oldName, newName })
        setError(
          addRes.error === 'CONTACT_NOT_FOUND'
            ? `舊名稱已移除，新名稱還沒加入（這個名稱已不在總名單）`
            : `舊名稱已移除，新名稱還沒加入（${addRes.error || '新增失敗'}）`
        )
        if (addRes.error === 'CONTACT_NOT_FOUND') {
          await refreshRosterModules()
        }
        await refreshOwnerContacts(owner)
        return
      }

      await refreshOwnerContacts(owner)
      setNotice(
        `已把 ${oldName} 改指定為 ${newName}（原因：${REASON_MANUAL}）`
      )
    } catch (err) {
      if (!removedOld) {
        // DELETE 尚未成功：不可宣稱「舊名稱已移除」
        setPendingReassign(null)
        if (isContactsRouteMissing(err)) {
          setContactsUnavailable(true)
        } else {
          setError(
            err instanceof Error ? err.message : '移除舊名稱失敗'
          )
        }
      } else {
        setPendingReassign({ owner, oldName, newName })
        if (isContactsRouteMissing(err)) {
          setContactsUnavailable(true)
        } else {
          setError(
            err instanceof Error
              ? `舊名稱已移除，新名稱還沒加入（${err.message}）`
              : '舊名稱已移除，新名稱還沒加入'
          )
        }
      }
      await refreshOwnerContacts(owner)
    } finally {
      setBusy(false)
    }
  }

  const retryPendingAdd = async () => {
    if (!pendingReassign || busy) return
    const { owner: o, oldName, newName } = pendingReassign
    setBusy(true)
    setError(null)
    try {
      const addRes = (await addContact(o, newName, REASON_MANUAL)) as {
        ok?: boolean
        error?: string
      }
      if (addRes && addRes.ok === false) {
        setError(
          addRes.error === 'CONTACT_NOT_FOUND'
            ? '舊名稱已移除，新名稱還沒加入（這個名稱已不在總名單）'
            : `舊名稱已移除，新名稱還沒加入（${addRes.error || '新增失敗'}）`
        )
        if (addRes.error === 'CONTACT_NOT_FOUND') {
          await refreshRosterModules()
        }
        await refreshOwnerContacts(o)
        return
      }
      setPendingReassign(null)
      await refreshOwnerContacts(o)
      setNotice(`已把 ${oldName} 改指定為 ${newName}（原因：${REASON_MANUAL}）`)
    } catch (err) {
      setError(
        err instanceof Error
          ? `舊名稱已移除，新名稱還沒加入（${err.message}）`
          : '舊名稱已移除，新名稱還沒加入'
      )
    } finally {
      setBusy(false)
    }
  }

  const onDropZoneDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    if (!operable || contactsUnavailable) return
    setDragOver(true)
    const name = e.dataTransfer.getData('text/plain') || selectedLeft || ''
    if (name && name === owner) {
      setDropHint('不能把自己加進自己的小名單')
    } else if (name && contactNames.has(name)) {
      setDropHint('已在小名單')
    } else {
      setDropHint(null)
    }
  }

  const onDropZoneDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (!operable || contactsUnavailable) return
    const name = e.dataTransfer.getData('text/plain')
    if (!name) return
    if (name === owner) {
      showDropHint('不能把自己加進自己的小名單')
      setNotice('不能把自己加進自己的小名單（Panel 端暫時保護）')
      return
    }
    if (contactNames.has(name)) {
      showDropHint('已在小名單')
      setNotice(`${name} 已在 ${owner} 的小名單`)
      return
    }
    void handleAdd(name)
  }

  const onLeftKeyDown = (e: React.KeyboardEvent, name: string) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      setSelectedLeft(name)
      void handleAdd(name)
    }
  }

  if (!open) return null

  const reassignCandidates = modules.filter(
    (m) => m.name !== owner && m.name !== reassignTarget
  )

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={(e) => {
        // 嵌在模組詳細時避免點背景連詳細頁一起關
        e.stopPropagation()
        onClose()
      }}
      data-testid="contacts-assign-dialog"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="contacts-assign-title"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 id="contacts-assign-title" className="text-lg font-semibold text-foreground">
            小名單指派
          </h2>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="關閉">
            ×
          </Button>
        </div>

        {contactsUnavailable && (
          <div
            role="alert"
            className="border-b border-amber-500/30 bg-amber-500/10 px-5 py-3 text-sm text-amber-200"
          >
            交握尚未提供小名單功能
          </div>
        )}

        {(error || notice) && (
          <div className="space-y-2 border-b border-border px-5 py-3">
            {error && (
              <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-400">
                <span>{error}</span>
                {pendingReassign && (
                  <Button size="xs" onClick={() => void retryPendingAdd()} disabled={busy || !operable}>
                    重試加入
                  </Button>
                )}
              </div>
            )}
            {notice && (
              <div role="status" className="text-sm text-emerald-400">
                {notice}
              </div>
            )}
          </div>
        )}

        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
          {/* 左欄：總名單 */}
          <section className="flex min-h-[240px] flex-col p-4">
            <h3 className="mb-2 text-sm font-medium text-foreground">總名單（拖曳來源）</h3>
            <label htmlFor="contacts-assign-left-search" className="sr-only">
              搜尋總名單
            </label>
            <input
              id="contacts-assign-left-search"
              type="search"
              value={leftSearch}
              onChange={(e) => setLeftSearch(e.target.value)}
              placeholder="搜尋…"
              disabled={contactsUnavailable}
              className="mb-3 h-9 w-full rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none"
            />
            <div className="min-h-0 flex-1 space-y-1 overflow-auto">
              {filteredLeft.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground/60">
                  {modules.length === 0
                    ? '總名單是空的，先到名稱管理建立名稱'
                    : '沒有符合搜尋的名稱'}
                </p>
              ) : (
                filteredLeft.map((m) => (
                  <LeftNameRow
                    key={m.name}
                    module={m}
                    selected={selectedLeft === m.name}
                    disabled={!operable || contactsUnavailable || busy}
                    onSelect={() => setSelectedLeft(m.name)}
                    onAdd={() => void handleAdd(m.name)}
                    onKeyDown={(e) => onLeftKeyDown(e, m.name)}
                  />
                ))
              )}
            </div>
          </section>

          {/* 右欄：擁有者小名單 */}
          <section className="flex min-h-[240px] flex-col p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <label htmlFor="contacts-assign-owner" className="text-sm text-muted-foreground">
                擁有者
              </label>
              <select
                id="contacts-assign-owner"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                disabled={contactsUnavailable || modules.length === 0}
                className="h-9 min-w-[8rem] rounded-lg border border-border/50 bg-surface-0 px-2 text-sm text-foreground"
              >
                {modules.length === 0 && <option value="">（無模組）</option>}
                {modules.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div
              data-testid="contacts-assign-dropzone"
              onDragOver={onDropZoneDragOver}
              onDragLeave={() => {
                setDragOver(false)
                setDropHint(null)
              }}
              onDrop={onDropZoneDrop}
              className={`min-h-0 flex-1 overflow-auto rounded-lg border-2 border-dashed p-3 transition-colors ${
                dragOver
                  ? 'border-primary bg-primary/5'
                  : 'border-border/50 bg-surface-0/40'
              }`}
            >
              <div className="mb-2 text-sm text-muted-foreground">
                {owner ? `${owner} 的小名單（放開處）` : '小名單（放開處）'}
                {loadingOwner && <span className="ml-2 text-xs">載入中…</span>}
              </div>

              {(dropHint || (dragOver && dropHint)) && (
                <p className="mb-2 text-sm text-amber-300" role="status">
                  {dropHint}
                </p>
              )}

              {ownerContacts.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground/60">
                  小名單是空的，把左邊的名稱拖到這裡
                </p>
              ) : (
                <ul className="space-y-2">
                  {ownerContacts.map((c) => (
                    <li
                      key={c.name}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-1 px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${statusColors[c.status]}`}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-foreground">
                            {c.name}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            原因：{c.add_reason || REASON_MANUAL}
                            {' · '}
                            {statusLabels[c.status]}
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <Button
                          size="xs"
                          variant="ghost"
                          className="text-red-400 hover:bg-red-500/10 hover:text-red-300"
                          disabled={!operable || contactsUnavailable || busy}
                          onClick={() => setConfirmRemove(c.name)}
                        >
                          移除
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={!operable || contactsUnavailable || busy}
                          onClick={() => {
                            setReassignTarget(c.name)
                            setReassignPick('')
                          }}
                        >
                          重新指定
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* 移除確認 */}
      {confirmRemove && owner && (
        <ConfirmDialog
          title="確認移除"
          message={`從 ${owner} 的小名單移除 ${confirmRemove}？不會刪除 ${confirmRemove} 這個名稱`}
          confirmLabel="確定移除"
          onCancel={() => setConfirmRemove(null)}
          onConfirm={() => void handleRemoveConfirmed(confirmRemove)}
          busy={busy}
        />
      )}

      {/* 重新指定：選新名稱 */}
      {reassignTarget && owner && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"
          onClick={(e) => {
            e.stopPropagation()
            setReassignTarget(null)
          }}
        >
          <div
            className="w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-labelledby="reassign-title"
          >
            <h3 id="reassign-title" className="mb-3 text-base font-semibold text-foreground">
              重新指定 {reassignTarget}
            </h3>
            <p className="mb-3 text-sm text-muted-foreground">
              從總名單選新名稱。會先移除舊的，再加入新的（原因：{REASON_MANUAL}）。
            </p>
            <label htmlFor="reassign-pick" className="sr-only">
              新名稱
            </label>
            <select
              id="reassign-pick"
              value={reassignPick}
              onChange={(e) => setReassignPick(e.target.value)}
              className="mb-4 h-10 w-full rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground"
            >
              <option value="">選擇新名稱…</option>
              {reassignCandidates.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setReassignTarget(null)}>
                取消
              </Button>
              <Button
                size="sm"
                disabled={!reassignPick || busy}
                onClick={() => void runReassign(reassignTarget, reassignPick)}
              >
                確定
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function LeftNameRow({
  module,
  selected,
  disabled,
  onSelect,
  onAdd,
  onKeyDown,
}: {
  module: ModuleEntry
  selected: boolean
  disabled: boolean
  onSelect: () => void
  onAdd: () => void
  onKeyDown: (e: React.KeyboardEvent) => void
}) {
  return (
    <div
      role="option"
      aria-selected={selected}
      tabIndex={disabled ? -1 : 0}
      draggable={!disabled}
      onDragStart={(e) => {
        if (disabled) {
          e.preventDefault()
          return
        }
        e.dataTransfer.setData('text/plain', module.name)
        e.dataTransfer.effectAllowed = 'copy'
        onSelect()
      }}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      className={`flex items-center justify-between gap-2 rounded-md px-2 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        selected ? 'bg-primary/15' : 'hover:bg-surface-1'
      } ${disabled ? 'opacity-60' : 'cursor-grab'}`}
      data-testid={`contacts-assign-source-${module.name}`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className={`h-2 w-2 shrink-0 rounded-full ${statusColors[module.status]}`} />
        <span className="truncate font-medium text-foreground">{module.name}</span>
        <span className="truncate text-xs text-muted-foreground">{module.module_type}</span>
      </div>
      <Button
        size="xs"
        variant="outline"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation()
          onAdd()
        }}
      >
        加入→
      </Button>
    </div>
  )
}

function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm,
  busy,
}: {
  title: string
  message: string
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => void
  busy?: boolean
}) {
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        e.stopPropagation()
        onCancel()
      }}
    >
      <div
        className="w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-labelledby="confirm-remove-title"
      >
        <h3 id="confirm-remove-title" className="mb-2 text-base font-semibold text-foreground">
          {title}
        </h3>
        <p className="mb-4 text-sm text-muted-foreground">{message}</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            取消
          </Button>
          <Button
            size="sm"
            variant="destructive"
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

export { canOperate, REASON_MANUAL }
