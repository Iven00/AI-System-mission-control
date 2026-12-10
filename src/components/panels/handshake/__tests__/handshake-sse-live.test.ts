/**
 * TI-4.5.4：SSE 事件轉接與名單即時更新（真實交握伺服器）
 *
 * @vitest-environment node
 *
 * 硬性規定：零 mock／stub／假 EventSource／假時鐘。
 * 伺服器不可用時標 BLOCKED（不計入失敗）。
 *
 * HANDSHAKE_SERVER_URL=http://127.0.0.1:<埠> pnpm exec vitest run src/components/panels/handshake/__tests__/handshake-sse-live.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import {
  adaptHandshakeEvent,
  shouldRefreshModuleList,
} from '@/lib/handshake-events'

const HANDSHAKE_SERVER_URL =
  process.env.HANDSHAKE_SERVER_URL || 'http://127.0.0.1:8080'

const namesToCleanup: string[] = []

async function checkHandshakeConnection(): Promise<boolean> {
  try {
    const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/health`, {
      signal: AbortSignal.timeout(3000),
    })
    return res.ok
  } catch {
    return false
  }
}

function uniqueName(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/** 以 fetch 讀取真實 SSE，收集 data: JSON 直到 predicate 或逾時 */
async function collectSseEvents(
  predicate: (events: Record<string, unknown>[]) => boolean,
  timeoutMs: number
): Promise<Record<string, unknown>[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const events: Record<string, unknown>[] = []

  try {
    const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/events`, {
      headers: { Accept: 'text/event-stream' },
      signal: controller.signal,
    })
    if (!res.ok || !res.body) {
      throw new Error(`SSE HTTP ${res.status}`)
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (!predicate(events)) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split('\n\n')
      buffer = parts.pop() || ''
      for (const frame of parts) {
        for (const line of frame.split('\n')) {
          if (!line.startsWith('data:')) continue
          const raw = line.slice(5).trim()
          if (!raw) continue
          try {
            events.push(JSON.parse(raw) as Record<string, unknown>)
          } catch {
            // 非 JSON 影格略過
          }
        }
      }
    }

    try {
      await reader.cancel()
    } catch {
      // ignore
    }
  } finally {
    clearTimeout(timer)
  }

  return events
}

async function createName(
  name: string,
  credential: string,
  moduleType = 'grok_bot'
): Promise<void> {
  const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/names`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      credential,
      module_type: moduleType,
      created_by: 'ti-4.5.4-test',
    }),
  })
  if (!res.ok) {
    throw new Error(`create name failed: ${res.status} ${await res.text()}`)
  }
  namesToCleanup.push(name)
}

async function registerModule(
  name: string,
  credential: string,
  moduleType = 'grok_bot'
): Promise<string> {
  const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      credential,
      module_type: moduleType,
    }),
  })
  const body = (await res.json()) as { ok?: boolean; instance_id?: string; error?: string }
  if (!body.ok || !body.instance_id) {
    throw new Error(`register failed: ${JSON.stringify(body)}`)
  }
  return body.instance_id
}

async function sendHeartbeat(
  name: string,
  credential: string,
  instanceId: string
): Promise<void> {
  const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      credential,
      instance_id: instanceId,
    }),
  })
  const body = (await res.json()) as { ok?: boolean; error?: string }
  if (!body.ok) {
    throw new Error(`heartbeat failed: ${JSON.stringify(body)}`)
  }
}

async function listModuleNames(): Promise<string[]> {
  const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/modules`)
  const body = (await res.json()) as { entries?: Array<{ name: string }> }
  return (body.entries || []).map((e) => e.name)
}

describe('TI-4.5.4 SSE 即時名單（真實伺服器）', () => {
  let isConnected = false

  beforeAll(async () => {
    isConnected = await checkHandshakeConnection()
    if (!isConnected) {
      console.warn(`BLOCKED: 交握模組不可用 (${HANDSHAKE_SERVER_URL})`)
    } else {
      console.log(`交握模組可用 (${HANDSHAKE_SERVER_URL})`)
    }
  })

  afterAll(async () => {
    for (const name of namesToCleanup) {
      try {
        await fetch(`${HANDSHAKE_SERVER_URL}/api/names/${name}`, {
          method: 'DELETE',
        })
      } catch {
        // ignore
      }
    }
  })

  describe('轉接純函式（真實 SSE JSON）', () => {
    it('餵真實 REGISTERED／HEARTBEAT_RECEIVED，轉成小寫鍵與 payload', async () => {
      if (!isConnected) {
        console.log('BLOCKED: 交握模組不可用')
        return
      }

      const name = uniqueName('adapt')
      const credential = `cred-${name}`

      // 先連 SSE，再註冊＋心跳，擷取真實事件（不是手捏假資料）
      // 以本案例名稱過濾，避免與並行整合測試的其他模組事件混淆
      const matchesName = (e: Record<string, unknown>, expected: string) => {
        const adapted = adaptHandshakeEvent(e)
        return adapted.payload.name === expected
      }
      const ssePromise = collectSseEvents((events) => {
        const mine = events.filter((e) => matchesName(e, name))
        const types = new Set(
          mine.map((e) => String(e.type || e.event_type || '').toUpperCase())
        )
        return types.has('REGISTERED') && types.has('HEARTBEAT_RECEIVED')
      }, 45000)

      await new Promise((r) => setTimeout(r, 400))
      await createName(name, credential)
      const instanceId = await registerModule(name, credential)
      await sendHeartbeat(name, credential, instanceId)

      const events = await ssePromise
      const registered = events.find(
        (e) =>
          (e.type === 'REGISTERED' || e.event_type === 'REGISTERED') &&
          matchesName(e, name)
      )
      const heartbeat = events.find(
        (e) =>
          (e.type === 'HEARTBEAT_RECEIVED' ||
            e.event_type === 'HEARTBEAT_RECEIVED') &&
          matchesName(e, name)
      )

      expect(registered, '應擷取到真實 REGISTERED 事件').toBeDefined()
      expect(heartbeat, '應擷取到真實 HEARTBEAT_RECEIVED 事件').toBeDefined()

      const adaptedReg = adaptHandshakeEvent(registered)
      expect(adaptedReg.name).toBe('registered')
      expect(adaptedReg.payload.name).toBe(name)
      expect(adaptedReg.raw).toBe(registered)
      expect(shouldRefreshModuleList(adaptedReg.name)).toBe(true)

      const adaptedHb = adaptHandshakeEvent(heartbeat)
      expect(adaptedHb.name).toBe('heartbeat_received')
      expect(adaptedHb.payload.name).toBe(name)
      expect(shouldRefreshModuleList(adaptedHb.name)).toBe(true)

      // 只有 event_type、沒有 type 的舊事件也能轉接（TI-4.11.4）
      const { type: _drop, ...onlyEventType } = registered as Record<
        string,
        unknown
      > & { type?: unknown }
      void _drop
      const adaptedLegacy = adaptHandshakeEvent(onlyEventType)
      expect(adaptedLegacy.name).toBe('registered')
      expect(adaptedLegacy.payload.name).toBe(name)

      console.log(
        'SAMPLE_REGISTERED_RAW',
        JSON.stringify(registered, null, 2)
      )
      console.log(
        'SAMPLE_REGISTERED_ADAPTED',
        JSON.stringify(
          { name: adaptedReg.name, payload: adaptedReg.payload },
          null,
          2
        )
      )
      console.log(
        'SAMPLE_HEARTBEAT_RAW',
        JSON.stringify(heartbeat, null, 2)
      )
      console.log(
        'SAMPLE_HEARTBEAT_ADAPTED',
        JSON.stringify(
          { name: adaptedHb.name, payload: adaptedHb.payload },
          null,
          2
        )
      )
    }, 60000)
  })

  describe('AC-TI4.5.4-1：註冊＋心跳後 15 秒內名單出現 gamma', () => {
    it('SSE 收到名單事件後重讀列表，15 秒內出現模組（不必重新整理頁面）', async () => {
      if (!isConnected) {
        console.log('BLOCKED: 交握模組不可用')
        return
      }

      // 使用固定名稱 gamma（加唯一後綴避免衝突）；AC 語意為新模組 gamma
      const gamma = uniqueName('gamma')
      const credential = `cred-${gamma}`

      const before = await listModuleNames()
      expect(before).not.toContain(gamma)

      const ssePromise = collectSseEvents((events) => {
        return events.some((e) => {
          const adapted = adaptHandshakeEvent(e)
          return (
            shouldRefreshModuleList(adapted.name) &&
            adapted.payload.name === gamma
          )
        })
      }, 45000)

      await new Promise((r) => setTimeout(r, 400))
      await createName(gamma, credential)
      const instanceId = await registerModule(gamma, credential)
      const heartbeatAt = Date.now()
      await sendHeartbeat(gamma, credential, instanceId)

      const events = await ssePromise
      expect(events.length, '應收到至少一筆真實 SSE 事件').toBeGreaterThan(0)

      // 模擬 Panel：轉接後觸發列表重讀（對應 scheduleModuleListRefresh → fetchData）
      let appearedAt: number | null = null
      const deadline = heartbeatAt + 15000
      while (Date.now() < deadline) {
        const names = await listModuleNames()
        if (names.includes(gamma)) {
          appearedAt = Date.now()
          break
        }
        await new Promise((r) => setTimeout(r, 200))
      }

      expect(
        appearedAt,
        `模組 ${gamma} 應在心跳後 15 秒內出現於列表`
      ).not.toBeNull()
      const elapsedSec = ((appearedAt as number) - heartbeatAt) / 1000
      console.log(
        `AC-TI4.5.4-1: ${gamma} 自心跳到列表出現 ${elapsedSec.toFixed(2)} 秒`
      )
      expect(elapsedSec).toBeLessThanOrEqual(15)

      // 畫面（Playwright）部分：本檔以列表／store 語意驗證；完整畫面截圖見 panel-artifacts/TI-4.5.4/
      // 若瀏覽器環境不可用，畫面驗收由截圖腳本標 BLOCKED
    }, 60000)
  })
})
