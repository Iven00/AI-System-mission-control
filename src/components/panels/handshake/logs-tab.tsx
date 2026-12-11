'use client'

import { useState, useMemo } from 'react'
import { useHandshakeStore } from '@/store/handshake-store'

const EVENT_TYPE_CONFIG: Record<string, { label: string; badge: string }> = {
  'module.registered': { label: '模組註冊', badge: 'bg-success/15 text-success border-success/30' },
  'module.deregistered': { label: '取消註冊', badge: 'bg-destructive/15 text-destructive border-destructive/30' },
  'module.status_changed': { label: '狀態變更', badge: 'bg-warning/15 text-warning border-warning/30' },
  'module.heartbeat': { label: '心跳', badge: 'bg-info/15 text-info border-info/30' },
  'name.created': { label: '名稱建立', badge: 'bg-primary/15 text-primary border-primary/30' },
  'name.deleted': { label: '名稱刪除', badge: 'bg-destructive/15 text-destructive border-destructive/30' },
  'name.credential_revoked': { label: '憑證撤銷', badge: 'bg-warning/15 text-warning border-warning/30' },
  'contact.added': { label: '聯絡人新增', badge: 'bg-success/15 text-success border-success/30' },
  'contact.removed': { label: '聯絡人移除', badge: 'bg-destructive/15 text-destructive border-destructive/30' },
  'message.sent': { label: '訊息送出', badge: 'bg-primary/15 text-primary border-primary/30' },
  'message.delivered': { label: '訊息送達', badge: 'bg-success/15 text-success border-success/30' },
  'message.failed': { label: '訊息失敗', badge: 'bg-destructive/15 text-destructive border-destructive/30' },
  'ack.received': { label: 'ACK 收到', badge: 'bg-success/15 text-success border-success/30' },
  'ack.timeout': { label: 'ACK 逾時', badge: 'bg-warning/15 text-warning border-warning/30' },
  'delivery.received': { label: '交件收到', badge: 'bg-void-violet/15 text-void-violet border-void-violet/30' },
  'param.changed': { label: '參數變更', badge: 'bg-void-violet/15 text-void-violet border-void-violet/30' },
  'connection.lost': { label: '連線中斷', badge: 'bg-destructive/15 text-destructive border-destructive/30' },
  'connection.restored': { label: '連線恢復', badge: 'bg-success/15 text-success border-success/30' },
}

export function HandshakeLogsTab() {
  const { events } = useHandshakeStore()

  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [expandedEvent, setExpandedEvent] = useState<number | null>(null)

  const eventTypes = useMemo(() => {
    const types = new Set<string>()
    events.forEach((e) => types.add(e.type))
    return Array.from(types).sort()
  }, [events])

  const filteredEvents = useMemo(() => {
    let result = [...events]

    if (typeFilter !== 'all') {
      result = result.filter((e) => e.type === typeFilter)
    }

    if (search) {
      const q = search.toLowerCase()
      result = result.filter(
        (e) =>
          e.type.toLowerCase().includes(q) ||
          JSON.stringify(e.data).toLowerCase().includes(q)
      )
    }

    return result
  }, [events, typeFilter, search])

  const formatTime = (timestamp: number) => {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(timestamp))
  }

  const formatFullTime = (timestamp: number) => {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(timestamp))
  }

  const getEventConfig = (type: string) =>
    EVENT_TYPE_CONFIG[type] || { label: type, badge: 'bg-surface-1 text-muted-foreground border-border/50' }

  const summarizeEvent = (event: { type: string; data: Record<string, unknown> }): string => {
    const { type, data } = event

    switch (type) {
      case 'module.registered':
      case 'module.deregistered':
        return data.name ? String(data.name) : ''
      case 'module.status_changed':
        return data.name ? `${data.name}: ${data.old_status} → ${data.new_status}` : ''
      case 'module.heartbeat':
        return data.name ? String(data.name) : ''
      case 'name.created':
      case 'name.deleted':
      case 'name.credential_revoked':
        return data.name ? String(data.name) : ''
      case 'contact.added':
      case 'contact.removed':
        return data.module && data.target ? `${data.module} ↔ ${data.target}` : ''
      case 'message.sent':
      case 'message.delivered':
      case 'message.failed':
        return data.source && data.target ? `${data.source} → ${data.target}` : ''
      case 'ack.received':
      case 'ack.timeout':
        return data.ticket_id ? String(data.ticket_id) : ''
      case 'delivery.received':
        return data.delivery_id ? String(data.delivery_id) : ''
      case 'param.changed':
        return data.name ? `${data.name}: ${data.old_value} → ${data.new_value}` : ''
      default:
        return JSON.stringify(data).slice(0, 40)
    }
  }

  return (
    <div className="flex h-full flex-col p-4 md:p-6">
      {/* 工具列 */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <label htmlFor="log-search" className="sr-only">搜尋事件</label>
          <input
            id="log-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜尋事件…"
            autoComplete="off"
            spellCheck={false}
            className="h-10 w-full rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:max-w-xs touch-action-manipulation"
          />

          <label htmlFor="type-filter" className="sr-only">類型過濾</label>
          <select
            id="type-filter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-10 rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 cursor-pointer touch-action-manipulation"
          >
            <option value="all">所有類型</option>
            {eventTypes.map((type) => (
              <option key={type} value={type}>
                {getEventConfig(type).label}
              </option>
            ))}
          </select>
        </div>

        <output className="tabular-nums text-xs text-muted-foreground">
          {filteredEvents.length} / {events.length} 筆事件
        </output>
      </div>

      {/* 事件列表 */}
      <div className="flex-1 space-y-1 overflow-auto" role="log" aria-live="polite">
        {filteredEvents.length === 0 ? (
          <div className="flex h-full min-h-[200px] items-center justify-center rounded-xl border border-dashed border-border/50 bg-surface-0/30">
            <p className="text-sm text-muted-foreground/60">
              {events.length === 0 ? '尚無事件紀錄' : '沒有符合條件的事件'}
            </p>
          </div>
        ) : (
          filteredEvents.map((event, index) => {
            const isExpanded = expandedEvent === index
            const config = getEventConfig(event.type)

            return (
              <article
                key={`${event.timestamp}-${index}`}
                className={`rounded-lg border transition-colors ${
                  isExpanded ? 'border-primary/30 bg-surface-0' : 'border-border/50 bg-surface-0/50'
                }`}
              >
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-surface-1/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary touch-action-manipulation"
                  onClick={() => setExpandedEvent(isExpanded ? null : index)}
                  aria-expanded={isExpanded}
                  aria-controls={`event-details-${index}`}
                >
                  <time
                    dateTime={new Date(event.timestamp).toISOString()}
                    className="w-16 shrink-0 tabular-nums text-xs text-muted-foreground/70"
                  >
                    {formatTime(event.timestamp)}
                  </time>

                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${config.badge}`}>
                    {config.label}
                  </span>

                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                    {summarizeEvent(event)}
                  </span>

                  <span
                    className={`shrink-0 text-muted-foreground/50 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  >
                    ▼
                  </span>
                </button>

                {isExpanded && (
                  <div
                    id={`event-details-${index}`}
                    className="border-t border-border/50 px-3 pb-3 pt-2"
                  >
                    <div className="mb-2 text-xs text-muted-foreground">
                      {formatFullTime(event.timestamp)}
                    </div>
                    <pre className="max-h-64 overflow-auto rounded-lg bg-surface-1 p-3 font-mono text-xs text-foreground">
                      {JSON.stringify(event.data, null, 2)}
                    </pre>
                  </div>
                )}
              </article>
            )
          })
        )}
      </div>
    </div>
  )
}
