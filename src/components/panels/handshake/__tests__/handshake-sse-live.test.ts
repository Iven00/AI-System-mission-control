/**
 * TI-4.5.4：SSE 事件轉接與名單即時更新（真實交握伺服器＋真實 Panel）
 *
 * @vitest-environment node
 *
 * 硬性規定：零 mock／stub／假 EventSource／假時鐘。
 * 伺服器或 Panel／瀏覽器不可用時 skip（不計入 passed）。
 *
 * 環境變數：
 *   HANDSHAKE_SERVER_URL=http://127.0.0.1:<埠>
 *   MC_URL=http://127.0.0.1:<Panel埠>          （AC Playwright 用）
 *   MC_USERNAME / MC_PASSWORD                   （預設 admin / temp-pass-ti454）
 *
 * HANDSHAKE_SERVER_URL=... MC_URL=... pnpm exec vitest run \
 *   src/components/panels/handshake/__tests__/handshake-sse-live.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { chromium, type Browser } from 'playwright'
import {
  adaptHandshakeEvent,
  applyHandshakeSseEvent,
  shouldRefreshModuleList,
} from '@/lib/handshake-events'

const HANDSHAKE_SERVER_URL =
  process.env.HANDSHAKE_SERVER_URL || 'http://127.0.0.1:8080'
const MC_URL = process.env.MC_URL || 'http://127.0.0.1:3045'
const MC_USERNAME = process.env.MC_USERNAME || 'admin'
const MC_PASSWORD = process.env.MC_PASSWORD || 'temp-pass-ti454'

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

async function checkPanelConnection(): Promise<boolean> {
  try {
    const res = await fetch(`${MC_URL}/login`, {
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
  const body = (await res.json()) as {
    ok?: boolean
    instance_id?: string
    error?: string
  }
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

async function dismissOverlays(
  page: import('playwright').Page
): Promise<void> {
  for (let i = 0; i < 8; i++) {
    const skip = page.getByRole('button', { name: /Skip setup|跳過|Skip/i })
    if (await skip.isVisible({ timeout: 600 }).catch(() => false)) {
      await skip.click({ force: true })
      await page.waitForTimeout(400)
      continue
    }
    // Next/Issues 浮層
    const issueClose = page
      .locator('text=/\\d+\\s*Issues?/i')
      .locator('..')
      .locator('button, [aria-label*="Close"], [aria-label*="關閉"]')
    if (await issueClose.first().isVisible({ timeout: 400 }).catch(() => false)) {
      await issueClose.first().click({ force: true }).catch(() => {})
      await page.waitForTimeout(200)
    }
    break
  }
  // 移除 Next.js dev overlay（攔截 pointer events，不影響 Panel 邏輯）
  await page.evaluate(() => {
    document.querySelectorAll('nextjs-portal').forEach((el) => el.remove())
    document
      .querySelectorAll('[data-nextjs-dev-overlay], [data-nextjs-toast]')
      .forEach((el) => el.remove())
  })
  await page.keyboard.press('Escape').catch(() => {})
}

describe('TI-4.5.4 SSE 即時名單（真實伺服器）', () => {
  let handshakeOk = false
  let panelOk = false
  let browser: Browser | null = null

  beforeAll(async () => {
    handshakeOk = await checkHandshakeConnection()
    panelOk = await checkPanelConnection()
    if (!handshakeOk) {
      console.warn(`BLOCKED: 交握模組不可用 (${HANDSHAKE_SERVER_URL})`)
    } else {
      console.log(`交握模組可用 (${HANDSHAKE_SERVER_URL})`)
    }
    if (!panelOk) {
      console.warn(`BLOCKED: Panel 不可用 (${MC_URL})`)
    } else {
      console.log(`Panel 可用 (${MC_URL})`)
    }
    try {
      browser = await chromium.launch({ headless: true })
    } catch (err) {
      console.warn('BLOCKED: Playwright Chromium 無法啟動', err)
      browser = null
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
    await browser?.close()
  })

  describe('轉接純函式（真實 SSE JSON）', () => {
    it('餵真實 REGISTERED／HEARTBEAT_RECEIVED，轉成小寫鍵與 payload，並經 applyHandshakeSseEvent 觸發刷新接線', async (ctx) => {
      if (!handshakeOk) {
        ctx.skip()
      }

      const name = uniqueName('adapt')
      const credential = `cred-${name}`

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
      expect(shouldRefreshModuleList(adaptedReg.name)).toBe(true)

      const adaptedHb = adaptHandshakeEvent(heartbeat)
      expect(adaptedHb.name).toBe('heartbeat_received')
      expect(shouldRefreshModuleList(adaptedHb.name)).toBe(true)

      // Panel 接線：真實事件經 applyHandshakeSseEvent 必須呼叫 onModuleListRefresh
      let refreshCalls = 0
      const recorded: string[] = []
      applyHandshakeSseEvent(registered, {
        onEvent: (ev) => {
          recorded.push(ev.type)
        },
        onModuleListRefresh: () => {
          refreshCalls += 1
        },
      })
      applyHandshakeSseEvent(heartbeat, {
        onEvent: (ev) => {
          recorded.push(ev.type)
        },
        onModuleListRefresh: () => {
          refreshCalls += 1
        },
      })
      expect(recorded).toEqual(['registered', 'heartbeat_received'])
      expect(refreshCalls).toBe(2)

      console.log(
        'SAMPLE_REGISTERED_RAW',
        JSON.stringify(registered, null, 2)
      )
      console.log(
        'SAMPLE_HEARTBEAT_RAW',
        JSON.stringify(heartbeat, null, 2)
      )
    }, 60000)

    it('名稱讀取順序：先 type、沒有才 event_type（由真實事件衍生欄位）', async (ctx) => {
      if (!handshakeOk) {
        ctx.skip()
      }

      const name = uniqueName('order')
      const credential = `cred-${name}`
      const ssePromise = collectSseEvents((events) => {
        return events.some((e) => {
          const a = adaptHandshakeEvent(e)
          return (
            a.name === 'registered' && a.payload.name === name
          )
        })
      }, 45000)

      await new Promise((r) => setTimeout(r, 400))
      await createName(name, credential)
      const instanceId = await registerModule(name, credential)
      await sendHeartbeat(name, credential, instanceId)
      const events = await ssePromise
      const registered = events.find((e) => {
        const a = adaptHandshakeEvent(e)
        return a.name === 'registered' && a.payload.name === name
      })
      expect(registered).toBeDefined()

      // 由真實事件衍生：兩欄不同值 → 必須讀 type
      const typeWins = {
        ...(registered as Record<string, unknown>),
        type: 'STATUS_CHANGED',
        event_type: 'REGISTERED',
      }
      expect(adaptHandshakeEvent(typeWins).name).toBe('status_changed')
      expect(shouldRefreshModuleList('status_changed')).toBe(true)

      // 只有 type
      const onlyType = { ...(registered as Record<string, unknown>) }
      delete onlyType.event_type
      onlyType.type = 'HEARTBEAT_RECEIVED'
      expect(adaptHandshakeEvent(onlyType).name).toBe('heartbeat_received')

      // 只有 event_type（舊事件）
      const onlyEventType = { ...(registered as Record<string, unknown>) }
      delete onlyEventType.type
      onlyEventType.event_type = 'REGISTRATION_EXPIRED'
      expect(adaptHandshakeEvent(onlyEventType).name).toBe(
        'registration_expired'
      )
    }, 60000)
  })

  describe('伺服器端前提（非 AC：只驗證交握列表在心跳後可見）', () => {
    it('交握 GET /api/modules 在註冊＋心跳後可查到模組（Panel 重讀的資料來源）', async (ctx) => {
      if (!handshakeOk) {
        ctx.skip()
      }

      const gamma = uniqueName('srv-gamma')
      const credential = `cred-${gamma}`
      await createName(gamma, credential)
      const instanceId = await registerModule(gamma, credential)
      await sendHeartbeat(gamma, credential, instanceId)

      const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/modules`)
      const body = (await res.json()) as { entries?: Array<{ name: string }> }
      const names = (body.entries || []).map((e) => e.name)
      expect(names).toContain(gamma)
    }, 30000)
  })

  describe('AC-TI4.5.4-1：Playwright 真實 Panel（關閉輪詢，依 SSE 刷新）', () => {
    it('Panel 已連 SSE；gamma 註冊＋心跳後 15 秒內畫面出現，不重新整理', async (ctx) => {
      if (!handshakeOk || !panelOk || !browser) {
        ctx.skip()
      }

      const page = await browser!.newPage({
        viewport: { width: 1280, height: 800 },
      })
      try {
        await page.goto(`${MC_URL}/login`, {
          waitUntil: 'networkidle',
          timeout: 60000,
        })
        await page.fill('#username', MC_USERNAME)
        await page.fill('#password', MC_PASSWORD)
        await Promise.all([
          page
            .waitForURL((u) => !u.pathname.includes('/login'), {
              timeout: 30000,
            })
            .catch(() => {}),
          page.click('button[type="submit"]'),
        ])
        await page.waitForTimeout(800)
        await dismissOverlays(page)

        await page.goto(`${MC_URL}/handshake`, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        })
        await page.waitForTimeout(1200)
        await dismissOverlays(page)
        await page.waitForSelector('text=交握模組', { timeout: 30000 })

        await dismissOverlays(page)
        await page.getByRole('tab', { name: '模組總表' }).click({ force: true })
        await page.waitForTimeout(800)

        // 關閉 10 秒輪詢，確保更新來自 SSE → scheduleModuleListRefresh
        const autoBtn = page
          .locator('button[aria-pressed="true"]')
          .filter({ hasText: '自動更新' })
        if (await autoBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await autoBtn.click({ force: true })
          await page.waitForTimeout(300)
        }

        const gamma = uniqueName('gamma')
        const credential = `cred-${gamma}`
        expect(await page.getByText(gamma, { exact: true }).count()).toBe(0)

        await createName(gamma, credential)
        const instanceId = await registerModule(gamma, credential)
        const heartbeatAt = Date.now()
        await sendHeartbeat(gamma, credential, instanceId)

        // 手機卡＋桌面表可能各有一筆同名，用 count／first，避免 strict mode
        let appeared = false
        let appearedAt = 0
        const deadline = heartbeatAt + 15000
        while (Date.now() < deadline) {
          const n = await page.getByText(gamma, { exact: true }).count()
          if (n > 0) {
            appeared = true
            appearedAt = Date.now()
            break
          }
          await page.waitForTimeout(200)
        }
        const elapsedSec = appeared
          ? (appearedAt - heartbeatAt) / 1000
          : (Date.now() - heartbeatAt) / 1000
        console.log(
          `AC-TI4.5.4-1 Playwright: ${gamma} appeared=${appeared} elapsed=${elapsedSec.toFixed(2)}s url=${page.url()}`
        )

        expect(
          appeared,
          `Panel 應在 15 秒內顯示 ${gamma}（依賴 scheduleModuleListRefresh／SSE，非輪詢）`
        ).toBe(true)
        expect(elapsedSec).toBeLessThanOrEqual(15)
        // 過程未重新整理：仍在同一 handshake 頁
        expect(page.url()).toContain('/handshake')
      } finally {
        await page.close()
      }
    }, 90000)
  })
})
