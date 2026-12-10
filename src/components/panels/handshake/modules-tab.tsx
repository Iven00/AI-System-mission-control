'use client'

import { useState, useMemo } from 'react'
import { useHandshakeStore } from '@/store/handshake-store'
import { useMissionControl } from '@/store'
import { Button } from '@/components/ui/button'
import type { ConnectionStatus, ModuleType, ModuleEntry } from '@/lib/handshake-types'
import { ModuleDetailModal } from './module-detail-modal'
import { ContactsAssignDialog, canOperate } from './contacts-assign-dialog'

const statusConfig: Record<ConnectionStatus, { dot: string; badge: string; label: string }> = {
  ONLINE: { dot: 'bg-emerald-500', badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', label: '上線' },
  SUSPECT: { dot: 'bg-amber-500', badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30', label: '可疑' },
  OFFLINE: { dot: 'bg-zinc-500', badge: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30', label: '離線' },
  STOPPED: { dot: 'bg-rose-500', badge: 'bg-rose-500/15 text-rose-400 border-rose-500/30', label: '停止' },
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
  const currentUser = useMissionControl((s) => s.currentUser)
  const operable = canOperate(currentUser?.role)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<ConnectionStatus | 'all'>('all')
  const [typeFilter, setTypeFilter] = useState<ModuleType | 'all'>('all')
  const [sortBy, setSortBy] = useState<'name' | 'status' | 'type' | 'last_heartbeat'>('name')
  const [sortAsc, setSortAsc] = useState(true)
  const [assignOpen, setAssignOpen] = useState(false)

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
          cmp = new Date(b.last_heartbeat_at).getTime() - new Date(a.last_heartbeat_at).getTime()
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
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
  }

  const selectedModuleData = modules.find((m) => m.name === selectedModule)

  return (
    <div className="flex h-full flex-col p-4 md:p-6">
      {/* 工具列 */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          {/* 搜尋 */}
          <div className="relative flex-1 sm:max-w-xs">
            <label htmlFor="module-search" className="sr-only">搜尋模組</label>
            <input
              id="module-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜尋名稱或能力…"
              autoComplete="off"
              spellCheck={false}
              className="h-10 w-full rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background touch-action-manipulation"
            />
          </div>

          {/* 過濾器 */}
          <div className="flex gap-2">
            <label htmlFor="status-filter" className="sr-only">狀態過濾</label>
            <select
              id="status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ConnectionStatus | 'all')}
              className="h-10 rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 cursor-pointer touch-action-manipulation"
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
              onChange={(e) => setTypeFilter(e.target.value as ModuleType | 'all')}
              className="h-10 rounded-lg border border-border/50 bg-surface-0 px-3 text-sm text-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 cursor-pointer touch-action-manipulation"
            >
              <option value="all">所有類型</option>
              <option value="grok_bot">Grok Bot</option>
              <option value="cursor">Cursor</option>
              <option value="work_expansion">工作展開</option>
              <option value="dispatch">派工</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setAssignOpen(true)}
            title={
              operable
                ? '開啟小名單指派'
                : 'viewer 可檢視；拖曳與寫入按鈕會停用'
            }
            data-testid="open-contacts-assign"
          >
            小名單指派
          </Button>
          <output className="tabular-nums text-xs text-muted-foreground">
            {filteredModules.length} / {modules.length} 個模組
            {registryVersion > 0 ? ` · v${registryVersion}` : ''}
          </output>
        </div>
      </div>

      {/* 內容區 */}
      <div className="flex-1 overflow-auto">
        {filteredModules.length === 0 ? (
          <EmptyState
            message={
              search || statusFilter !== 'all' || typeFilter !== 'all'
                ? '沒有符合條件的模組'
                : '目前沒有已註冊的模組'
            }
          />
        ) : (
          <>
            {/* 行動裝置卡片 */}
            <div className="space-y-3 md:hidden">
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
            <div className="hidden rounded-xl border border-border/50 bg-surface-0/50 md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/50">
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
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                      能力
                    </th>
                    <SortableHeader
                      label="最後心跳"
                      field="last_heartbeat"
                      current={sortBy}
                      asc={sortAsc}
                      onSort={handleSort}
                    />
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                      <span className="sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {filteredModules.map((module) => {
                    const config = statusConfig[module.status]
                    return (
                      <tr
                        key={module.name}
                        className="transition-colors hover:bg-surface-1/50"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${config.dot}`} />
                            <span className="max-w-[200px] truncate font-medium text-foreground">
                              {module.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs text-primary">
                            {typeLabels[module.module_type]}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs ${config.badge}`}>
                            {config.label}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex max-w-[180px] flex-wrap gap-1">
                            {module.capabilities.slice(0, 2).map((cap) => (
                              <span
                                key={cap}
                                className="rounded bg-surface-1 px-1.5 py-0.5 text-xs text-muted-foreground"
                              >
                                {cap}
                              </span>
                            ))}
                            {module.capabilities.length > 2 && (
                              <span className="text-xs text-muted-foreground/60">
                                +{module.capabilities.length - 2}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
                          {formatTime(module.last_heartbeat_at)}
                        </td>
                        <td className="px-4 py-3">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedModule(module.name)}
                            className="h-8"
                          >
                            詳細
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {selectedModuleData && (
        <ModuleDetailModal
          module={selectedModuleData}
          onClose={() => setSelectedModule(null)}
        />
      )}

      <ContactsAssignDialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        initialOwner={selectedModule}
      />
    </div>
  )
}

function ModuleCard({
  module,
  onSelect,
  formatTime,
}: {
  module: ModuleEntry
  onSelect: () => void
  formatTime: (iso: string) => string
}) {
  const config = statusConfig[module.status]

  return (
    <article className="rounded-xl border border-border/50 bg-surface-0/50 p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${config.dot}`} />
          <h3 className="truncate font-semibold text-foreground">
            {module.name}
          </h3>
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs ${config.badge}`}>
          {config.label}
        </span>
      </div>

      <dl className="mb-3 space-y-2 text-sm">
        <div className="flex items-center gap-2">
          <dt className="text-muted-foreground">類型:</dt>
          <dd className="rounded-md bg-primary/10 px-2 py-0.5 text-xs text-primary">
            {typeLabels[module.module_type]}
          </dd>
        </div>

        {module.capabilities.length > 0 && (
          <div className="flex items-start gap-2">
            <dt className="shrink-0 text-muted-foreground">能力:</dt>
            <dd className="flex flex-wrap gap-1">
              {module.capabilities.slice(0, 3).map((cap) => (
                <span
                  key={cap}
                  className="rounded bg-surface-1 px-1.5 py-0.5 text-xs text-muted-foreground"
                >
                  {cap}
                </span>
              ))}
              {module.capabilities.length > 3 && (
                <span className="text-xs text-muted-foreground/60">
                  +{module.capabilities.length - 3}
                </span>
              )}
            </dd>
          </div>
        )}

        <div className="flex items-center gap-2">
          <dt className="text-muted-foreground">最後心跳:</dt>
          <dd className="tabular-nums text-foreground">{formatTime(module.last_heartbeat_at)}</dd>
        </div>
      </dl>

      <Button
        variant="secondary"
        size="sm"
        className="w-full"
        onClick={onSelect}
      >
        查看詳細
      </Button>
    </article>
  )
}

type SortField = 'name' | 'status' | 'type' | 'last_heartbeat'

function SortableHeader({
  label,
  field,
  current,
  asc,
  onSort,
}: {
  label: string
  field: SortField
  current: SortField
  asc: boolean
  onSort: (field: SortField) => void
}) {
  const isActive = current === field
  return (
    <th
      className="cursor-pointer select-none whitespace-nowrap px-4 py-3 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      onClick={() => onSort(field)}
    >
      <span className="inline-flex items-center gap-1">
        {label}
        {isActive && (
          <span className="text-primary">{asc ? '↑' : '↓'}</span>
        )}
      </span>
    </th>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex h-full min-h-[200px] items-center justify-center rounded-xl border border-dashed border-border/50 bg-surface-0/30">
      <p className="text-sm text-muted-foreground/60">{message}</p>
    </div>
  )
}
