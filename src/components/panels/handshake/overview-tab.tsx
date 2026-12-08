'use client'

import { useHandshakeStore } from '@/store/handshake-store'
import type { ConnectionStatus } from '@/lib/handshake-types'

const statusConfig: Record<ConnectionStatus, { dot: string; badge: string; label: string }> = {
  ONLINE: { dot: 'bg-emerald-500', badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', label: '上線' },
  SUSPECT: { dot: 'bg-amber-500', badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30', label: '可疑' },
  OFFLINE: { dot: 'bg-zinc-500', badge: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30', label: '離線' },
  STOPPED: { dot: 'bg-rose-500', badge: 'bg-rose-500/15 text-rose-400 border-rose-500/30', label: '停止' },
}

export function HandshakeOverviewTab() {
  const {
    modules,
    names,
    systemStatus,
    registryVersion,
    paramVersion,
    events,
    setActiveTab,
    setSelectedModule,
  } = useHandshakeStore()

  const statusCounts = modules.reduce(
    (acc, m) => {
      acc[m.status] = (acc[m.status] || 0) + 1
      return acc
    },
    {} as Record<ConnectionStatus, number>
  )

  const typeCounts = modules.reduce(
    (acc, m) => {
      acc[m.module_type] = (acc[m.module_type] || 0) + 1
      return acc
    },
    {} as Record<string, number>
  )

  const recentEvents = events.slice(0, 5)
  const onlineModules = modules.filter((m) => m.status === 'ONLINE')

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* 核心指標 - 使用大數字突出重點 */}
      <section aria-labelledby="metrics-heading">
        <h2 id="metrics-heading" className="sr-only">系統狀態指標</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <MetricCard
            value={systemStatus?.registered_modules ?? modules.length}
            label="已註冊模組"
            onClick={() => setActiveTab('modules')}
            accent="primary"
          />
          <MetricCard
            value={names.length}
            label="名稱數量"
            onClick={() => setActiveTab('names')}
          />
          <MetricCard
            value={systemStatus?.pending_acks ?? 0}
            label="待確認"
            accent={systemStatus?.pending_acks ? 'warning' : undefined}
          />
          <MetricCard
            value={systemStatus?.active_tasks ?? 0}
            label="執行中"
            accent={systemStatus?.active_tasks ? 'info' : undefined}
          />
        </div>
      </section>

      {/* 狀態分佈 - 緊湊的狀態列 */}
      <section aria-labelledby="status-heading" className="rounded-xl border border-border/50 bg-surface-0/50 p-4">
        <h3 id="status-heading" className="mb-3 text-sm font-medium text-foreground">
          模組狀態
        </h3>
        <div className="flex flex-wrap gap-4">
          {(['ONLINE', 'SUSPECT', 'OFFLINE', 'STOPPED'] as ConnectionStatus[]).map((status) => {
            const config = statusConfig[status]
            const count = statusCounts[status] || 0
            return (
              <button
                type="button"
                key={status}
                onClick={() => setActiveTab('modules')}
                className="flex items-center gap-2 rounded-lg px-3 py-1.5 transition-colors hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-0 touch-action-manipulation"
                aria-label={`${config.label} ${count} 個模組，點擊查看`}
              >
                <span className={`h-2 w-2 rounded-full ${config.dot}`} aria-hidden="true" />
                <span className="text-sm text-muted-foreground">{config.label}</span>
                <span className="tabular-nums text-sm font-semibold text-foreground">{count}</span>
              </button>
            )
          })}
        </div>
      </section>

      {/* 類型分佈 */}
      {Object.keys(typeCounts).length > 0 && (
        <section aria-labelledby="type-heading" className="rounded-xl border border-border/50 bg-surface-0/50 p-4">
          <h3 id="type-heading" className="mb-3 text-sm font-medium text-foreground">
            模組類型
          </h3>
          <div className="flex flex-wrap gap-2">
            {Object.entries(typeCounts).map(([type, count]) => (
              <span
                key={type}
                className="inline-flex items-center gap-1.5 rounded-md border border-border/50 bg-surface-1 px-2.5 py-1"
              >
                <span className="text-xs text-muted-foreground">{type.replace(/_/g, ' ')}</span>
                <span className="tabular-nums text-xs font-medium text-foreground">{count}</span>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* 兩欄佈局：上線模組 + 最近事件 */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 上線模組 */}
        <section aria-labelledby="online-heading" className="rounded-xl border border-border/50 bg-surface-0/50 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 id="online-heading" className="text-sm font-medium text-foreground">
              上線中
              {onlineModules.length > 0 && (
                <span className="ml-2 tabular-nums text-muted-foreground">
                  {onlineModules.length}
                </span>
              )}
            </h3>
            {onlineModules.length > 6 && (
              <button
                type="button"
                onClick={() => setActiveTab('modules')}
                className="text-xs text-primary hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded touch-action-manipulation"
              >
                查看全部
              </button>
            )}
          </div>
          
          {onlineModules.length === 0 ? (
            <EmptyState message="目前沒有上線的模組" />
          ) : (
            <ul className="space-y-1" role="list">
              {onlineModules.slice(0, 6).map((module) => (
                <li key={module.name}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedModule(module.name)
                      setActiveTab('modules')
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-0 touch-action-manipulation"
                    aria-label={`模組 ${module.name}，類型 ${module.module_type}`}
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {module.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {module.module_type.replace(/_/g, ' ')}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 最近事件 */}
        <section aria-labelledby="events-heading" className="rounded-xl border border-border/50 bg-surface-0/50 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 id="events-heading" className="text-sm font-medium text-foreground">
              最近事件
            </h3>
            {events.length > 5 && (
              <button
                type="button"
                onClick={() => setActiveTab('logs')}
                className="text-xs text-primary hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded touch-action-manipulation"
              >
                查看全部
              </button>
            )}
          </div>
          
          {recentEvents.length === 0 ? (
            <EmptyState message="尚無事件紀錄" />
          ) : (
            <ul className="space-y-1" role="log" aria-live="polite">
              {recentEvents.map((event, i) => (
                <li
                  key={`${event.timestamp}-${i}`}
                  className="flex items-baseline gap-3 rounded-lg px-2 py-1.5"
                >
                  <time
                    dateTime={new Date(event.timestamp).toISOString()}
                    className="shrink-0 tabular-nums text-xs text-muted-foreground/70"
                  >
                    {new Intl.DateTimeFormat(undefined, {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    }).format(new Date(event.timestamp))}
                  </time>
                  <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">
                    {event.type.split('.').pop()}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                    {typeof event.data === 'object' && event.data !== null && 'name' in event.data
                      ? String(event.data.name)
                      : JSON.stringify(event.data).slice(0, 40)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* 底部版本資訊 */}
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground/70">
        <span>Registry v{registryVersion}</span>
        <span className="hidden sm:inline text-border">|</span>
        <span>參數 v{paramVersion}</span>
        {systemStatus?.pending_events !== undefined && systemStatus.pending_events > 0 && (
          <>
            <span className="hidden sm:inline text-border">|</span>
            <span className="text-warning">待處理事件 {systemStatus.pending_events}</span>
          </>
        )}
      </footer>
    </div>
  )
}

function MetricCard({
  value,
  label,
  onClick,
  accent,
}: {
  value: number | string
  label: string
  onClick?: () => void
  accent?: 'primary' | 'warning' | 'info'
}) {
  const accentStyles = {
    primary: 'border-primary/30 bg-primary/5',
    warning: 'border-warning/30 bg-warning/5',
    info: 'border-info/30 bg-info/5',
  }

  const baseClasses = `rounded-xl border p-4 transition-all ${
    accent ? accentStyles[accent] : 'border-border/50 bg-surface-0/50'
  }`

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${baseClasses} text-left hover:border-primary/50 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background touch-action-manipulation`}
        aria-label={`${label}: ${value}，點擊查看詳情`}
      >
        <div className="tabular-nums text-2xl font-bold text-foreground md:text-3xl">{value}</div>
        <div className="mt-1 text-xs text-muted-foreground">{label}</div>
      </button>
    )
  }

  return (
    <div className={baseClasses}>
      <div className="tabular-nums text-2xl font-bold text-foreground md:text-3xl">{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{label}</div>
    </div>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex min-h-[120px] items-center justify-center rounded-lg border border-dashed border-border/50 bg-surface-1/30">
      <p className="text-sm text-muted-foreground/60">{message}</p>
    </div>
  )
}
