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

export interface ContactEntry {
  name: string
  module_type: ModuleType
  capabilities: string[]
  channels: string[]
  status: ConnectionStatus
  added_at: string
  last_communicated_at?: string
  message_count?: number
  failure_count?: number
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

export interface CommunicationStats {
  source: string
  target: string
  message_count: number
  success_count: number
  failure_count: number
  last_message_at?: string
}

export interface AnalysisReport {
  id: string
  generated_at: string
  sample_count: number
  sample_days: number
  recommendations: ParamRecommendation[]
  status: 'sufficient' | 'insufficient'
}

export interface ParamRecommendation {
  param_name: string
  current_value: number
  recommended_value: number
  change_percent: number
  reason: string
}
