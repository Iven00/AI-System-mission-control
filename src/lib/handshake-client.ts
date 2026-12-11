/**
 * 交握模組 API 客戶端
 * 
 * 透過同源代理 /api/handshake/[...path] 連線到交握模組伺服器。
 * 伺服器端環境變數 HANDSHAKE_SERVER_URL 設定實際的交握模組位址。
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

function getProxyBaseUrl(): string {
  if (typeof window !== 'undefined') {
    return ''
  }
  return ''
}

async function handshakeFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const baseUrl = getProxyBaseUrl()
  const proxyPath = path.startsWith('/api/') ? path.slice(4) : path
  const url = `${baseUrl}/api/handshake${proxyPath}`

  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    credentials: 'same-origin',
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw new HandshakeApiError(
      response.status,
      data.code || data.error || 'UNKNOWN_ERROR',
      data.error || data.message || `HTTP ${response.status}`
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

// ===== 小清單（Local Registry）=====
// 對應 AI-System PR #2 實際端點

/**
 * 查詢所有模組的小清單
 * GET /api/contacts
 */
export async function getAllContacts(params?: {
  owner?: string
  status?: ConnectionStatus
}): Promise<{
  ok: boolean
  contacts: ContactEntry[]
  total: number
  by_owner: Record<string, number>
}> {
  const searchParams = new URLSearchParams()
  if (params?.owner) searchParams.set('owner', params.owner)
  if (params?.status) searchParams.set('status', params.status)
  const query = searchParams.toString()
  return handshakeFetch(`/api/contacts${query ? `?${query}` : ''}`)
}

/**
 * 查詢單一模組的小清單
 * GET /api/modules/{name}/contacts
 */
export async function listContacts(moduleName: string, status?: ConnectionStatus): Promise<{
  ok: boolean
  owner: string
  contacts: ContactEntry[]
  total: number
  snapshot_version: number
}> {
  const searchParams = new URLSearchParams()
  if (status) searchParams.set('status', status)
  const query = searchParams.toString()
  return handshakeFetch(`/api/modules/${encodeURIComponent(moduleName)}/contacts${query ? `?${query}` : ''}`)
}

/**
 * 模組上報新增聯絡人
 * POST /api/contacts
 */
export async function addContact(
  owner: string,
  contactName: string,
  reason: string,
  snapshot?: {
    module_type?: ModuleType
    instance_id?: string
    capabilities?: string[]
    channels?: string[]
    status?: ConnectionStatus
  }
): Promise<{
  ok: boolean
  contact: ContactEntry
  is_new: boolean
}> {
  return handshakeFetch('/api/contacts', {
    method: 'POST',
    body: JSON.stringify({
      owner,
      contact_name: contactName,
      reason,
      snapshot,
    }),
  })
}

/**
 * 模組上報移除聯絡人
 * DELETE /api/contacts/{contact_name}
 */
export async function removeContact(
  contactName: string,
  owner: string,
  reason: string
): Promise<{ ok: boolean }> {
  return handshakeFetch(`/api/contacts/${encodeURIComponent(contactName)}`, {
    method: 'DELETE',
    body: JSON.stringify({ owner, reason }),
  })
}

// ===== 通訊統計（後端尚未提供）=====
// 注意：此端點在 AI-System PR #2 中尚未實作

/**
 * @deprecated 後端尚未提供此端點
 * @returns 永遠回傳 null
 */
export async function getCommunicationStats(): Promise<{
  stats: CommunicationStats[]
} | null> {
  return null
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

// ===== 分析報告（後端尚未提供）=====
// 注意：此端點在 AI-System PR #2 中尚未實作

/**
 * @deprecated 後端尚未提供此端點
 * @returns 永遠回傳 null
 */
export async function getAnalysisReport(): Promise<AnalysisReport | null> {
  return null
}

/**
 * @deprecated 後端尚未提供分析報告端點
 */
export async function applyRecommendation(
  _reportId: string,
  paramName: string,
  value: number
): Promise<{ ok: boolean }> {
  return setParam(paramName, value, 'admin')
}

// ===== SSE 事件流 =====

export function createEventSource(
  onEvent: (event: { type: string; data: unknown }) => void,
  onError?: (error: Error) => void,
  onConnectionChange?: (connected: boolean) => void
): () => void {
  const url = '/api/handshake/events'

  let eventSource: EventSource | null = null
  let reconnectAttempts = 0
  const maxReconnectAttempts = 10
  const baseReconnectDelay = 1000

  function connect() {
    eventSource = new EventSource(url, { withCredentials: true })

    eventSource.onopen = () => {
      reconnectAttempts = 0
      onConnectionChange?.(true)
    }

    eventSource.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data)
        // 原始 JSON 交給呼叫端；名稱轉接由 adaptHandshakeEvent 負責
        // （先 type、沒有才 event_type，見 handshake-events.ts）
        const type =
          (typeof data?.type === 'string' && data.type) ||
          (typeof data?.event_type === 'string' && data.event_type) ||
          'message'
        onEvent({ type, data })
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
