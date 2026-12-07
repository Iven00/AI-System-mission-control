'use client'

import { useHandshakeStore } from '@/store/handshake-store'
import type { ConnectionStatus } from '@/lib/handshake-types'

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

  // 模組狀態統計
  const statusCounts = modules.reduce(
    (acc, m) => {
      acc[m.status] = (acc[m.status] || 0) + 1
      return acc
    },
    {} as Record<ConnectionStatus, number>
  )

  // 模組類型統計
  const typeCounts = modules.reduce(
    (acc, m) => {
      acc[m.module_type] = (acc[m.module_type] || 0) + 1
      return acc
    },
    {} as Record<string, number>
  )

  // 最近事件
  const recentEvents = events.slice(0, 5)

  return (
    <div className="p-4 space-y-6">
      {/* 系統狀態卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="已註冊模組"
          value={systemStatus?.registered_modules ?? modules.length}
          onClick={() => setActiveTab('modules')}
        />
        <StatCard
          label="已建立名稱"
          value={names.length}
          onClick={() => setActiveTab('names')}
        />
        <StatCard
          label="等待 ACK"
          value={systemStatus?.pending_acks ?? 0}
        />
        <StatCard
          label="進行中工作"
          value={systemStatus?.active_tasks ?? 0}
        />
      </div>

      {/* 模組狀態分佈 */}
      <div className="bg-card border border-border rounded-lg p-4">
        <h3 className="text-sm font-semibold text-foreground mb-3">
          模組狀態分佈
        </h3>
        <div className="flex flex-wrap gap-4">
          {(['ONLINE', 'SUSPECT', 'OFFLINE', 'STOPPED'] as ConnectionStatus[]).map(
            (status) => (
              <div key={status} className="flex items-center gap-2">
                <div
                  className={`w-3 h-3 rounded-full ${statusColors[status]}`}
                />
                <span className="text-sm text-muted-foreground">
                  {statusLabels[status]}
                </span>
                <span className="text-sm font-medium text-foreground">
                  {statusCounts[status] || 0}
                </span>
              </div>
            )
          )}
        </div>
      </div>

      {/* 模組類型分佈 */}
      <div className="bg-card border border-border rounded-lg p-4">
        <h3 className="text-sm font-semibold text-foreground mb-3">
          模組類型分佈
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Object.entries(typeCounts).map(([type, count]) => (
            <div
              key={type}
              className="flex items-center justify-between bg-surface-1 rounded-lg px-3 py-2"
            >
              <span className="text-sm text-muted-foreground capitalize">
                {type.replace('_', ' ')}
              </span>
              <span className="text-sm font-semibold text-foreground">
                {count}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 快速存取 - 上線模組 */}
      <div className="bg-card border border-border rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-foreground">
            上線模組
          </h3>
          <button
            onClick={() => setActiveTab('modules')}
            className="text-xs text-primary hover:underline"
          >
            查看全部
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
          {modules
            .filter((m) => m.status === 'ONLINE')
            .slice(0, 6)
            .map((module) => (
              <button
                key={module.name}
                onClick={() => {
                  setSelectedModule(module.name)
                  setActiveTab('modules')
                }}
                className="flex items-center gap-2 p-2 rounded-lg bg-surface-1 hover:bg-surface-2 transition-colors text-left"
              >
                <div className="w-2 h-2 rounded-full bg-green-500" />
                <div className="min-w-0">
                  <div className="text-sm font-medium text-foreground truncate">
                    {module.name}
                  </div>
                  <div className="text-xs text-muted-foreground capitalize">
                    {module.module_type.replace('_', ' ')}
                  </div>
                </div>
              </button>
            ))}
          {modules.filter((m) => m.status === 'ONLINE').length === 0 && (
            <div className="col-span-full text-sm text-muted-foreground/60 text-center py-4">
              目前沒有上線的模組
            </div>
          )}
        </div>
      </div>

      {/* 最近事件 */}
      <div className="bg-card border border-border rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-foreground">
            最近事件
          </h3>
          <button
            onClick={() => setActiveTab('logs')}
            className="text-xs text-primary hover:underline"
          >
            查看全部
          </button>
        </div>
        <div className="space-y-2">
          {recentEvents.map((event, i) => (
            <div
              key={`${event.timestamp}-${i}`}
              className="flex items-center gap-3 text-sm"
            >
              <span className="text-muted-foreground/60 text-xs font-mono">
                {new Date(event.timestamp).toLocaleTimeString()}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-xs">
                {event.type}
              </span>
              <span className="text-muted-foreground truncate">
                {JSON.stringify(event.data).slice(0, 60)}…
              </span>
            </div>
          ))}
          {recentEvents.length === 0 && (
            <div className="text-sm text-muted-foreground/60 text-center py-4">
              尚無事件紀錄
            </div>
          )}
        </div>
      </div>

      {/* 版本資訊 */}
      <div className="flex items-center gap-6 text-xs text-muted-foreground/60">
        <span>Registry 版本: {registryVersion}</span>
        <span>參數版本: {paramVersion}</span>
        {systemStatus?.pending_events !== undefined && (
          <span>待處理事件: {systemStatus.pending_events}</span>
        )}
      </div>
    </div>
  )
}

function StatCard({
  label,
  value,
  onClick,
}: {
  label: string
  value: number | string
  onClick?: () => void
}) {
  const Wrapper = onClick ? 'button' : 'div'
  return (
    <Wrapper
      onClick={onClick}
      className={`bg-card border border-border rounded-lg p-4 text-left ${
        onClick ? 'hover:border-primary/50 transition-colors cursor-pointer' : ''
      }`}
    >
      <div className="text-xs text-muted-foreground mb-1">{label}</div>
      <div className="text-2xl font-bold text-foreground tabular-nums">{value}</div>
    </Wrapper>
  )
}
