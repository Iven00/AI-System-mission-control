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
          listNames().catch((err) => {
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

  // 初始載入
  useEffect(() => {
    fetchData()
  }, [fetchData])

  // 自動重新整理
  useEffect(() => {
    if (!autoRefresh || !connected) return
    const interval = setInterval(fetchData, 10000)
    return () => clearInterval(interval)
  }, [autoRefresh, connected, fetchData])

  // SSE 事件訂閱
  useEffect(() => {
    const cleanup = createEventSource(
      (event) => {
        addEvent({
          type: event.type,
          data: event.data as Record<string, unknown>,
          timestamp: Date.now(),
        })

        // 根據事件類型更新狀態
        switch (event.type) {
          case 'module.registered':
          case 'module.status_changed':
            if (event.data && typeof event.data === 'object' && 'module' in event.data) {
              updateModule(event.data.module as Parameters<typeof updateModule>[0])
            }
            break
          case 'module.deregistered':
            if (event.data && typeof event.data === 'object' && 'name' in event.data) {
              removeModule(event.data.name as string)
            }
            break
          case 'name.created':
            if (event.data && typeof event.data === 'object') {
              addName(event.data as Parameters<typeof addName>[0])
            }
            break
          case 'name.deleted':
            if (event.data && typeof event.data === 'object' && 'name' in event.data) {
              removeName(event.data.name as string)
            }
            break
          case 'name.credential_revoked':
            if (event.data && typeof event.data === 'object' && 'name' in event.data) {
              updateNameRevoked(event.data.name as string, true)
            }
            break
          case 'contact.added':
            if (event.data && typeof event.data === 'object' && 'module' in event.data && 'contact' in event.data) {
              addContact(
                event.data.module as string,
                event.data.contact as Parameters<typeof addContact>[1]
              )
            }
            break
          case 'contact.removed':
            if (event.data && typeof event.data === 'object' && 'module' in event.data && 'target' in event.data) {
              removeContact(event.data.module as string, event.data.target as string)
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

    return cleanup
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
  ])

  if (loading) {
    return <Loader variant="panel" label="載入交握模組…" />
  }

  // 連線狀態指示器
  const statusIndicator = {
    checking: { color: 'bg-yellow-500', text: '檢查中', pulse: true },
    connected: { color: 'bg-green-500', text: '已連線', pulse: false },
    disconnected: { color: 'bg-red-500', text: '未連線', pulse: false },
    error: { color: 'bg-orange-500', text: '錯誤', pulse: false },
  }[connectionState]

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header - 響應式設計 */}
      <header className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 p-3 sm:p-4 border-b border-border shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-lg sm:text-xl font-bold text-foreground truncate">交握模組</h2>

          {/* 連線狀態 */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusIndicator.color} ${
                statusIndicator.pulse ? 'animate-pulse' : ''
              }`}
              aria-hidden="true"
            />
            <span className="text-xs sm:text-sm text-muted-foreground whitespace-nowrap">
              {statusIndicator.text}
            </span>
          </div>
        </div>

        <div className="flex gap-2 shrink-0">
          <Button
            onClick={() => setAutoRefresh(!autoRefresh)}
            variant={autoRefresh ? 'success' : 'secondary'}
            size="sm"
            className="min-h-[44px] sm:min-h-0 touch-action-manipulation"
            aria-pressed={autoRefresh}
            disabled={!connected}
          >
            {autoRefresh ? '自動更新' : '手動'}
          </Button>
          <Button
            onClick={fetchData}
            variant="secondary"
            size="sm"
            className="min-h-[44px] sm:min-h-0 touch-action-manipulation"
          >
            重新整理
          </Button>
        </div>
      </header>

      {/* 斷線警告 */}
      {connectionState === 'disconnected' && (
        <div
          className="bg-red-500/10 border-b border-red-500/20 text-red-400 px-3 sm:px-4 py-2 text-xs sm:text-sm"
          role="alert"
        >
          <span className="font-medium">交握模組無法連線</span>
          <span className="ml-2 text-red-300/70">
            請確認交握模組服務正在運行
          </span>
        </div>
      )}

      {/* 錯誤警告 */}
      {connectionState === 'error' && connectionError && (
        <div
          className="bg-orange-500/10 border-b border-orange-500/20 text-orange-400 px-3 sm:px-4 py-2 text-xs sm:text-sm"
          role="alert"
        >
          <span className="font-medium">錯誤</span>
          <span className="ml-2 text-orange-300/70">{connectionError}</span>
        </div>
      )}

      {/* Tab 導覽 - 水平捲動 */}
      <nav
        className="flex border-b border-border shrink-0 overflow-x-auto scrollbar-none"
        role="tablist"
        aria-label="交握模組分頁"
      >
        <div className="flex px-2 sm:px-4 min-w-max">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`tabpanel-${tab.id}`}
              className={`px-3 sm:px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap min-h-[44px] touch-action-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                activeTab === tab.id
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </nav>

      {/* Tab 內容 */}
      <main
        id={`tabpanel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={activeTab}
        className="flex-1 overflow-auto"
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
