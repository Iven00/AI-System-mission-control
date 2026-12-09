'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect } from 'react'
import { HandshakeOverviewTab } from '@/components/panels/handshake/overview-tab'
import { HandshakeModulesTab } from '@/components/panels/handshake/modules-tab'
import { HandshakeNamesTab } from '@/components/panels/handshake/names-tab'
import { HandshakeGraphTab } from '@/components/panels/handshake/graph-tab'
import { HandshakeParamsTab } from '@/components/panels/handshake/params-tab'
import { HandshakeLogsTab } from '@/components/panels/handshake/logs-tab'
import { useHandshakeStore } from '@/store/handshake-store'
import type { ModuleEntry, HandshakeEvent, NameEntry, ContactEntry, ParamDefinition } from '@/lib/handshake-types'

const MOCK_MODULES: ModuleEntry[] = [
  {
    name: 'grok-bot-alpha',
    module_type: 'grok_bot',
    instance_id: 'inst-001',
    status: 'ONLINE',
    capabilities: ['chat', 'code-assist', 'search'],
    channels: ['slack', 'web'],
    last_heartbeat_at: new Date().toISOString(),
    created_at: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    name: 'cursor-main',
    module_type: 'cursor',
    instance_id: 'inst-002',
    status: 'ONLINE',
    capabilities: ['edit', 'navigate', 'refactor'],
    channels: ['vscode'],
    last_heartbeat_at: new Date().toISOString(),
    created_at: new Date(Date.now() - 172800000).toISOString(),
  },
  {
    name: 'dispatch-worker-01',
    module_type: 'dispatch',
    instance_id: 'inst-003',
    status: 'SUSPECT',
    capabilities: ['route', 'queue'],
    channels: ['internal'],
    last_heartbeat_at: new Date(Date.now() - 300000).toISOString(),
    created_at: new Date(Date.now() - 259200000).toISOString(),
  },
  {
    name: 'work-expander',
    module_type: 'work_expansion',
    instance_id: 'inst-004',
    status: 'OFFLINE',
    capabilities: ['expand', 'decompose'],
    channels: ['api'],
    last_heartbeat_at: new Date(Date.now() - 3600000).toISOString(),
    created_at: new Date(Date.now() - 345600000).toISOString(),
  },
]

const MOCK_NAMES: NameEntry[] = [
  { name: 'alice', module_type: 'grok_bot', credential: 'cred-abc123xyz', allowed_channels: ['slack'], created_by: 'admin', created_at: new Date().toISOString() },
  { name: 'bob', module_type: 'cursor', credential: 'cred-def456uvw', allowed_channels: ['vscode', 'web'], created_by: 'admin', created_at: new Date(Date.now() - 86400000).toISOString() },
  { name: 'charlie', module_type: 'dispatch', credential: 'cred-ghi789rst', allowed_channels: ['internal'], created_by: 'admin', created_at: new Date(Date.now() - 172800000).toISOString(), revoked: true },
]

const MOCK_EVENTS: HandshakeEvent[] = [
  { type: 'module.registered', timestamp: Date.now(), data: { name: 'grok-bot-alpha' } },
  { type: 'module.heartbeat', timestamp: Date.now() - 60000, data: { name: 'cursor-main' } },
  { type: 'module.status_changed', timestamp: Date.now() - 120000, data: { name: 'dispatch-worker-01', old_status: 'ONLINE', new_status: 'SUSPECT' } },
  { type: 'name.created', timestamp: Date.now() - 180000, data: { name: 'alice' } },
  { type: 'connection.lost', timestamp: Date.now() - 240000, data: { module: 'work-expander' } },
]

const MOCK_CONTACTS: Record<string, ContactEntry[]> = {
  'grok-bot-alpha': [
    { name: 'cursor-main', owner: 'grok-bot-alpha', module_type: 'cursor', instance_id: 'inst-002', capabilities: ['edit'], channels: ['vscode'], status: 'ONLINE', added_at: new Date().toISOString(), add_reason: 'handshake' },
  ],
  'cursor-main': [
    { name: 'grok-bot-alpha', owner: 'cursor-main', module_type: 'grok_bot', instance_id: 'inst-001', capabilities: ['chat'], channels: ['slack'], status: 'ONLINE', added_at: new Date().toISOString(), add_reason: 'handshake' },
    { name: 'dispatch-worker-01', owner: 'cursor-main', module_type: 'dispatch', instance_id: 'inst-003', capabilities: ['route'], channels: ['internal'], status: 'SUSPECT', added_at: new Date().toISOString(), add_reason: 'discovery' },
  ],
}

const MOCK_PARAMS: Record<string, ParamDefinition> = {
  heartbeat_interval: { name: 'heartbeat_interval', value: 30000, unit: 'ms', category: 'heartbeat', min: 1000, max: 300000, description: '心跳間隔時間' },
  heartbeat_timeout: { name: 'heartbeat_timeout', value: 90000, unit: 'ms', category: 'heartbeat', min: 5000, max: 600000, description: '心跳超時時間' },
  ack_timeout: { name: 'ack_timeout', value: 5000, unit: 'ms', category: 'ack', min: 1000, max: 60000, description: 'ACK 超時時間' },
  max_retries: { name: 'max_retries', value: 3, category: 'retry', min: 0, max: 10, description: '最大重試次數' },
}

function TabContent() {
  const searchParams = useSearchParams()
  const tab = searchParams.get('tab') || 'overview'
  const store = useHandshakeStore()

  useEffect(() => {
    if (store.modules.length === 0) {
      store.setModules(MOCK_MODULES, 1)
      store.setNames(MOCK_NAMES)
      for (const event of MOCK_EVENTS) {
        store.addEvent(event)
      }
      for (const [moduleName, contacts] of Object.entries(MOCK_CONTACTS)) {
        store.setContacts(moduleName, contacts)
      }
      store.setParams(MOCK_PARAMS, 1)
    }
  }, [store])

  const TAB_MAP: Record<string, React.ComponentType> = {
    overview: HandshakeOverviewTab,
    modules: HandshakeModulesTab,
    names: HandshakeNamesTab,
    graph: HandshakeGraphTab,
    params: HandshakeParamsTab,
    logs: HandshakeLogsTab,
  }

  const TabComponent = TAB_MAP[tab] || HandshakeOverviewTab

  return (
    <div className="h-screen w-full bg-background">
      <TabComponent />
    </div>
  )
}

export default function TestHandshakePage() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center bg-background text-foreground">Loading...</div>}>
      <TabContent />
    </Suspense>
  )
}
