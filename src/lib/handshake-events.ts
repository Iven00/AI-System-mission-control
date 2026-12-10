/**
 * 交握 SSE 事件轉接層
 *
 * 交握伺服器外層格式：event_id、event_type、type、source、target、payload、created_at、attempt
 * （type 與 event_type 並存且值相同、大寫）。Panel 轉成統一小寫鍵後再交給畫面 switch。
 *
 * 名稱讀取順序（TI-4.5.4 決定 3／TI-4.11.4）：先 data.type，沒有才 data.event_type。
 * 內容取 payload；沒有 payload 時取事件本身欄位（排除外層元資料）。
 */

export interface AdaptedHandshakeEvent {
  /** 統一小寫事件名，例如 registered、heartbeat_received */
  name: string
  /** 事件內容；優先為 payload */
  payload: Record<string, unknown>
  /** 原始 SSE JSON */
  raw: Record<string, unknown>
}

const OUTER_META_KEYS = new Set([
  'event_id',
  'event_type',
  'type',
  'source',
  'target',
  'payload',
  'created_at',
  'attempt',
])

/** 會改變模組名單或狀態、應觸發重新讀取列表的事件（小寫） */
export const MODULE_LIST_REFRESH_EVENTS = new Set([
  'registered',
  'heartbeat_received',
  'status_changed',
  'registration_expired',
  'instance_superseded',
])

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return null
}

function pickEventName(data: Record<string, unknown>): string {
  const fromType = data.type
  if (typeof fromType === 'string' && fromType.trim() !== '') {
    return fromType.trim().toLowerCase()
  }
  const fromEventType = data.event_type
  if (typeof fromEventType === 'string' && fromEventType.trim() !== '') {
    return fromEventType.trim().toLowerCase()
  }
  return 'message'
}

function pickPayload(data: Record<string, unknown>): Record<string, unknown> {
  const payload = asRecord(data.payload)
  if (payload) {
    return payload
  }
  const flat: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    if (!OUTER_META_KEYS.has(key)) {
      flat[key] = value
    }
  }
  return flat
}

/**
 * 將原始 SSE JSON 轉成 Panel 統一格式。
 * 非物件輸入回傳 name=message、空 payload、raw 為空物件。
 */
export function adaptHandshakeEvent(rawInput: unknown): AdaptedHandshakeEvent {
  const raw = asRecord(rawInput)
  if (!raw) {
    return { name: 'message', payload: {}, raw: {} }
  }
  return {
    name: pickEventName(raw),
    payload: pickPayload(raw),
    raw,
  }
}

export function shouldRefreshModuleList(eventName: string): boolean {
  return MODULE_LIST_REFRESH_EVENTS.has(eventName)
}

export interface HandshakeSseApplyHandlers {
  /** 寫入事件紀錄（轉接後的小寫名稱） */
  onEvent: (event: {
    type: string
    data: Record<string, unknown>
    timestamp: number
  }) => void
  /** 名單／狀態變動時觸發（對應 Panel 的 scheduleModuleListRefresh） */
  onModuleListRefresh: () => void
}

/**
 * Panel SSE 接線：轉接 → 事件紀錄 → 必要時觸發名單重讀。
 * handshake-panel.tsx 與此處共用，AC／破壞實驗依此斷言。
 */
export function applyHandshakeSseEvent(
  raw: unknown,
  handlers: HandshakeSseApplyHandlers
): AdaptedHandshakeEvent {
  const adapted = adaptHandshakeEvent(raw)
  handlers.onEvent({
    type: adapted.name,
    data: {
      ...adapted.payload,
      _raw: adapted.raw,
    },
    timestamp: Date.now(),
  })
  if (shouldRefreshModuleList(adapted.name)) {
    handlers.onModuleListRefresh()
  }
  return adapted
}
