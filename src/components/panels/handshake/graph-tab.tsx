'use client'

import { useMemo, useRef, useCallback, useState, useEffect } from 'react'
import {
  GraphCanvas,
  GraphCanvasRef,
  type Theme,
  type GraphNode as ReagraphNode,
  type GraphEdge as ReagraphEdge,
  type InternalGraphNode,
} from 'reagraph'
import { useHandshakeStore } from '@/store/handshake-store'
import type { ConnectionStatus, ModuleType } from '@/lib/handshake-types'

const MODULE_TYPE_COLORS: Record<ModuleType, string> = {
  grok_bot: '#f38ba8',
  cursor: '#89b4fa',
  work_expansion: '#a6e3a1',
  dispatch: '#fab387',
}

const STATUS_COLORS: Record<ConnectionStatus, string> = {
  ONLINE: '#a6e3a1',
  SUSPECT: '#f9e2af',
  OFFLINE: '#6c7086',
  STOPPED: '#f38ba8',
}

const graphTheme: Theme = {
  canvas: {
    background: '#11111b',
    fog: '#11111b',
  },
  node: {
    fill: '#6c7086',
    activeFill: '#cba6f7',
    opacity: 1,
    selectedOpacity: 1,
    inactiveOpacity: 0.2,
    label: {
      color: '#cdd6f4',
      stroke: '#11111b',
      activeColor: '#f5f5f7',
    },
  },
  ring: {
    fill: '#6c7086',
    activeFill: '#cba6f7',
  },
  edge: {
    fill: '#45475a',
    activeFill: '#cba6f7',
    opacity: 0.3,
    selectedOpacity: 0.6,
    inactiveOpacity: 0.1,
    label: {
      color: '#6c7086',
      activeColor: '#cdd6f4',
    },
  },
  arrow: {
    fill: '#45475a',
    activeFill: '#cba6f7',
  },
  lasso: {
    background: 'rgba(203, 166, 247, 0.08)',
    border: 'rgba(203, 166, 247, 0.25)',
  },
}

export function HandshakeGraphTab() {
  const { modules, contacts, communicationStats, setSelectedModule, setActiveTab } =
    useHandshakeStore()

  const graphRef = useRef<GraphCanvasRef | null>(null)
  const [actives, setActives] = useState<string[]>([])
  const [hoveredNode, setHoveredNode] = useState<{
    label: string
    sub?: string
  } | null>(null)

  // 建立節點和邊
  const { graphNodes, graphEdges } = useMemo(() => {
    const nodes: ReagraphNode[] = []
    const edges: ReagraphEdge[] = []

    // 為每個模組建立節點
    modules.forEach((module) => {
      const statusColor = STATUS_COLORS[module.status]
      const typeColor = MODULE_TYPE_COLORS[module.module_type]

      nodes.push({
        id: module.name,
        label: module.name,
        fill: module.status === 'ONLINE' ? typeColor : statusColor,
        size: module.status === 'ONLINE' ? 8 : 5,
        data: {
          module_type: module.module_type,
          status: module.status,
          capabilities: module.capabilities,
          channels: module.channels,
        },
      })
    })

    // 從小清單建立邊
    Object.entries(contacts).forEach(([moduleName, contactList]) => {
      contactList.forEach((contact) => {
        const edgeId = `${moduleName}->${contact.name}`
        if (!edges.some((e) => e.id === edgeId)) {
          edges.push({
            id: edgeId,
            source: moduleName,
            target: contact.name,
            label: contact.message_count ? `${contact.message_count}` : undefined,
            fill:
              contact.failure_count && contact.failure_count > 0
                ? '#f38ba8'
                : undefined,
          })
        }
      })
    })

    // 從通訊統計建立邊（如果沒有從小清單建立）
    communicationStats.forEach((stat) => {
      const edgeId = `${stat.source}->${stat.target}`
      if (!edges.some((e) => e.id === edgeId)) {
        edges.push({
          id: edgeId,
          source: stat.source,
          target: stat.target,
          label: `${stat.message_count}`,
          fill:
            stat.failure_count > 0
              ? '#f38ba8'
              : stat.success_count > 0
                ? '#a6e3a1'
                : undefined,
        })
      }
    })

    return { graphNodes: nodes, graphEdges: edges }
  }, [modules, contacts, communicationStats])

  // Auto-fit
  useEffect(() => {
    if (!graphNodes.length) return
    const timers = [800, 2000, 4000].map((delay) =>
      setTimeout(
        () => graphRef.current?.fitNodesInView(undefined, { animated: false }),
        delay
      )
    )
    return () => timers.forEach(clearTimeout)
  }, [graphNodes.length])

  const handleNodeClick = useCallback(
    (node: InternalGraphNode) => {
      setSelectedModule(node.id)
      setActiveTab('modules')
    },
    [setSelectedModule, setActiveTab]
  )

  const handleNodeHover = useCallback(
    (node: InternalGraphNode) => {
      setActives([node.id])
      const data = node.data as {
        module_type: ModuleType
        status: ConnectionStatus
        capabilities: string[]
        channels: string[]
      }
      setHoveredNode({
        label: node.id,
        sub: `${data.module_type.replace('_', ' ')} · ${data.status} · ${data.capabilities.length} 能力`,
      })
    },
    []
  )

  const handleNodeUnhover = useCallback(() => {
    setActives([])
    setHoveredNode(null)
  }, [])

  const handleCanvasClick = useCallback(() => {
    setActives([])
    setHoveredNode(null)
  }, [])

  if (modules.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center h-full gap-2"
        style={{ background: '#11111b' }}
      >
        <span className="text-[#6c7086] text-sm">目前沒有已註冊的模組</span>
        <span className="text-[#45475a] text-xs">
          模組註冊後將在此顯示關係圖
        </span>
      </div>
    )
  }

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{ background: '#11111b' }}
    >
      <GraphCanvas
        ref={graphRef}
        nodes={graphNodes}
        edges={graphEdges}
        theme={graphTheme}
        layoutType="forceDirected2d"
        layoutOverrides={{
          linkDistance: 100,
          nodeStrength: -80,
        }}
        labelType="auto"
        edgeArrowPosition="end"
        animated={true}
        draggable={true}
        defaultNodeSize={6}
        minNodeSize={3}
        maxNodeSize={12}
        cameraMode="pan"
        actives={actives}
        onNodeClick={handleNodeClick}
        onNodePointerOver={handleNodeHover}
        onNodePointerOut={handleNodeUnhover}
        onCanvasClick={handleCanvasClick}
      />

      {/* 圖例 */}
      <div className="absolute top-3 left-3 z-10">
        <div className="px-3 py-2 rounded-lg bg-[#1e1e2e]/90 backdrop-blur-xl border border-[#45475a]/40 shadow-lg">
          <div className="text-[10px] font-semibold text-[#6c7086] mb-2">
            模組類型
          </div>
          <div className="flex flex-wrap gap-2 text-[9px]">
            {Object.entries(MODULE_TYPE_COLORS).map(([type, color]) => (
              <span key={type} className="flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className="text-[#a6adc8] capitalize">
                  {type.replace('_', ' ')}
                </span>
              </span>
            ))}
          </div>
          <div className="text-[10px] font-semibold text-[#6c7086] mt-3 mb-2">
            狀態
          </div>
          <div className="flex flex-wrap gap-2 text-[9px]">
            {Object.entries(STATUS_COLORS).map(([status, color]) => (
              <span key={status} className="flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className="text-[#a6adc8]">
                  {status === 'ONLINE'
                    ? '上線'
                    : status === 'SUSPECT'
                      ? '可疑'
                      : status === 'OFFLINE'
                        ? '離線'
                        : '停止'}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 統計 */}
      <div className="absolute top-3 right-3 z-10">
        <div className="px-3 py-2 rounded-lg bg-[#1e1e2e]/90 backdrop-blur-xl border border-[#45475a]/40 shadow-lg">
          <div className="flex items-center gap-4 text-[10px] font-mono">
            <span>
              <span className="text-[#cdd6f4]">{modules.length}</span>
              <span className="text-[#585b70] ml-1">模組</span>
            </span>
            <span className="text-[#313244]">|</span>
            <span>
              <span className="text-[#cdd6f4]">{graphEdges.length}</span>
              <span className="text-[#585b70] ml-1">連線</span>
            </span>
            <span className="text-[#313244]">|</span>
            <span>
              <span className="text-[#a6e3a1]">
                {modules.filter((m) => m.status === 'ONLINE').length}
              </span>
              <span className="text-[#585b70] ml-1">上線</span>
            </span>
          </div>
        </div>
      </div>

      {/* Hover tooltip */}
      {hoveredNode && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
          <div className="px-3 py-2 rounded-lg bg-[#1e1e2e]/95 backdrop-blur-xl border border-[#45475a]/40 shadow-2xl max-w-sm">
            <div className="text-[11px] font-mono text-[#cdd6f4]">
              {hoveredNode.label}
            </div>
            {hoveredNode.sub && (
              <div className="text-[10px] font-mono text-[#6c7086] mt-0.5">
                {hoveredNode.sub}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 操作提示 */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 text-[9px] font-mono text-[#313244] pointer-events-none select-none">
        拖曳平移 · 滾輪縮放 · 點擊節點查看詳情
      </div>
    </div>
  )
}
