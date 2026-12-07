/**
 * 交握模組狀態管理
 * 使用 Zustand 管理面板的全域狀態
 */

import { create } from 'zustand'
import type {
  ModuleEntry,
  NameEntry,
  ContactEntry,
  SystemStatus,
  ParamDefinition,
  CommunicationStats,
  AnalysisReport,
  HandshakeEvent,
} from '@/lib/handshake-types'

interface HandshakeState {
  // 連線狀態
  connected: boolean
  connectionError: string | null
  lastConnectedAt: number | null

  // 模組清單（大清單）
  modules: ModuleEntry[]
  registryVersion: number

  // 名稱清單
  names: NameEntry[]

  // 小清單（依模組）
  contacts: Record<string, ContactEntry[]>

  // 通訊統計
  communicationStats: CommunicationStats[]

  // 系統狀態
  systemStatus: SystemStatus | null

  // 參數
  params: Record<string, ParamDefinition>
  paramVersion: number

  // 分析報告
  analysisReport: AnalysisReport | null

  // 事件歷史（最近 100 筆）
  events: HandshakeEvent[]

  // UI 狀態
  selectedModule: string | null
  activeTab: 'overview' | 'modules' | 'names' | 'graph' | 'params' | 'logs'

  // Actions
  setConnected: (connected: boolean, error?: string | null) => void
  setModules: (modules: ModuleEntry[], version: number) => void
  updateModule: (module: ModuleEntry) => void
  removeModule: (name: string) => void
  setNames: (names: NameEntry[]) => void
  addName: (name: NameEntry) => void
  removeName: (name: string) => void
  updateNameRevoked: (name: string, revoked: boolean) => void
  setContacts: (moduleName: string, contacts: ContactEntry[]) => void
  addContact: (moduleName: string, contact: ContactEntry) => void
  removeContact: (moduleName: string, targetName: string) => void
  setCommunicationStats: (stats: CommunicationStats[]) => void
  setSystemStatus: (status: SystemStatus) => void
  setParams: (params: Record<string, ParamDefinition>, version: number) => void
  updateParam: (name: string, value: number | string) => void
  setAnalysisReport: (report: AnalysisReport | null) => void
  addEvent: (event: HandshakeEvent) => void
  setSelectedModule: (name: string | null) => void
  setActiveTab: (tab: HandshakeState['activeTab']) => void
  reset: () => void
}

const initialState = {
  connected: false,
  connectionError: null,
  lastConnectedAt: null,
  modules: [],
  registryVersion: 0,
  names: [],
  contacts: {},
  communicationStats: [],
  systemStatus: null,
  params: {},
  paramVersion: 0,
  analysisReport: null,
  events: [],
  selectedModule: null,
  activeTab: 'overview' as const,
}

export const useHandshakeStore = create<HandshakeState>((set) => ({
  ...initialState,

  setConnected: (connected, error = null) =>
    set({
      connected,
      connectionError: error,
      lastConnectedAt: connected ? Date.now() : null,
    }),

  setModules: (modules, version) =>
    set({ modules, registryVersion: version }),

  updateModule: (module) =>
    set((state) => ({
      modules: state.modules.some((m) => m.name === module.name)
        ? state.modules.map((m) => (m.name === module.name ? module : m))
        : [...state.modules, module],
    })),

  removeModule: (name) =>
    set((state) => ({
      modules: state.modules.filter((m) => m.name !== name),
    })),

  setNames: (names) => set({ names }),

  addName: (name) =>
    set((state) => ({
      names: [...state.names, name],
    })),

  removeName: (name) =>
    set((state) => ({
      names: state.names.filter((n) => n.name !== name),
    })),

  updateNameRevoked: (name, revoked) =>
    set((state) => ({
      names: state.names.map((n) =>
        n.name === name ? { ...n, revoked } : n
      ),
    })),

  setContacts: (moduleName, contacts) =>
    set((state) => ({
      contacts: { ...state.contacts, [moduleName]: contacts },
    })),

  addContact: (moduleName, contact) =>
    set((state) => ({
      contacts: {
        ...state.contacts,
        [moduleName]: [...(state.contacts[moduleName] || []), contact],
      },
    })),

  removeContact: (moduleName, targetName) =>
    set((state) => ({
      contacts: {
        ...state.contacts,
        [moduleName]: (state.contacts[moduleName] || []).filter(
          (c) => c.name !== targetName
        ),
      },
    })),

  setCommunicationStats: (stats) => set({ communicationStats: stats }),

  setSystemStatus: (status) => set({ systemStatus: status }),

  setParams: (params, version) => set({ params, paramVersion: version }),

  updateParam: (name, value) =>
    set((state) => ({
      params: {
        ...state.params,
        [name]: { ...state.params[name], value },
      },
    })),

  setAnalysisReport: (report) => set({ analysisReport: report }),

  addEvent: (event) =>
    set((state) => ({
      events: [event, ...state.events].slice(0, 100),
    })),

  setSelectedModule: (name) => set({ selectedModule: name }),

  setActiveTab: (tab) => set({ activeTab: tab }),

  reset: () => set(initialState),
}))
