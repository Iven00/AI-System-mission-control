'use client'

import { useState, useMemo, useCallback } from 'react'
import { useHandshakeStore } from '@/store/handshake-store'
import { Button } from '@/components/ui/button'
import type { ConnectionStatus, ModuleType, ModuleEntry } from '@/lib/handshake-types'
import { ModuleDetailModal } from './module-detail-modal'

const statusColors: Record<ConnectionStatus, string> = {
  ONLINE: 'bg-emerald-500',
  SUSPECT: 'bg-amber-500',
  OFFLINE: 'bg-zinc-500',
  STOPPED: 'bg-rose-500',
}

const statusBadgeStyles: Record<ConnectionStatus, string> = {
  ONLINE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  SUSPECT: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  OFFLINE: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
  STOPPED: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
}

const statusLabels: Record<ConnectionStatus, string> = {
  ONLINE: '上線',
  SUSPECT: '可疑',
  OFFLINE: '離線',
  STOPPED: '停止',
}

const typeLabels: Record<ModuleType, string> = {
  grok_bot: 'Grok Bot',
  cursor: 'Cursor',
  work_expansion: '工作展開',
  dispatch: '派工',
}

export function HandshakeModulesTab() {
  const { modules, selectedModule, setSelectedModule, registryVersion } =
    useHandshakeStore()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<ConnectionStatus | 'all'>('all')
  const [typeFilter, setTypeFilter] = useState<ModuleType | 'all'>('all')
  const [sortBy, setSortBy] = useState<'name' | 'status' | 'type' | 'last_heartbeat'>('name')
  const [sortAsc, setSortAsc] = useState(true)

  const filteredModules = useMemo(() => {
    let result = [...modules]

    if (search) {
      const q = search.toLowerCase()
      result = result.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.capabilities.some((c) => c.toLowerCase().includes(q))
      )
    }

    if (statusFilter !== 'all') {
      result = result.filter((m) => m.status === statusFilter)
    }

    if (typeFilter !== 'all') {
      result = result.filter((m) => m.module_type === typeFilter)
    }

    result.sort((a, b) => {
      let cmp = 0
      switch (sortBy) {
        case 'name':
          cmp = a.name.localeCompare(b.name)
          break
        case 'status':
          cmp = a.status.localeCompare(b.status)
          break
        case 'type':
          cmp = a.module_type.localeCompare(b.module_type)
          break
        case 'last_heartbeat':
          cmp =
            new Date(b.last_heartbeat_at).getTime() -
            new Date(a.last_heartbeat_at).getTime()
          break
      }
      return sortAsc ? cmp : -cmp
    })

    return result
  }, [modules, search, statusFilter, typeFilter, sortBy, sortAsc])

  const handleSort = (col: typeof sortBy) => {
    if (sortBy === col) {
      setSortAsc(!sortAsc)
    } else {
      setSortBy(col)
      setSortAsc(true)
    }
  }

  const formatTime = (iso: string) => {
    const date = new Date(iso)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMin = Math.floor(diffMs / 60000)
    const diffHour = Math.floor(diffMs / 3600000)
    const diffDay = Math.floor(diffMs / 86400000)

    if (diffMin < 1) return '剛剛'
    if (diffMin < 60) return `${diffMin} 分鐘前`
    if (diffHour < 24) return `${diffHour} 小時前`
    if (diffDay < 7) return `${diffDay} 天前`
    return date.toLocaleDateString()
  }

  const selectedModuleData = modules.find((m) => m.name === selectedModule)

  return (
    <div className="p-3 sm:p-4 h-full flex flex-col">
      {/* 工具列 */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3 mb-4">
        {/* 搜尋 */}
        <div className="relative w-full sm:w-64">
          <label htmlFor="module-search" className="sr-only">搜尋模組</label>
          <input
            id="module-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜尋名稱或能力…"
            autoComplete="off"
            spellCheck={false}
            className="w-full px-3 py-2 min-h-[44px] bg-background border border-border/50 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background touch-action-manipulation"
          />
        </div>

        {/* 過濾器群組 */}
        <div className="flex gap-2">
          <label htmlFor="status-filter" className="sr-only">狀態過濾</label>
          <select
            id="status-filter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as ConnectionStatus | 'all')
            }
            className="flex-1 sm:flex-none px-3 py-2 min-h-[44px] bg-background border border-border/50 rounded-lg text-sm text-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 cursor-pointer touch-action-manipulation"
          >
            <option value="all">所有狀態</option>
            <option value="ONLINE">上線</option>
            <option value="SUSPECT">可疑</option>
            <option value="OFFLINE">離線</option>
            <option value="STOPPED">停止</option>
          </select>

          <label htmlFor="type-filter" className="sr-only">類型過濾</label>
          <select
            id="type-filter"
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as ModuleType | 'all')
            }
            className="flex-1 sm:flex-none px-3 py-2 min-h-[44px] bg-background border border-border/50 rounded-lg text-sm text-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 cursor-pointer touch-action-manipulation"
          >
            <option value="all">所有類型</option>
            <option value="grok_bot">Grok Bot</option>
            <option value="cursor">Cursor</option>
            <option value="work_expansion">工作展開</option>
            <option value="dispatch">派工</option>
          </select>
        </div>

        <div className="hidden sm:block flex-1" />

        <output className="text-xs text-muted-foreground text-center sm:text-right tabular-nums">
          {filteredModules.length}&nbsp;/&nbsp;{modules.length} 個模組 · v{registryVersion}
        </output>
      </div>

      {/* 模組列表 - 行動裝置使用卡片，桌面使用表格 */}
      <div className="flex-1 overflow-auto">
        {filteredModules.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center py-12 text-muted-foreground/60">
              {search || statusFilter !== 'all' || typeFilter !== 'all'
                ? '沒有符合條件的模組'
                : '目前沒有已註冊的模組'}
            </div>
          </div>
        ) : (
          <>
            {/* 行動裝置卡片列表 */}
            <div className="sm:hidden space-y-3">
              {filteredModules.map((module) => (
                <ModuleCard
                  key={module.name}
                  module={module}
                  onSelect={() => setSelectedModule(module.name)}
                  formatTime={formatTime}
                />
              ))}
            </div>

            {/* 桌面表格 */}
            <div className="hidden sm:block border border-border rounded-lg bg-card">
              <table className="w-full text-sm">
                <thead className="bg-surface-1 sticky top-0">
                  <tr>
                    <SortableHeader
                      label="名稱"
                      field="name"
                      current={sortBy}
                      asc={sortAsc}
                      onSort={handleSort}
                    />
                    <SortableHeader
                      label="類型"
                      field="type"
                      current={sortBy}
                      asc={sortAsc}
                      onSort={handleSort}
                    />
                    <SortableHeader
                      label="狀態"
                      field="status"
                      current={sortBy}
                      asc={sortAsc}
                      onSort={handleSort}
                    />
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                      能力
                    </th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                      通道
                    </th>
                    <SortableHeader
                      label="最後心跳"
                      field="last_heartbeat"
                      current={sortBy}
                      asc={sortAsc}
                      onSort={handleSort}
                    />
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredModules.map((module) => (
                    <tr
                      key={module.name}
                      className="border-t border-border hover:bg-surface-1/50 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              statusColors[module.status]
                            }`}
                          />
                          <span className="font-medium text-foreground truncate max-w-[200px]">
                            {module.name}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs whitespace-nowrap">
                          {typeLabels[module.module_type]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs whitespace-nowrap ${
                            statusBadgeStyles[module.status]
                          }`}
                        >
                          {statusLabels[module.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1 max-w-[200px]">
                          {module.capabilities.slice(0, 3).map((cap) => (
                            <span
                              key={cap}
                              className="px-1.5 py-0.5 rounded bg-surface-2 text-muted-foreground text-xs"
                            >
                              {cap}
                            </span>
                          ))}
                          {module.capabilities.length > 3 && (
                            <span className="text-xs text-muted-foreground/60">
                              +{module.capabilities.length - 3}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1 max-w-[150px]">
                          {module.channels.slice(0, 2).map((ch) => (
                            <span
                              key={ch}
                              className="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 text-xs"
                            >
                              {ch}
                            </span>
                          ))}
                          {module.channels.length > 2 && (
                            <span className="text-xs text-muted-foreground/60">
                              +{module.channels.length - 2}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap tabular-nums">
                        {formatTime(module.last_heartbeat_at)}
                      </td>
                      <td className="px-4 py-3">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-[36px]"
                          onClick={() => setSelectedModule(module.name)}
                        >
                          詳細
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* 模組詳細 Modal */}
      {selectedModuleData && (
        <ModuleDetailModal
          module={selectedModuleData}
          onClose={() => setSelectedModule(null)}
        />
      )}
    </div>
  )
}

/**
 * 行動裝置模組卡片
 */
function ModuleCard({
  module,
  onSelect,
  formatTime,
}: {
  module: ModuleEntry
  onSelect: () => void
  formatTime: (iso: string) => string
}) {
  return (
    <div className="bg-card border border-border rounded-lg p-4">
      {/* 標題列 */}
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              statusColors[module.status]
            }`}
          />
          <h3 className="font-semibold text-foreground truncate">
            {module.name}
          </h3>
        </div>
        <span
          className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full border text-xs ${
            statusBadgeStyles[module.status]
          }`}
        >
          {statusLabels[module.status]}
        </span>
      </div>

      {/* 資訊列 */}
      <div className="space-y-2 mb-3">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground shrink-0">類型:</span>
          <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs">
            {typeLabels[module.module_type]}
          </span>
        </div>

        {module.capabilities.length > 0 && (
          <div className="flex items-start gap-2 text-sm">
            <span className="text-muted-foreground shrink-0">能力:</span>
            <div className="flex flex-wrap gap-1">
              {module.capabilities.slice(0, 4).map((cap) => (
                <span
                  key={cap}
                  className="px-1.5 py-0.5 rounded bg-surface-2 text-muted-foreground text-xs"
                >
                  {cap}
                </span>
              ))}
              {module.capabilities.length > 4 && (
                <span className="text-xs text-muted-foreground/60">
                  +{module.capabilities.length - 4}
                </span>
              )}
            </div>
          </div>
        )}

        {module.channels.length > 0 && (
          <div className="flex items-start gap-2 text-sm">
            <span className="text-muted-foreground shrink-0">通道:</span>
            <div className="flex flex-wrap gap-1">
              {module.channels.map((ch) => (
                <span
                  key={ch}
                  className="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 text-xs"
                >
                  {ch}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">最後心跳:</span>
          <span className="text-foreground tabular-nums">
            {formatTime(module.last_heartbeat_at)}
          </span>
        </div>
      </div>

      {/* 操作按鈕 */}
      <Button
        variant="secondary"
        size="sm"
        className="w-full min-h-[44px]"
        onClick={onSelect}
      >
        查看詳細
      </Button>
    </div>
  )
}

function SortableHeader({
  label,
  field,
  current,
  asc,
  onSort,
}: {
  label: string
  field: string
  current: string
  asc: boolean
  onSort: (field: any) => void
}) {
  const isActive = current === field
  return (
    <th
      className="px-4 py-3 text-left font-medium text-muted-foreground cursor-pointer hover:text-foreground select-none whitespace-nowrap"
      onClick={() => onSort(field)}
    >
      <div className="flex items-center gap-1">
        {label}
        {isActive && (
          <span className="text-primary">{asc ? '↑' : '↓'}</span>
        )}
      </div>
    </th>
  )
}
