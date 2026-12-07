'use client'

import { useState, useMemo } from 'react'
import { useHandshakeStore } from '@/store/handshake-store'
import { Button } from '@/components/ui/button'
import { setParam, applyRecommendation, HandshakeApiError } from '@/lib/handshake-client'
import type { ParamDefinition, ParamRecommendation } from '@/lib/handshake-types'

const PARAM_CATEGORIES: Record<string, { label: string; description: string }> = {
  heartbeat: { label: '心跳', description: '心跳相關的時間參數' },
  ack: { label: 'ACK', description: 'ACK 相關的時間與重試參數' },
  bot: { label: 'Bot 層', description: 'Bot 層（slack_tick）的參數' },
  retry: { label: '重試', description: '重試相關的參數' },
  session: { label: '工作階段', description: '工作階段相關的參數' },
  other: { label: '其他', description: '其他參數' },
}

export function HandshakeParamsTab() {
  const {
    params,
    paramVersion,
    analysisReport,
    updateParam,
  } = useHandshakeStore()

  const [editingParam, setEditingParam] = useState<string | null>(null)
  const [editValue, setEditValue] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [applyingRecommendation, setApplyingRecommendation] = useState<string | null>(null)

  // 按類別分組參數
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

    // 驗證範圍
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
      await applyRecommendation(
        analysisReport.id,
        rec.param_name,
        rec.recommended_value
      )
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
    <div className="p-4 h-full flex flex-col gap-6 overflow-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-foreground">參數設定</h3>
          <p className="text-sm text-muted-foreground">
            調整交握模組的運行參數 · 版本 {paramVersion}
          </p>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center justify-between">
          <span>{error}</span>
          <Button variant="ghost" size="icon-sm" onClick={() => setError(null)}>
            ×
          </Button>
        </div>
      )}

      {/* Analysis Report - 後端尚未提供 */}
      {!analysisReport && (
        <div className="bg-card border border-border rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="text-yellow-400/70 text-lg">⚠</div>
            <div>
              <h4 className="text-sm font-semibold text-foreground">
                分析報告
              </h4>
              <p className="text-xs text-muted-foreground">
                後端尚未提供
              </p>
            </div>
          </div>
        </div>
      )}

      {analysisReport && analysisReport.status === 'sufficient' && (
        <div className="bg-card border border-border rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h4 className="text-sm font-semibold text-foreground">
                分析報告建議
              </h4>
              <p className="text-xs text-muted-foreground">
                基於 {analysisReport.sample_count} 筆樣本（
                {analysisReport.sample_days} 天）
              </p>
            </div>
            <span className="text-xs text-muted-foreground">
              {new Date(analysisReport.generated_at).toLocaleDateString()}
            </span>
          </div>
          <div className="space-y-2">
            {analysisReport.recommendations.map((rec) => (
              <div
                key={rec.param_name}
                className="flex items-center justify-between p-3 rounded-lg bg-surface-1"
              >
                <div>
                  <div className="text-sm font-medium text-foreground">
                    {rec.param_name}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {rec.reason}
                  </div>
                  <div className="text-xs mt-1">
                    <span className="text-muted-foreground">
                      {rec.current_value}
                    </span>
                    <span className="mx-2 text-primary">→</span>
                    <span className="text-foreground font-medium">
                      {rec.recommended_value}
                    </span>
                    <span
                      className={`ml-2 ${
                        rec.change_percent > 0
                          ? 'text-green-400'
                          : 'text-red-400'
                      }`}
                    >
                      {rec.change_percent > 0 ? '+' : ''}
                      {rec.change_percent.toFixed(0)}%
                    </span>
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => handleApplyRecommendation(rec)}
                  disabled={applyingRecommendation === rec.param_name}
                >
                  {applyingRecommendation === rec.param_name
                    ? '套用中...'
                    : '套用'}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {analysisReport && analysisReport.status === 'insufficient' && (
        <div className="bg-card border border-border rounded-lg p-4">
          <div className="text-sm text-muted-foreground">
            <span className="text-yellow-400 font-medium">數據不足</span> -
            需要至少 30 筆樣本且跨 3 天以上才能產生建議
          </div>
        </div>
      )}

      {/* Parameters by Category */}
      {Object.entries(PARAM_CATEGORIES).map(([category, { label, description }]) => {
        const categoryParams = groupedParams[category]
        if (!categoryParams || categoryParams.length === 0) return null

        return (
          <div key={category} className="bg-card border border-border rounded-lg">
            <div className="px-4 py-3 border-b border-border">
              <h4 className="text-sm font-semibold text-foreground">{label}</h4>
              <p className="text-xs text-muted-foreground">{description}</p>
            </div>
            <div className="divide-y divide-border">
              {categoryParams.map((param) => (
                <div
                  key={param.name}
                  className="px-4 py-3 flex items-center justify-between"
                >
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-foreground">
                      {param.name}
                    </div>
                    {param.description && (
                      <div className="text-xs text-muted-foreground truncate">
                        {param.description}
                      </div>
                    )}
                    {(param.min !== undefined || param.max !== undefined) && (
                      <div className="text-xs text-muted-foreground/60 mt-0.5">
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
                          className="w-24 px-2 py-1 bg-surface-1 border border-border rounded text-sm text-foreground text-right focus:border-primary/50 focus:outline-none"
                          autoFocus
                        />
                        <Button
                          size="xs"
                          onClick={handleSave}
                          disabled={busy}
                        >
                          {busy ? '...' : '儲存'}
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => setEditingParam(null)}
                        >
                          取消
                        </Button>
                      </>
                    ) : (
                      <>
                        <span className="text-sm font-mono text-foreground">
                          {formatValue(param.value, param.unit)}
                        </span>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() =>
                            handleEdit(param.name, param.value)
                          }
                        >
                          編輯
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      })}

      {Object.keys(groupedParams).length === 0 && (
        <div className="text-center py-12 text-muted-foreground/60">
          目前沒有可調整的參數
        </div>
      )}
    </div>
  )
}
