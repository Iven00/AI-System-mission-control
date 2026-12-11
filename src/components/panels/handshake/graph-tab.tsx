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
    background: 'var(--color-surface-0, #0a0a0f)',
    fog: 'var(--color-surface-0, #0a0a0f)',
  },
  node: {
    fill: '#6c7086',
    activeFill: 'var(--color-primary, #cba6f7)',
    opacity: 1,
    selectedOpacity: 1,
    inactiveOpacity: 0.2,
    label: {
      color: 'var(--color-foreground, #cdd6f4)',
      stroke: 'var(--color-surface-0, #0a0a0f)',
      activeColor: 'var(--color-foreground, #f5f5f7)',
    },
  },
  ring: {
    fill: '#6c7086',
    activeFill: 'var(--color-primary, #cba6f7)',
  },
  edge: {
    fill: '#45475a',
    activeFill: 'var(--color-primary, #cba6f7)',
    opacity: 0.3,
    selectedOpacity: 0.6,
    inactiveOpacity: 0.1,
    label: {
      color: '#6c7086',
      activeColor: 'var(--color-foreground, #cdd6f4)',
    },
  },
  arrow: {
    fill: '#45475a',
    activeFill: 'var(--color-primary, #cba6f7)',
  },
  lasso: {
    background: 'rgba(203, 166, 247, 0.08)',
    border: 'rgba(203, 166, 247, 0.25)',
  },
}

export function HandshakeGraphTab() {
  const { modules, contacts, setSelectedModule, setActiveTab } = useHandshakeStore()

  const graphRef = useRef<GraphCanvasRef | null>(null)
  const [actives, setActives] = useState<string[]>([])
  const [hoveredNode, setHoveredNode] = useState<{ label: string; sub?: string } | null>(null)

  const { graphNodes, graphEdges } = useMemo(() => {
    const nodes: ReagraphNode[] = []
    const edges: ReagraphEdge[] = []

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

    Object.entries(contacts).forEach(([moduleName, contactList]) => {
      contactList.forEach((contact) => {
        const edgeId = `${moduleName}->${contact.name}`
        if (!edges.some((e) => e.id === edgeId)) {
          edges.push({
            id: edgeId,
            source: moduleName,
            target: contact.name,
            label: contact.add_reason || undefined,
            fill: contact.status === 'OFFLINE' ? '#f38ba8' : undefined,
          })
        }
      })
    })

    return { graphNodes: nodes, graphEdges: edges }
  }, [modules, contacts])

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

  const handleNodeHover = useCallback((node: InternalGraphNode) => {
    setActives([node.id])
    const data = node.data as {
      module_type: ModuleType
      status: ConnectionStatus
      capabilities: string[]
    }
    setHoveredNode({
      label: node.id,
      sub: `${data.module_type.replace('_', ' ')} · ${data.status} · ${data.capabilities.length} 能力`,
    })
  }, [])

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
      <div className="flex h-full flex-col items-center justify-center gap-2 bg-surface-0 p-8">
        <p className="text-sm text-muted-foreground">目前沒有已註冊的模組</p>
        <p className="text-xs text-muted-foreground/60">模組註冊後將在此顯示關係圖</p>
      </div>
    )
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-surface-0">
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
      <div className="absolute left-3 top-3 z-10">
        <div className="rounded-lg border border-border/30 bg-background/90 px-3 py-2 shadow-lg backdrop-blur-sm">
          <div className="mb-2 text-[10px] font-medium text-muted-foreground">模組類型</div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(MODULE_TYPE_COLORS).map(([type, color]) => (
              <span key={type} className="flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                <span className="text-[9px] capitalize text-muted-foreground">
                  {type.replace('_', ' ')}
                </span>
              </span>
            ))}
          </div>
          <div className="mb-2 mt-3 text-[10px] font-medium text-muted-foreground">狀態</div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(STATUS_COLORS).map(([status, color]) => (
              <span key={status} className="flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
                <span className="text-[9px] text-muted-foreground">
                  {status === 'ONLINE' ? '上線' : status === 'SUSPECT' ? '可疑' : status === 'OFFLINE' ? '離線' : '停止'}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 統計 */}
      <div className="absolute right-3 top-3 z-10">
        <div className="rounded-lg border border-border/30 bg-background/90 px-3 py-2 shadow-lg backdrop-blur-sm">
          <div className="flex items-center gap-4 font-mono text-[10px]">
            <span>
              <span className="text-foreground">{modules.length}</span>
              <span className="ml-1 text-muted-foreground">模組</span>
            </span>
            <span className="text-border/50">|</span>
            <span>
              <span className="text-foreground">{graphEdges.length}</span>
              <span className="ml-1 text-muted-foreground">連線</span>
            </span>
            <span className="text-border/50">|</span>
            <span>
              <span className="text-success">{modules.filter((m) => m.status === 'ONLINE').length}</span>
              <span className="ml-1 text-muted-foreground">上線</span>
            </span>
          </div>
        </div>
      </div>

      {/* Hover 提示 */}
      {hoveredNode && (
        <div className="pointer-events-none absolute bottom-16 left-1/2 z-10 -translate-x-1/2">
          <div className="max-w-sm rounded-lg border border-border/30 bg-background/95 px-3 py-2 shadow-2xl backdrop-blur-sm">
            <div className="font-mono text-[11px] text-foreground">{hoveredNode.label}</div>
            {hoveredNode.sub && (
              <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                {hoveredNode.sub}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 操作提示 */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 select-none font-mono text-[9px] text-muted-foreground/40">
        拖曳平移 · 滾輪縮放 · 點擊節點查看詳情
      </div>
    </div>
  )
}
