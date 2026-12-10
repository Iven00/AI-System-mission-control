'use client'

import { useEffect, useCallback, useState, useRef } from 'react'
import { useHandshakeStore } from '@/store/handshake-store'
import {
  listModules,
  listNames,
  getParams,
  getStatus,
  getCommunicationStats,
  getAnalysisReport,
  healthCheck,
  createEventSource,
  HandshakeApiError,
} from '@/lib/handshake-client'
import {
  adaptHandshakeEvent,
  shouldRefreshModuleList,
} from '@/lib/handshake-events'
import { Button } from '@/components/ui/button'
import { Loader } from '@/components/ui/loader'
import { HandshakeOverviewTab } from './handshake/overview-tab'
import { HandshakeModulesTab } from './handshake/modules-tab'
import { HandshakeNamesTab } from './handshake/names-tab'
import { HandshakeGraphTab } from './handshake/graph-tab'
import { HandshakeParamsTab } from './handshake/params-tab'
import { HandshakeLogsTab } from './handshake/logs-tab'

const TABS = [
  { id: 'overview', label: '概覽', icon: 'O' },
  { id: 'modules', label: '模組總表', icon: 'M' },
  { id: 'names', label: '名稱管理', icon: 'N' },
  { id: 'graph', label: '關係圖', icon: 'G' },
  { id: 'params', label: '參數設定', icon: 'P' },
  { id: 'logs', label: '事件紀錄', icon: 'L' },
] as const

type ConnectionState = 'checking' | 'connected' | 'disconnected' | 'error'

export function HandshakePanel() {
  const {
    connected,
    connectionError,
    activeTab,
    setActiveTab,
    setConnected,
    setModules,
    setNames,
    setParams,
    setSystemStatus,
    setCommunicationStats,
    setAnalysisReport,
    addEvent,
    updateModule,
    removeModule,
    addName,
    removeName,
    updateNameRevoked,
    addContact,
    removeContact,
  } = useHandshakeStore()

  const [loading, setLoading] = useState(true)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [connectionState, setConnectionState] = useState<ConnectionState>('checking')
  const healthCheckRef = useRef<NodeJS.Timeout | null>(null)
  const listRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fetchDataRef = useRef<() => Promise<void>>(async () => {})

  // 透過代理檢查交握模組健康狀態
  const checkHealth = useCallback(async (): Promise<boolean> => {
    try {
      const result = await healthCheck()
      return result.ok === true
    } catch (err) {
      // 任何錯誤都表示無法連線
      if (err instanceof HandshakeApiError) {
        // 502/504 表示上游不可用
        if (err.status === 502 || err.status === 504) {
          return false
        }
        // 401/403 表示認證問題，不是連線問題
        if (err.status === 401 || err.status === 403) {
          throw err
        }
      }
      return false
    }
  }, [])

  const fetchData = useCallback(async () => {
    // 先檢查健康狀態
    let isHealthy = false
    try {
      isHealthy = await checkHealth()
    } catch (err) {
      // 認證錯誤 - 不是連線問題
      if (err instanceof HandshakeApiError && (err.status === 401 || err.status === 403)) {
        setConnected(false, err.message)
        setConnectionState('error')
        setLoading(false)
        return
      }
    }

    if (!isHealthy) {
      setConnected(false, '無法連線到交握模組')
      setConnectionState('disconnected')
      setLoading(false)
      return
    }

    // 健康檢查通過，載入資料
    try {
      const [modulesRes, namesRes, paramsRes, statusRes, statsRes, analysisRes] =
        await Promise.all([
          listModules().catch((err) => {
            console.warn('listModules failed:', err)
            return { entries: [], registry_version: 0 }
          }),
          listNames()
            .then((res) => {
              // 交握現況回 { entries }；Panel 型別為 { names } — 兩邊都接受
              const raw = res as { names?: unknown; entries?: unknown }
              const names = Array.isArray(raw.names)
                ? raw.names
                : Array.isArray(raw.entries)
                  ? raw.entries
                  : []
              return { names }
            })
            .catch((err) => {
              console.warn('listNames failed:', err)
              return { names: [] }
            }),
          getParams().catch((err) => {
            console.warn('getParams failed:', err)
            return { params: {}, version: 0 }
          }),
          getStatus().catch((err) => {
            console.warn('getStatus failed:', err)
            return null
          }),
          getCommunicationStats(),
          getAnalysisReport(),
        ])

      setModules(modulesRes.entries, modulesRes.registry_version)
      setNames(namesRes.names)
      setParams(paramsRes.params, paramsRes.version)
      if (statusRes) setSystemStatus(statusRes)
      if (statsRes) setCommunicationStats(statsRes.stats)
      setAnalysisReport(analysisRes)
      
      setConnected(true)
      setConnectionState('connected')
    } catch (err) {
      const message =
        err instanceof HandshakeApiError
          ? err.message
          : '載入資料失敗'
      setConnected(false, message)
      setConnectionState('error')
    } finally {
      setLoading(false)
    }
  }, [
    checkHealth,
    setModules,
    setNames,
    setParams,
    setSystemStatus,
    setCommunicationStats,
    setAnalysisReport,
    setConnected,
  ])

  // 定期健康檢查
  useEffect(() => {
    const runHealthCheck = async () => {
      try {
        const isHealthy = await checkHealth()
        if (!isHealthy && connected) {
          setConnected(false, '交握模組連線中斷')
          setConnectionState('disconnected')
        } else if (isHealthy && !connected) {
          // 恢復連線，重新載入資料
          fetchData()
        }
      } catch {
        // 忽略健康檢查錯誤
      }
    }

    // 每 5 秒檢查一次健康狀態
    healthCheckRef.current = setInterval(runHealthCheck, 5000)
    
    return () => {
      if (healthCheckRef.current) {
        clearInterval(healthCheckRef.current)
      }
    }
  }, [checkHealth, connected, setConnected, fetchData])

  // 保持最新 fetchData，供 SSE debounce 呼叫
  useEffect(() => {
    fetchDataRef.current = fetchData
  }, [fetchData])

  // 初始載入
  useEffect(() => {
    fetchData()
  }, [fetchData])

  // 自動重新整理（SSE 斷線時的備援；規格第 3 節）
  useEffect(() => {
    if (!autoRefresh || !connected) return
    const interval = setInterval(fetchData, 10000)
    return () => clearInterval(interval)
  }, [autoRefresh, connected, fetchData])

  // 名單變動事件合併：1 秒內只重讀一次模組列表
  const scheduleModuleListRefresh = useCallback(() => {
    if (listRefreshTimerRef.current) return
    listRefreshTimerRef.current = setTimeout(() => {
      listRefreshTimerRef.current = null
      void fetchDataRef.current()
    }, 1000)
  }, [])

  // SSE 事件訂閱
  useEffect(() => {
    const cleanup = createEventSource(
      (event) => {
        const adapted = adaptHandshakeEvent(event.data)
        // 事件紀錄用轉接後的小寫名稱；不認得的也不丟棄
        addEvent({
          type: adapted.name,
          data: {
            ...adapted.payload,
            _raw: adapted.raw,
          },
          timestamp: Date.now(),
        })

        // 會改變名單／狀態的交握事件：重新讀模組列表（不依賴不存在的 event.data.module）
        if (shouldRefreshModuleList(adapted.name)) {
          scheduleModuleListRefresh()
        }

        // 既有 name.*／contact.* 分支保留（交握現況不送，見規格 12.1）
        switch (adapted.name) {
          case 'module.registered':
          case 'module.status_changed':
            if (adapted.payload && 'module' in adapted.payload) {
              updateModule(adapted.payload.module as Parameters<typeof updateModule>[0])
            }
            break
          case 'module.deregistered':
            if (adapted.payload && 'name' in adapted.payload) {
              removeModule(adapted.payload.name as string)
            }
            break
          case 'name.created':
            addName(adapted.payload as unknown as Parameters<typeof addName>[0])
            break
          case 'name.deleted':
            if (adapted.payload && 'name' in adapted.payload) {
              removeName(adapted.payload.name as string)
            }
            break
          case 'name.credential_revoked':
            if (adapted.payload && 'name' in adapted.payload) {
              updateNameRevoked(adapted.payload.name as string, true)
            }
            break
          case 'contact.added':
            if (adapted.payload && 'module' in adapted.payload && 'contact' in adapted.payload) {
              addContact(
                adapted.payload.module as string,
                adapted.payload.contact as Parameters<typeof addContact>[1]
              )
            }
            break
          case 'contact.removed':
            if (adapted.payload && 'module' in adapted.payload && 'target' in adapted.payload) {
              removeContact(adapted.payload.module as string, adapted.payload.target as string)
            }
            break
        }
      },
      (error) => {
        console.error('SSE error:', error)
        setConnected(false, '事件串流已中斷')
        setConnectionState('disconnected')
      },
      (isConnected) => {
        if (isConnected) {
          setConnected(true)
          setConnectionState('connected')
          fetchData()
        }
      }
    )

    return () => {
      cleanup()
      if (listRefreshTimerRef.current) {
        clearTimeout(listRefreshTimerRef.current)
        listRefreshTimerRef.current = null
      }
    }
  }, [
    addEvent,
    updateModule,
    removeModule,
    addName,
    removeName,
    updateNameRevoked,
    addContact,
    removeContact,
    setConnected,
    fetchData,
    scheduleModuleListRefresh,
  ])

  if (loading) {
    return <Loader variant="panel" label="載入交握模組…" />
  }

  const statusIndicator = {
    checking: { color: 'bg-amber-500', text: '檢查中…', pulse: true },
    connected: { color: 'bg-emerald-500', text: '已連線', pulse: false },
    disconnected: { color: 'bg-rose-500', text: '未連線', pulse: false },
    error: { color: 'bg-orange-500', text: '錯誤', pulse: false },
  }[connectionState]

  return (
    <div className="h-full flex flex-col overflow-hidden bg-background">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 p-4 sm:p-5 border-b border-border/50 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold text-foreground">交握模組</h1>
          <div
            className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-background border border-border/50"
            role="status"
            aria-live="polite"
          >
            <span
              className={`w-2 h-2 rounded-full ${statusIndicator.color} ${
                statusIndicator.pulse ? 'motion-safe:animate-pulse' : ''
              }`}
              aria-hidden="true"
            />
            <span className="text-xs text-muted-foreground">
              {statusIndicator.text}
            </span>
          </div>
        </div>

        <div className="flex gap-2 shrink-0">
          <Button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            variant={autoRefresh ? 'success' : 'secondary'}
            size="sm"
            className="min-h-[44px] sm:min-h-0 touch-action-manipulation focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            aria-pressed={autoRefresh}
            disabled={!connected}
          >
            {autoRefresh ? '自動更新' : '手動模式'}
          </Button>
          <Button
            type="button"
            onClick={fetchData}
            variant="secondary"
            size="sm"
            className="min-h-[44px] sm:min-h-0 touch-action-manipulation focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            aria-label="重新整理資料"
          >
            重新整理
          </Button>
        </div>
      </header>

      {/* 斷線警告 */}
      {connectionState === 'disconnected' && (
        <div
          className="flex items-center gap-2 px-4 py-2.5 bg-rose-500/10 border-b border-rose-500/20 text-rose-400 text-sm"
          role="alert"
          aria-live="assertive"
        >
          <span className="font-medium">交握模組無法連線</span>
          <span className="text-rose-300/70">— 請確認服務正在運行</span>
        </div>
      )}

      {/* 錯誤警告 */}
      {connectionState === 'error' && connectionError && (
        <div
          className="flex items-center gap-2 px-4 py-2.5 bg-orange-500/10 border-b border-orange-500/20 text-orange-400 text-sm"
          role="alert"
          aria-live="assertive"
        >
          <span className="font-medium">發生錯誤</span>
          <span className="text-orange-300/70">— {connectionError}</span>
        </div>
      )}

      {/* 分頁導覽 */}
      <nav
        className="flex border-b border-border/50 shrink-0 overflow-x-auto scrollbar-none"
        role="tablist"
        aria-label="交握模組分頁"
      >
        <div className="flex px-4 min-w-max">
          {TABS.map((tab) => (
            <button
              type="button"
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={activeTab === tab.id}
              aria-controls={`tabpanel-${tab.id}`}
              tabIndex={activeTab === tab.id ? 0 : -1}
              className={`relative px-4 py-3 text-sm font-medium whitespace-nowrap min-h-[44px] touch-action-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-t transition-opacity ${
                activeTab === tab.id
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground/80'
              }`}
            >
              {tab.label}
              {activeTab === tab.id && (
                <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-primary rounded-t" />
              )}
            </button>
          ))}
        </div>
      </nav>

      {/* 分頁內容 */}
      <main
        id={`tabpanel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
        className="flex-1 overflow-auto"
        tabIndex={0}
      >
        {activeTab === 'overview' && <HandshakeOverviewTab />}
        {activeTab === 'modules' && <HandshakeModulesTab />}
        {activeTab === 'names' && <HandshakeNamesTab />}
        {activeTab === 'graph' && <HandshakeGraphTab />}
        {activeTab === 'params' && <HandshakeParamsTab />}
        {activeTab === 'logs' && <HandshakeLogsTab />}
      </main>
    </div>
  )
}

export default HandshakePanel
