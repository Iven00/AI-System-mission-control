'use client'

import { useState, useMemo } from 'react'
import { useHandshakeStore } from '@/store/handshake-store'
import type { HandshakeEventType } from '@/lib/handshake-types'

const EVENT_TYPE_LABELS: Record<string, string> = {
  'module.registered': '模組註冊',
  'module.deregistered': '模組取消註冊',
  'module.status_changed': '狀態變更',
  'module.heartbeat': '心跳',
  'name.created': '名稱建立',
  'name.deleted': '名稱刪除',
  'name.credential_revoked': '憑證撤銷',
  'contact.added': '聯絡人新增',
  'contact.removed': '聯絡人移除',
  'message.sent': '訊息送出',
  'message.delivered': '訊息送達',
  'message.failed': '訊息失敗',
  'ack.received': 'ACK 收到',
  'ack.timeout': 'ACK 逾時',
  'delivery.received': '交件收到',
  'param.changed': '參數變更',
  'connection.lost': '連線中斷',
  'connection.restored': '連線恢復',
}

const EVENT_TYPE_COLORS: Record<string, string> = {
  'module.registered': 'bg-green-500/15 text-green-400 border-green-500/30',
  'module.deregistered': 'bg-red-500/15 text-red-400 border-red-500/30',
  'module.status_changed': 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30',
  'module.heartbeat': 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
  'name.created': 'bg-blue-500/15 text-blue-400 border-blue-500/30',
  'name.deleted': 'bg-red-500/15 text-red-400 border-red-500/30',
  'name.credential_revoked': 'bg-orange-500/15 text-orange-400 border-orange-500/30',
  'contact.added': 'bg-green-500/15 text-green-400 border-green-500/30',
  'contact.removed': 'bg-red-500/15 text-red-400 border-red-500/30',
  'message.sent': 'bg-blue-500/15 text-blue-400 border-blue-500/30',
  'message.delivered': 'bg-green-500/15 text-green-400 border-green-500/30',
  'message.failed': 'bg-red-500/15 text-red-400 border-red-500/30',
  'ack.received': 'bg-green-500/15 text-green-400 border-green-500/30',
  'ack.timeout': 'bg-orange-500/15 text-orange-400 border-orange-500/30',
  'delivery.received': 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  'param.changed': 'bg-violet-500/15 text-violet-400 border-violet-500/30',
  'connection.lost': 'bg-red-500/15 text-red-400 border-red-500/30',
  'connection.restored': 'bg-green-500/15 text-green-400 border-green-500/30',
}

export function HandshakeLogsTab() {
  const { events } = useHandshakeStore()

  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [expandedEvent, setExpandedEvent] = useState<number | null>(null)

  // 取得所有事件類型
  const eventTypes = useMemo(() => {
    const types = new Set<string>()
    events.forEach((e) => types.add(e.type))
    return Array.from(types).sort()
  }, [events])

  // 過濾事件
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
    const date = new Date(timestamp)
    return date.toLocaleTimeString('zh-TW', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
  }

  const formatFullTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleString('zh-TW')
  }

  const getEventLabel = (type: string) =>
    EVENT_TYPE_LABELS[type] || type

  const getEventColor = (type: string) =>
    EVENT_TYPE_COLORS[type] || 'bg-slate-500/15 text-slate-400 border-slate-500/30'

  const formatData = (data: Record<string, unknown>) => {
    return JSON.stringify(data, null, 2)
  }

  return (
    <div className="p-4 h-full flex flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜尋事件..."
          className="px-3 py-1.5 bg-surface-1 border border-border rounded-lg text-sm text-foreground placeholder-muted-foreground focus:border-primary/50 focus:outline-none w-64"
        />

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-1.5 bg-surface-1 border border-border rounded-lg text-sm text-foreground focus:border-primary/50 focus:outline-none"
        >
          <option value="all">所有類型</option>
          {eventTypes.map((type) => (
            <option key={type} value={type}>
              {getEventLabel(type)}
            </option>
          ))}
        </select>

        <div className="flex-1" />

        <span className="text-xs text-muted-foreground">
          顯示 {filteredEvents.length} / {events.length} 筆事件
        </span>
      </div>

      {/* Event List */}
      <div className="flex-1 overflow-auto space-y-1">
        {filteredEvents.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground/60">
            {events.length === 0
              ? '尚無事件紀錄'
              : '沒有符合條件的事件'}
          </div>
        ) : (
          filteredEvents.map((event, index) => {
            const isExpanded = expandedEvent === index
            return (
              <div
                key={`${event.timestamp}-${index}`}
                className={`rounded-lg bg-card border ${
                  isExpanded ? 'border-primary/30' : 'border-border'
                }`}
              >
                <button
                  className="w-full px-3 py-2 flex items-center gap-3 text-left hover:bg-surface-1/50 transition-colors"
                  onClick={() =>
                    setExpandedEvent(isExpanded ? null : index)
                  }
                >
                  {/* Time */}
                  <span className="text-xs font-mono text-muted-foreground/70 w-20 shrink-0">
                    {formatTime(event.timestamp)}
                  </span>

                  {/* Type Badge */}
                  <span
                    className={`px-2 py-0.5 rounded-full border text-xs shrink-0 ${getEventColor(
                      event.type
                    )}`}
                  >
                    {getEventLabel(event.type)}
                  </span>

                  {/* Summary */}
                  <span className="text-sm text-muted-foreground truncate flex-1">
                    {summarizeEvent(event)}
                  </span>

                  {/* Expand Icon */}
                  <span
                    className={`text-muted-foreground/50 transition-transform ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                  >
                    ▼
                  </span>
                </button>

                {/* Expanded Content */}
                {isExpanded && (
                  <div className="px-3 pb-3 pt-1 border-t border-border">
                    <div className="text-xs text-muted-foreground mb-2">
                      {formatFullTime(event.timestamp)}
                    </div>
                    <pre className="text-xs font-mono text-foreground bg-surface-1 rounded-lg p-3 overflow-auto max-h-64">
                      {formatData(event.data)}
                    </pre>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

function summarizeEvent(event: { type: string; data: Record<string, unknown> }): string {
  const { type, data } = event

  switch (type) {
    case 'module.registered':
    case 'module.deregistered':
      return data.name ? String(data.name) : ''
    case 'module.status_changed':
      return data.name
        ? `${data.name}: ${data.old_status} → ${data.new_status}`
        : ''
    case 'module.heartbeat':
      return data.name ? String(data.name) : ''
    case 'name.created':
    case 'name.deleted':
    case 'name.credential_revoked':
      return data.name ? String(data.name) : ''
    case 'contact.added':
    case 'contact.removed':
      return data.module && data.target
        ? `${data.module} ↔ ${data.target}`
        : ''
    case 'message.sent':
    case 'message.delivered':
    case 'message.failed':
      return data.source && data.target
        ? `${data.source} → ${data.target}`
        : ''
    case 'ack.received':
    case 'ack.timeout':
      return data.ticket_id ? String(data.ticket_id) : ''
    case 'delivery.received':
      return data.delivery_id ? String(data.delivery_id) : ''
    case 'param.changed':
      return data.name
        ? `${data.name}: ${data.old_value} → ${data.new_value}`
        : ''
    default:
      return JSON.stringify(data).slice(0, 50)
  }
}
