'use client'

import { useHandshakeStore } from '@/store/handshake-store'
import type { ConnectionStatus } from '@/lib/handshake-types'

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
    <div className="p-4 sm:p-6 space-y-6">
      {/* 系統摘要指標 */}
      <section aria-labelledby="system-metrics">
        <h2 id="system-metrics" className="sr-only">系統狀態指標</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            label="模組總數"
            value={systemStatus?.registered_modules ?? modules.length}
            onClick={() => setActiveTab('modules')}
            ariaLabel="檢視所有已註冊模組"
          />
          <StatCard
            label="名稱數量"
            value={names.length}
            onClick={() => setActiveTab('names')}
            ariaLabel="檢視名稱管理"
          />
          <StatCard
            label="等待確認"
            value={systemStatus?.pending_acks ?? 0}
          />
          <StatCard
            label="執行中工作"
            value={systemStatus?.active_tasks ?? 0}
          />
        </div>
      </section>

      {/* 模組狀態分佈 */}
      <section aria-labelledby="status-distribution" className="bg-card/50 border border-border/50 rounded-lg p-4">
        <h3 id="status-distribution" className="text-sm font-medium text-foreground mb-4">
          狀態分佈
        </h3>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {(['ONLINE', 'SUSPECT', 'OFFLINE', 'STOPPED'] as ConnectionStatus[]).map(
            (status) => (
              <div key={status} className="flex items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${statusColors[status]}`}
                  aria-hidden="true"
                />
                <span className="text-sm text-muted-foreground">
                  {statusLabels[status]}
                </span>
                <span className="text-sm font-semibold text-foreground tabular-nums">
                  {statusCounts[status] || 0}
                </span>
              </div>
            )
          )}
        </div>
      </section>

      {/* 模組類型分佈 */}
      {Object.keys(typeCounts).length > 0 && (
        <section aria-labelledby="type-distribution" className="bg-card/50 border border-border/50 rounded-lg p-4">
          <h3 id="type-distribution" className="text-sm font-medium text-foreground mb-4">
            類型分佈
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Object.entries(typeCounts).map(([type, count]) => (
              <div
                key={type}
                className="flex items-center justify-between bg-background/50 rounded-md px-3 py-2"
              >
                <span className="text-sm text-muted-foreground">
                  {type.replace(/_/g, ' ')}
                </span>
                <span className="text-sm font-semibold text-foreground tabular-nums">
                  {count}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 上線模組快速存取 */}
      <section aria-labelledby="online-modules" className="bg-card/50 border border-border/50 rounded-lg p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 id="online-modules" className="text-sm font-medium text-foreground">
            上線中模組
          </h3>
          <button
            type="button"
            onClick={() => setActiveTab('modules')}
            className="text-xs text-primary hover:text-primary/80 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded touch-action-manipulation"
          >
            查看全部
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {onlineModules.slice(0, 6).map((module) => (
            <button
              type="button"
              key={module.name}
              onClick={() => {
                setSelectedModule(module.name)
                setActiveTab('modules')
              }}
              className="flex items-center gap-3 p-3 rounded-md bg-background/50 text-left transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card touch-action-manipulation"
              aria-label={`檢視模組 ${module.name}`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-foreground truncate">
                  {module.name}
                </div>
                <div className="text-xs text-muted-foreground">
                  {module.module_type.replace(/_/g, ' ')}
                </div>
              </div>
            </button>
          ))}
        </div>
        {onlineModules.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-6">
            目前沒有上線的模組
          </p>
        )}
      </section>

      {/* 最近事件 */}
      <section aria-labelledby="recent-events" className="bg-card/50 border border-border/50 rounded-lg p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 id="recent-events" className="text-sm font-medium text-foreground">
            最近事件
          </h3>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className="text-xs text-primary hover:text-primary/80 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded touch-action-manipulation"
          >
            查看全部
          </button>
        </div>
        <div className="space-y-2" role="log" aria-live="polite">
          {recentEvents.map((event, i) => (
            <div
              key={`${event.timestamp}-${i}`}
              className="flex items-center gap-3 text-sm py-1"
            >
              <time
                dateTime={new Date(event.timestamp).toISOString()}
                className="text-muted-foreground text-xs font-mono tabular-nums shrink-0"
              >
                {new Intl.DateTimeFormat(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                }).format(new Date(event.timestamp))}
              </time>
              <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-xs shrink-0">
                {event.type}
              </span>
              <span className="text-muted-foreground truncate min-w-0">
                {JSON.stringify(event.data).slice(0, 60)}…
              </span>
            </div>
          ))}
        </div>
        {recentEvents.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-6">
            尚無事件紀錄
          </p>
        )}
      </section>

      {/* 版本資訊 */}
      <footer className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-muted-foreground">
        <span>Registry&nbsp;v{registryVersion}</span>
        <span>參數&nbsp;v{paramVersion}</span>
        {systemStatus?.pending_events !== undefined && (
          <span>待處理事件&nbsp;{systemStatus.pending_events}</span>
        )}
      </footer>
    </div>
  )
}

function StatCard({
  label,
  value,
  onClick,
  ariaLabel,
}: {
  label: string
  value: number | string
  onClick?: () => void
  ariaLabel?: string
}) {
  const interactive = !!onClick

  if (interactive) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className="bg-card/50 border border-border/50 rounded-lg p-4 text-left transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background touch-action-manipulation"
      >
        <div className="text-xs text-muted-foreground mb-1">{label}</div>
        <div className="text-2xl font-semibold text-foreground tabular-nums">{value}</div>
      </button>
    )
  }

  return (
    <div className="bg-card/50 border border-border/50 rounded-lg p-4">
      <div className="text-xs text-muted-foreground mb-1">{label}</div>
      <div className="text-2xl font-semibold text-foreground tabular-nums">{value}</div>
    </div>
  )
}
