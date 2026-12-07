/**
 * 交握模組 API 客戶端
 * 連接到 HANDSHAKE_SERVER_URL 設定的交握模組伺服器
 */

import type {
  ModuleEntry,
  NameEntry,
  ContactEntry,
  TaskState,
  ParamDefinition,
  SystemStatus,
  CommunicationStats,
  AnalysisReport,
  ModuleType,
  ConnectionStatus,
} from './handshake-types'

export class HandshakeApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message)
    this.name = 'HandshakeApiError'
  }
}

function getHandshakeServerUrl(): string {
  if (typeof window !== 'undefined') {
    return process.env.NEXT_PUBLIC_HANDSHAKE_SERVER_URL || 'http://localhost:8080'
  }
  return process.env.HANDSHAKE_SERVER_URL || process.env.NEXT_PUBLIC_HANDSHAKE_SERVER_URL || 'http://localhost:8080'
}

async function handshakeFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const baseUrl = getHandshakeServerUrl()
  const url = `${baseUrl}${path}`

  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new HandshakeApiError(
      response.status,
      data.error || 'UNKNOWN_ERROR',
      data.message || `HTTP ${response.status}`
    )
  }

  return data as T
}

// ===== 名稱管理 =====

export async function createName(params: {
  name: string
  credential: string
  module_type: ModuleType
  allowed_channels?: string[]
  created_by?: string
}): Promise<{ ok: boolean; name: string; created_at: string }> {
  return handshakeFetch('/api/names', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

export async function deleteName(name: string): Promise<{ ok: boolean }> {
  return handshakeFetch(`/api/names/${encodeURIComponent(name)}`, {
    method: 'DELETE',
  })
}

export async function revokeCredential(name: string): Promise<{ ok: boolean }> {
  return handshakeFetch(`/api/names/${encodeURIComponent(name)}/credential`, {
    method: 'DELETE',
  })
}

export async function listNames(): Promise<{ names: NameEntry[] }> {
  return handshakeFetch('/api/names')
}

// ===== 模組查詢 =====

export async function listModules(params?: {
  name?: string
  capability?: string
  status?: ConnectionStatus
  requester?: string
}): Promise<{ entries: ModuleEntry[]; registry_version: number }> {
  const searchParams = new URLSearchParams()
  if (params?.name) searchParams.set('name', params.name)
  if (params?.capability) searchParams.set('capability', params.capability)
  if (params?.status) searchParams.set('status', params.status)
  if (params?.requester) searchParams.set('requester', params.requester)
  const query = searchParams.toString()
  return handshakeFetch(`/api/modules${query ? `?${query}` : ''}`)
}

export async function getModule(name: string): Promise<{
  ok: boolean
  module: ModuleEntry
  registry_version: number
}> {
  return handshakeFetch(`/api/modules/${encodeURIComponent(name)}`)
}

// ===== 小清單（假設的介面，尚未定案）=====

export async function listContacts(moduleName: string): Promise<{
  contacts: ContactEntry[]
  version: number
}> {
  return handshakeFetch(`/api/modules/${encodeURIComponent(moduleName)}/contacts`)
}

export async function addContact(moduleName: string, targetName: string): Promise<{
  ok: boolean
  contact: ContactEntry
}> {
  return handshakeFetch(`/api/modules/${encodeURIComponent(moduleName)}/contacts`, {
    method: 'POST',
    body: JSON.stringify({ target: targetName }),
  })
}

export async function removeContact(moduleName: string, targetName: string): Promise<{
  ok: boolean
}> {
  return handshakeFetch(
    `/api/modules/${encodeURIComponent(moduleName)}/contacts/${encodeURIComponent(targetName)}`,
    { method: 'DELETE' }
  )
}

// ===== 通訊統計（假設的介面）=====

export async function getCommunicationStats(): Promise<{
  stats: CommunicationStats[]
}> {
  return handshakeFetch('/api/stats/communications')
}

// ===== 參數管理 =====

export async function getParams(): Promise<{
  ok: boolean
  params: Record<string, ParamDefinition>
  version: number
}> {
  return handshakeFetch('/api/params')
}

export async function setParam(
  name: string,
  value: number | string,
  operator: string,
  reportId?: string
): Promise<{ ok: boolean }> {
  return handshakeFetch(`/api/params/${encodeURIComponent(name)}`, {
    method: 'PUT',
    body: JSON.stringify({ value, operator, report_id: reportId }),
  })
}

// ===== 系統狀態 =====

export async function getStatus(): Promise<SystemStatus> {
  return handshakeFetch('/api/status')
}

export async function healthCheck(): Promise<{ ok: boolean }> {
  return handshakeFetch('/api/health')
}

// ===== 工作狀態 =====

export async function getTask(ticketId: string): Promise<{
  ok: boolean
  task: TaskState
}> {
  return handshakeFetch(`/api/tasks/${encodeURIComponent(ticketId)}`)
}

// ===== 分析報告（假設的介面）=====

export async function getAnalysisReport(): Promise<AnalysisReport | null> {
  try {
    return await handshakeFetch('/api/analysis/latest')
  } catch {
    return null
  }
}

export async function applyRecommendation(
  reportId: string,
  paramName: string,
  value: number
): Promise<{ ok: boolean }> {
  return setParam(paramName, value, 'admin', reportId)
}

// ===== SSE 事件流 =====

export function createEventSource(
  onEvent: (event: { type: string; data: unknown }) => void,
  onError?: (error: Error) => void,
  onConnectionChange?: (connected: boolean) => void
): () => void {
  const baseUrl = getHandshakeServerUrl()
  const url = `${baseUrl}/api/events`

  let eventSource: EventSource | null = null
  let reconnectAttempts = 0
  const maxReconnectAttempts = 10
  const baseReconnectDelay = 1000

  function connect() {
    eventSource = new EventSource(url)

    eventSource.onopen = () => {
      reconnectAttempts = 0
      onConnectionChange?.(true)
    }

    eventSource.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data)
        onEvent({ type: data.type || 'message', data })
      } catch {
        onEvent({ type: 'message', data: e.data })
      }
    }

    eventSource.onerror = () => {
      onConnectionChange?.(false)
      eventSource?.close()
      eventSource = null

      if (reconnectAttempts < maxReconnectAttempts) {
        const delay = baseReconnectDelay * Math.pow(2, reconnectAttempts)
        reconnectAttempts++
        setTimeout(connect, delay)
      } else {
        onError?.(new Error('Max reconnect attempts reached'))
      }
    }
  }

  connect()

  return () => {
    eventSource?.close()
    eventSource = null
  }
}
