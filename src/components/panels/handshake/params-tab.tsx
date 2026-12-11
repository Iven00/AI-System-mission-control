'use client'

import { useState, useMemo } from 'react'
import { useHandshakeStore } from '@/store/handshake-store'
import { Button } from '@/components/ui/button'
import { setParam, applyRecommendation, HandshakeApiError } from '@/lib/handshake-client'
import type { ParamDefinition, ParamRecommendation } from '@/lib/handshake-types'

const PARAM_CATEGORIES: Record<string, { label: string; desc: string }> = {
  heartbeat: { label: '心跳', desc: '心跳相關的時間參數' },
  ack: { label: 'ACK', desc: 'ACK 相關的時間與重試參數' },
  bot: { label: 'Bot 層', desc: 'Bot 層（slack_tick）的參數' },
  retry: { label: '重試', desc: '重試相關的參數' },
  session: { label: '工作階段', desc: '工作階段相關的參數' },
  other: { label: '其他', desc: '其他參數' },
}

export function HandshakeParamsTab() {
  const { params, paramVersion, analysisReport, updateParam } = useHandshakeStore()

  const [editingParam, setEditingParam] = useState<string | null>(null)
  const [editValue, setEditValue] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [applyingRecommendation, setApplyingRecommendation] = useState<string | null>(null)

  const groupedParams = useMemo(() => {
    const groups: Record<string, ParamDefinition[]> = {}
    Object.entries(params).forEach(([name, param]) => {
      const category = param.category || 'other'
      if (!groups[category]) groups[category] = []
      groups[category].push({ ...param, name })
    })
    return groups
  }, [params])

  const handleEdit = (name: string, currentValue: number | string) => {
    setEditingParam(name)
    setEditValue(String(currentValue))
    setError(null)
  }

  const handleSave = async () => {
    if (!editingParam) return

    const param = params[editingParam]
    const numValue = Number(editValue)

    if (param.min !== undefined && numValue < param.min) {
      setError(`數值不能小於 ${param.min}`)
      return
    }
    if (param.max !== undefined && numValue > param.max) {
      setError(`數值不能大於 ${param.max}`)
      return
    }

    setBusy(true)
    setError(null)
    try {
      await setParam(editingParam, numValue, 'admin')
      updateParam(editingParam, numValue)
      setEditingParam(null)
    } catch (err) {
      setError(err instanceof HandshakeApiError ? err.message : '儲存失敗')
    } finally {
      setBusy(false)
    }
  }

  const handleApplyRecommendation = async (rec: ParamRecommendation) => {
    if (!analysisReport) return

    setApplyingRecommendation(rec.param_name)
    try {
      await applyRecommendation(analysisReport.id, rec.param_name, rec.recommended_value)
      updateParam(rec.param_name, rec.recommended_value)
    } catch (err) {
      setError(err instanceof HandshakeApiError ? err.message : '套用失敗')
    } finally {
      setApplyingRecommendation(null)
    }
  }

  const formatValue = (value: number | string, unit?: string) => {
    if (typeof value === 'number') {
      if (unit === 'ms') return `${value} ms`
      if (unit === 's') return `${value} 秒`
      if (unit === 'min') return `${value} 分鐘`
      return String(value)
    }
    return value
  }

  return (
    <div className="flex h-full flex-col gap-6 overflow-auto p-4 md:p-6">
      {/* 標題 */}
      <header>
        <h2 className="text-lg font-semibold text-foreground">參數設定</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          調整交握模組的運行參數 · 版本 {paramVersion}
        </p>
      </header>

      {/* 錯誤提示 */}
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="shrink-0 rounded p-1 hover:bg-destructive/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
            aria-label="關閉錯誤訊息"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
      )}

      {/* 分析報告 - 後端尚未提供 */}
      {!analysisReport && (
        <section className="rounded-xl border border-border/50 bg-surface-0/50 p-4">
          <div className="flex items-center gap-3">
            <span className="text-lg text-warning/70" aria-hidden="true">⚠</span>
            <div>
              <h3 className="text-sm font-semibold text-foreground">分析報告</h3>
              <p className="text-xs text-muted-foreground">後端尚未提供</p>
            </div>
          </div>
        </section>
      )}

      {/* 有效分析報告 */}
      {analysisReport && analysisReport.status === 'sufficient' && (
        <section className="rounded-xl border border-primary/30 bg-primary/5 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-foreground">分析報告建議</h3>
              <p className="text-xs text-muted-foreground">
                基於 {analysisReport.sample_count} 筆樣本（{analysisReport.sample_days} 天）
              </p>
            </div>
            <span className="text-xs text-muted-foreground">
              {new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(
                new Date(analysisReport.generated_at)
              )}
            </span>
          </div>
          <div className="space-y-2">
            {analysisReport.recommendations.map((rec) => (
              <div
                key={rec.param_name}
                className="flex items-center justify-between gap-4 rounded-lg bg-background/50 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-foreground">{rec.param_name}</div>
                  <div className="truncate text-xs text-muted-foreground">{rec.reason}</div>
                  <div className="mt-1 flex items-center gap-2 text-xs">
                    <span className="tabular-nums text-muted-foreground">{rec.current_value}</span>
                    <span className="text-primary">→</span>
                    <span className="tabular-nums font-medium text-foreground">{rec.recommended_value}</span>
                    <span className={rec.change_percent > 0 ? 'text-success' : 'text-destructive'}>
                      {rec.change_percent > 0 ? '+' : ''}{rec.change_percent.toFixed(0)}%
                    </span>
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => handleApplyRecommendation(rec)}
                  disabled={applyingRecommendation === rec.param_name}
                >
                  {applyingRecommendation === rec.param_name ? '套用中…' : '套用'}
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 數據不足 */}
      {analysisReport && analysisReport.status === 'insufficient' && (
        <section className="rounded-xl border border-warning/30 bg-warning/5 p-4">
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-warning">數據不足</span> —
            需要至少 30 筆樣本且跨 3 天以上才能產生建議
          </p>
        </section>
      )}

      {/* 參數列表 */}
      {Object.entries(PARAM_CATEGORIES).map(([category, { label, desc }]) => {
        const categoryParams = groupedParams[category]
        if (!categoryParams || categoryParams.length === 0) return null

        return (
          <section key={category} className="rounded-xl border border-border/50 bg-surface-0/50">
            <header className="border-b border-border/50 px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground">{label}</h3>
              <p className="text-xs text-muted-foreground">{desc}</p>
            </header>
            <div className="divide-y divide-border/30">
              {categoryParams.map((param) => (
                <div
                  key={param.name}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-foreground">{param.name}</div>
                    {param.description && (
                      <div className="truncate text-xs text-muted-foreground">{param.description}</div>
                    )}
                    {(param.min !== undefined || param.max !== undefined) && (
                      <div className="mt-0.5 text-xs text-muted-foreground/60">
                        範圍: {param.min ?? '-∞'} ~ {param.max ?? '∞'}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {editingParam === param.name ? (
                      <>
                        <input
                          type="number"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          min={param.min}
                          max={param.max}
                          autoFocus
                          className="h-9 w-24 rounded-lg border border-border/50 bg-surface-0 px-2 text-right text-sm tabular-nums text-foreground focus:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                        />
                        <Button size="sm" onClick={handleSave} disabled={busy}>
                          {busy ? '…' : '儲存'}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditingParam(null)}>
                          取消
                        </Button>
                      </>
                    ) : (
                      <>
                        <span className="tabular-nums text-sm font-medium text-foreground">
                          {formatValue(param.value, param.unit)}
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleEdit(param.name, param.value)}
                        >
                          編輯
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )
      })}

      {/* 無參數 */}
      {Object.keys(groupedParams).length === 0 && (
        <div className="flex h-full min-h-[200px] items-center justify-center rounded-xl border border-dashed border-border/50 bg-surface-0/30">
          <p className="text-sm text-muted-foreground/60">目前沒有可調整的參數</p>
        </div>
      )}
    </div>
  )
}
