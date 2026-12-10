/**
 * 交握模組類型定義
 * 依據 handshake_design_and_test_plan.md 與 openapi.yaml
 */

export type ModuleType = 'grok_bot' | 'cursor' | 'work_expansion' | 'dispatch'
export type ConnectionStatus = 'ONLINE' | 'SUSPECT' | 'OFFLINE' | 'STOPPED'
export type AckStatus = 'WAIT_ACK' | 'ACKED' | 'REJECTED' | 'ACK_TIMEOUT' | 'PENDING_RECONCILIATION'
export type CompletionStatus = 'RUNNING' | 'PARTIAL' | 'DONE' | 'RETURNED'

export interface ModuleEntry {
  name: string
  module_type: ModuleType
  instance_id: string
  capabilities: string[]
  channels: string[]
  status: ConnectionStatus
  contract_version?: string
  environment?: string
  software_version?: string
  created_at: string
  last_heartbeat_at: string
}

export interface NameEntry {
  name: string
  credential: string
  module_type: ModuleType
  allowed_channels: string[]
  created_by: string
  created_at: string
  revoked?: boolean
}

/**
 * 小清單聯絡人條目
 * 對應 OpenAPI: ContactEntry
 */
export interface ContactEntry {
  name: string
  owner: string
  module_type: ModuleType
  instance_id?: string
  capabilities: string[]
  channels: string[]
  status: ConnectionStatus
  added_at: string
  last_seen_at?: string
  add_reason: string
}

/**
 * 新增聯絡人請求
 * 對應 OpenAPI: ContactAddRequest
 */
export interface ContactAddRequest {
  owner: string
  contact_name: string
  reason: string
  snapshot?: {
    module_type?: ModuleType
    instance_id?: string
    capabilities?: string[]
    channels?: string[]
    status?: ConnectionStatus
  }
}

/**
 * 移除聯絡人請求
 * 對應 OpenAPI: ContactRemoveRequest
 */
export interface ContactRemoveRequest {
  owner: string
  reason: string
}

/**
 * 聯絡人清單回應
 * 對應 OpenAPI: ContactListResponse
 */
export interface ContactListResponse {
  ok: boolean
  contacts: ContactEntry[]
  total: number
  by_owner: Record<string, number>
}

/**
 * 單一模組聯絡人清單回應
 * 對應 OpenAPI: ModuleContactListResponse
 */
export interface ModuleContactListResponse {
  ok: boolean
  owner: string
  contacts: ContactEntry[]
  total: number
  snapshot_version: number
}

/**
 * contact_added SSE 事件
 */
export interface ContactAddedEvent {
  owner: string
  contact_name: string
  reason: string
  contact: ContactEntry
  timestamp: string
}

/**
 * contact_removed SSE 事件
 */
export interface ContactRemovedEvent {
  owner: string
  contact_name: string
  reason: string
  timestamp: string
}

export interface TaskState {
  ticket_id: string
  attempt_id: string
  state: string
  ack_status: AckStatus
  completion_status: CompletionStatus
  nack_count: number
  created_at: string
  updated_at: string
  assigned_to?: string
}

export interface ParamDefinition {
  name: string
  value: number | string
  min?: number
  max?: number
  unit?: string
  description?: string
  category?: string
}

export interface ParamChange {
  name: string
  old_value: number | string
  new_value: number | string
  operator: string
  report_id?: string
  changed_at: string
}

export interface SystemStatus {
  ok: boolean
  registry_version: number
  param_version: number
  registered_modules: number
  pending_events: number
  pending_acks: number
  active_tasks: number
}

export interface HandshakeEvent {
  type: string
  data: Record<string, unknown>
  timestamp: number
}

export type HandshakeEventType =
  // 交握 EventType 轉小寫後的鍵（見 handshake-events.ts）
  | 'registered'
  | 'registration_failed'
  | 'instance_superseded'
  | 'registration_expired'
  | 'status_changed'
  | 'heartbeat_received'
  | 'heartbeat_missed'
  | 'message_forwarded'
  | 'message_failed'
  | 'param_changed'
  | 'contact_added'
  | 'contact_removed'
  | 'contact_updated'
  // 既有 Panel 點號名稱（交握現況不送，保留相容）
  | 'module.registered'
  | 'module.deregistered'
  | 'module.status_changed'
  | 'module.heartbeat'
  | 'name.created'
  | 'name.deleted'
  | 'name.credential_revoked'
  | 'contact.added'
  | 'contact.removed'
  | 'message.sent'
  | 'message.delivered'
  | 'message.failed'
  | 'ack.received'
  | 'ack.timeout'
  | 'delivery.received'
  | 'param.changed'
  | 'connection.lost'
  | 'connection.restored'

/**
 * 通訊統計（後端尚未提供）
 * @deprecated 後端尚未實作此端點
 */
export interface CommunicationStats {
  source: string
  target: string
  message_count: number
  success_count: number
  failure_count: number
  last_message_at?: string
}

/**
 * 分析報告（後端尚未提供）
 * @deprecated 後端尚未實作此端點
 */
export interface AnalysisReport {
  id: string
  generated_at: string
  sample_count: number
  sample_days: number
  recommendations: ParamRecommendation[]
  status: 'sufficient' | 'insufficient'
}

/**
 * 參數建議（後端尚未提供）
 * @deprecated 後端尚未實作此端點
 */
export interface ParamRecommendation {
  param_name: string
  current_value: number
  recommended_value: number
  change_percent: number
  reason: string
}
