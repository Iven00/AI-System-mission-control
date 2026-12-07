'use client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { useHandshakeStore } from '@/store/handshake-store'
import { listContacts, addContact, removeContact } from '@/lib/handshake-client'
import type { ModuleEntry, ContactEntry, ConnectionStatus } from '@/lib/handshake-types'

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
  const [activeTab, setActiveTab] = useState<'info' | 'contacts' | 'stats'>('info')
  const [loading, setLoading] = useState(false)
  const [addingContact, setAddingContact] = useState(false)
  const [newContactName, setNewContactName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const moduleContacts = contacts[module.name] || []

  // 載入小清單
  useEffect(() => {
    const loadContacts = async () => {
      setLoading(true)
      try {
        const res = await listContacts(module.name)
        setContacts(module.name, res.contacts)
      } catch {
        // 小清單 API 可能尚未實作
      } finally {
        setLoading(false)
      }
    }
    loadContacts()
  }, [module.name, setContacts])

  const handleAddContact = async () => {
    if (!newContactName.trim()) return
    setError(null)
    try {
      const res = await addContact(
        module.name,
        newContactName.trim(),
        'manual'
      )
      setContacts(module.name, [...moduleContacts, res.contact])
      setNewContactName('')
      setAddingContact(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : '新增失敗')
    }
  }

  const handleRemoveContact = async (targetName: string) => {
    try {
      await removeContact(targetName, module.name, 'manual')
      setContacts(
        module.name,
        moduleContacts.filter((c) => c.name !== targetName)
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : '移除失敗')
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
              {error && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
                  {error}
                </div>
              )}

              {/* 新增聯絡人 */}
              <div className="flex items-center gap-2">
                {addingContact ? (
                  <>
                    <input
                      type="text"
                      value={newContactName}
                      onChange={(e) => setNewContactName(e.target.value)}
                      placeholder="輸入模組名稱..."
                      className="flex-1 px-3 py-1.5 bg-surface-1 border border-border rounded-lg text-sm text-foreground placeholder-muted-foreground focus:border-primary/50 focus:outline-none"
                      autoFocus
                    />
                    <Button size="sm" onClick={handleAddContact}>
                      新增
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setAddingContact(false)}
                    >
                      取消
                    </Button>
                  </>
                ) : (
                  <Button size="sm" onClick={() => setAddingContact(true)}>
                    新增聯絡人
                  </Button>
                )}
              </div>

              {/* 聯絡人清單 */}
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
                            {contact.add_reason || '手動加入'}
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
                        onClick={() => handleRemoveContact(contact.name)}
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
