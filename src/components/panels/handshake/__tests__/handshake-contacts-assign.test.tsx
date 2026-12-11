/**
 * TI-2.1.3 / S-05：Playwright 在真實瀏覽器操作真實 Panel＋真實交握。
 *
 * @vitest-environment node
 *
 * 相對路徑由瀏覽器解析到 Panel `/api/handshake` 代理，再轉到 HANDSHAKE_SERVER_URL。
 * 零 mock／stub／monkeypatch／假時鐘；不攔截、不改寫任何 HTTP 回應（無 page.route／fulfill）。
 *
 * Playwright UI 驗收依賴 PR #3（TI-4.5.4）：基準 Panel 的 listNames 只讀 `names`，
 * 交握實際回 `entries`；相容修正在 handshake-panel.tsx（屬 PR #3，本 PR 不改該檔）。
 * PR #3 尚未進 cursor/handshake-panel-7401 時，依賴它的案例以 it.skip 標
 * 「BLOCKED（依賴 PR #3）」——不算 passed。偵測方式：讀取本樹 handshake-panel.tsx
 * 是否已含 entries 相容（之後把已合併的 PR #3／更新後的 base 一般 merge 進來即可解禁）。
 *
 * HANDSHAKE_SERVER_URL=http://127.0.0.1:<hs>
 * 可選 MC_URL=http://127.0.0.1:<panel>（未設則 beforeAll 在解禁時啟動 next start）
 *
 * 未設 HANDSHAKE_SERVER_URL 時整份 suite skip。
 */

import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  afterEach,
} from 'vitest'
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { readFileSync, mkdirSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const HANDSHAKE_SERVER_URL = process.env.HANDSHAKE_SERVER_URL || ''
const hasHandshake = Boolean(HANDSHAKE_SERVER_URL)
const suite = hasHandshake ? describe : describe.skip

const AUTH_USER = process.env.MC_USERNAME || 'admin'
const AUTH_PASS = process.env.MC_PASSWORD || 'adminpassword123'
const VIEWER_USER = 'ti213-viewer'
const VIEWER_PASS = 'viewerpass12345'
const REPO_ROOT = resolve(__dirname, '../../../../../')
const PANEL_SOURCE = resolve(__dirname, '../../handshake-panel.tsx')
const STATE_DIR = '/tmp/mc-ti213-pw-state'
const ADMIN_STATE = resolve(STATE_DIR, 'admin.json')
const VIEWER_STATE = resolve(STATE_DIR, 'viewer.json')

/**
 * PR #3 把 listNames 回應同時接受 names／entries。本 PR 禁止改 handshake-panel.tsx，
 * 也不用 page.route 改寫回應；僅當本樹已含該相容時才跑 UI Playwright。
 */
function hasPr3NamesEntriesCompat(): boolean {
  try {
    const src = readFileSync(PANEL_SOURCE, 'utf8')
    return (
      /raw\.entries/.test(src) &&
      /Array\.isArray\(\s*raw\.entries\s*\)/.test(src)
    )
  } catch {
    return false
  }
}

const pr3Ready = hasPr3NamesEntriesCompat()

/** UI 案例：缺 PR #3 時 skip 並在標題標 BLOCKED（依賴 PR #3） */
function uiIt(
  name: string,
  fn: () => Promise<void>,
  timeout = 60000
): void {
  const title = pr3Ready
    ? name
    : `BLOCKED（依賴 PR #3）: ${name}`
  const run = pr3Ready ? it : it.skip
  run(title, fn, timeout)
}

let browser: Browser
let panelProc: ChildProcess | null = null
let mcUrl = process.env.MC_URL || ''
let panelStartedByUs = false

async function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const s = createServer()
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address()
      if (!addr || typeof addr === 'string') {
        reject(new Error('no port'))
        return
      }
      const port = addr.port
      s.close(() => resolvePort(port))
    })
    s.on('error', reject)
  })
}

async function waitHttpOk(url: string, timeoutMs = 90000): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) })
      if (res.status > 0) return
    } catch {
      // retry
    }
    await delay(400)
  }
  throw new Error(`timeout waiting for ${url}`)
}

async function checkHandshake(): Promise<boolean> {
  try {
    const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/health`, {
      signal: AbortSignal.timeout(3000),
    })
    return res.ok
  } catch {
    return false
  }
}

function unique(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

async function hs(
  method: string,
  path: string,
  body?: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${HANDSHAKE_SERVER_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}

async function createAndRegister(name: string): Promise<string> {
  const credential = `cred-${name}`
  await hs('POST', '/api/names', {
    name,
    credential,
    module_type: 'grok_bot',
    created_by: 'ti-2.1.3-pw',
  })
  const reg = await hs('POST', '/api/register', {
    name,
    credential,
    module_type: 'grok_bot',
    capabilities: ['chat'],
    channels: ['default'],
  })
  const instanceId = String(
    (reg.body as { instance_id?: string }).instance_id || `inst-${name}`
  )
  await hs('POST', '/api/heartbeat', {
    name,
    credential,
    instance_id: instanceId,
  })
  return instanceId
}

async function clearOwnerContacts(owner: string) {
  const list = await hs(
    'GET',
    `/api/modules/${encodeURIComponent(owner)}/contacts`
  )
  for (const c of (list.body.contacts as Array<{ name: string }>) || []) {
    await hs('DELETE', `/api/contacts/${encodeURIComponent(c.name)}`, {
      owner,
      reason: 'manual',
    })
  }
}

async function startPanel(hsUrl: string): Promise<string> {
  const port = await freePort()
  const dataDir = `/tmp/mc-ti213-pw-${port}`
  rmSync(dataDir, { recursive: true, force: true })
  mkdirSync(dataDir, { recursive: true })
  if (!existsSync(resolve(REPO_ROOT, '.next/BUILD_ID'))) {
    throw new Error('缺少 .next 建置；請先 pnpm build')
  }

  panelProc = spawn(
    'pnpm',
    ['exec', 'next', 'start', '--hostname', '127.0.0.1', '--port', String(port)],
    {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        HANDSHAKE_SERVER_URL: hsUrl,
        AUTH_USER,
        AUTH_PASS,
        MISSION_CONTROL_DATA_DIR: dataDir,
        NEXT_PUBLIC_GATEWAY_OPTIONAL: 'true',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  )
  panelStartedByUs = true
  const url = `http://127.0.0.1:${port}`
  await waitHttpOk(`${url}/login`)
  return url
}

async function loginWithRetry(
  context: BrowserContext,
  username: string,
  password: string,
  attempts = 8
) {
  let lastStatus = 0
  for (let i = 0; i < attempts; i++) {
    const res = await context.request.post(`${mcUrl}/api/auth/login`, {
      data: { username, password },
    })
    lastStatus = res.status()
    if (res.ok()) return
    if (res.status() === 429) {
      await delay(12_000)
      continue
    }
    throw new Error(`login ${username} status ${res.status()}`)
  }
  throw new Error(`login ${username} status ${lastStatus} after retries`)
}

async function seedAuthStates() {
  rmSync(STATE_DIR, { recursive: true, force: true })
  mkdirSync(STATE_DIR, { recursive: true })

  const adminCtx = await browser.newContext()
  await loginWithRetry(adminCtx, AUTH_USER, AUTH_PASS)
  const create = await adminCtx.request.post(`${mcUrl}/api/auth/users`, {
    data: {
      username: VIEWER_USER,
      password: VIEWER_PASS,
      display_name: 'TI213 Viewer',
      role: 'viewer',
    },
  })
  if (![201, 409].includes(create.status())) {
    throw new Error(`create viewer status ${create.status()}`)
  }
  await adminCtx.storageState({ path: ADMIN_STATE })
  await adminCtx.close()

  const viewerCtx = await browser.newContext()
  await loginWithRetry(viewerCtx, VIEWER_USER, VIEWER_PASS)
  await viewerCtx.storageState({ path: VIEWER_STATE })
  await viewerCtx.close()

  if (!existsSync(ADMIN_STATE)) writeFileSync(ADMIN_STATE, '{}')
  if (!existsSync(VIEWER_STATE)) writeFileSync(VIEWER_STATE, '{}')
}

async function newAuthedPage(role: 'admin' | 'viewer'): Promise<{
  context: BrowserContext
  page: Page
}> {
  const context = await browser.newContext({
    storageState: role === 'admin' ? ADMIN_STATE : VIEWER_STATE,
  })
  const page = await context.newPage()
  return { context, page }
}

async function dismissOverlays(page: Page) {
  for (const t of ['Skip setup', '跳過', 'Skip', '關閉']) {
    const btn = page.locator(`button:has-text("${t}")`).first()
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => undefined)
      await delay(250)
    }
  }
}

async function openAssignDialog(page: Page, owner?: string) {
  await page.goto(`${mcUrl}/handshake`, { waitUntil: 'domcontentloaded' })
  await delay(1500)
  await dismissOverlays(page)
  await page
    .locator('button, [role="tab"]')
    .filter({ hasText: '模組' })
    .first()
    .click()
  await delay(1200)
  await page.getByTestId('open-contacts-assign').click()
  await page.getByTestId('contacts-assign-dialog').waitFor({ timeout: 20000 })
  if (owner) {
    await page.locator('#contacts-assign-owner').selectOption(owner)
    await delay(700)
  }
}

async function waitStatusMatch(page: Page, re: RegExp, timeout = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    const texts = await page.getByRole('status').allTextContents()
    if (texts.some((t) => re.test(t))) return
    const alerts = await page.getByRole('alert').allTextContents()
    if (alerts.some((t) => re.test(t))) return
    await delay(250)
  }
  throw new Error(`status/alert not match ${re}`)
}

suite('TI-2.1.3 / S-05 Playwright（真實 Panel＋真實交握）', () => {
  const namesToCleanup: string[] = []

  beforeAll(async () => {
    if (!(await checkHandshake())) {
      throw new Error(`交握不可用: ${HANDSHAKE_SERVER_URL}`)
    }
    // UI 解禁前不必起 Panel／Chromium（AC-S05-7 只打交握＋讀原始碼）
    if (!pr3Ready) return

    if (process.env.MC_URL) {
      mcUrl = process.env.MC_URL.replace(/\/$/, '')
      await waitHttpOk(`${mcUrl}/login`, 20000)
    } else {
      mcUrl = await startPanel(HANDSHAKE_SERVER_URL)
    }
    browser = await chromium.launch({ headless: true })
    await seedAuthStates()
  }, 180000)

  afterAll(async () => {
    await browser?.close().catch(() => undefined)
    if (panelStartedByUs && panelProc) {
      panelProc.kill('SIGTERM')
      panelProc = null
    }
  })

  afterEach(async () => {
    for (const name of namesToCleanup.splice(0)) {
      try {
        await hs('DELETE', `/api/names/${encodeURIComponent(name)}`)
      } catch {
        // ignore
      }
    }
  })

  // —— 不依賴 Panel names/entries 相容的案例 ——
  it(
    'AC-S05-7：心跳後小名單不變；關係圖原始碼無寫入',
    async () => {
      const alpha = unique('alpha')
      const beta = unique('beta')
      namesToCleanup.push(alpha, beta)
      const idA = await createAndRegister(alpha)
      const idB = await createAndRegister(beta)
      await clearOwnerContacts(alpha)
      await hs('POST', '/api/contacts', {
        owner: alpha,
        contact_name: beta,
        reason: 'manual',
      })

      const before = await hs('GET', '/api/contacts')
      const beforeJson = JSON.stringify(
        (
          (before.body.contacts as Array<{ owner?: string; name: string }>) ||
          []
        )
          .map((c) => ({ owner: c.owner, name: c.name }))
          .sort((a, b) =>
            `${a.owner}:${a.name}`.localeCompare(`${b.owner}:${b.name}`)
          )
      )

      await hs('POST', '/api/heartbeat', {
        name: alpha,
        credential: `cred-${alpha}`,
        instance_id: idA,
      })
      await hs('POST', '/api/heartbeat', {
        name: beta,
        credential: `cred-${beta}`,
        instance_id: idB,
      })

      const graphSource = readFileSync(
        resolve(__dirname, '../graph-tab.tsx'),
        'utf8'
      )
      expect(graphSource).not.toMatch(/\baddContact\b/)
      expect(graphSource).not.toMatch(/\bremoveContact\b/)
      expect(graphSource).not.toMatch(/\/api\/contacts/)

      const after = await hs('GET', '/api/contacts')
      const afterJson = JSON.stringify(
        (
          (after.body.contacts as Array<{ owner?: string; name: string }>) || []
        )
          .map((c) => ({ owner: c.owner, name: c.name }))
          .sort((a, b) =>
            `${a.owner}:${a.name}`.localeCompare(`${b.owner}:${b.name}`)
          )
      )
      expect(afterJson).toBe(beforeJson)
    },
    30000
  )

  // —— 以下 UI 案例在 PR #3 進樹前為 BLOCKED skip ——
  uiIt('AC-S05-1：按 [加入→] 後畫面與交握都有 beta', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha)
    await createAndRegister(beta)
    await clearOwnerContacts(alpha)

    const { context, page } = await newAuthedPage('admin')
    await openAssignDialog(page, alpha)

    await page
      .getByTestId(`contacts-assign-source-${beta}`)
      .getByRole('button', { name: '加入→' })
      .click()
    await waitStatusMatch(page, new RegExp(`已把 ${beta} 加入`))
    await page
      .getByTestId('contacts-assign-dropzone')
      .getByText(beta, { exact: true })
      .waitFor({ state: 'visible' })

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    expect(
      ((list.body.contacts as Array<{ name: string }>) || []).some(
        (c) => c.name === beta
      )
    ).toBe(true)
    await context.close()
  })

  uiIt('AC-S05-2：鍵盤 Enter 真的觸發加入', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha)
    await createAndRegister(beta)
    await clearOwnerContacts(alpha)

    const { context, page } = await newAuthedPage('admin')
    await openAssignDialog(page, alpha)

    await page.getByTestId(`contacts-assign-source-${beta}`).focus()
    await page.getByTestId(`contacts-assign-source-${beta}`).press('Enter')
    await waitStatusMatch(page, new RegExp(`已把 ${beta} 加入`))

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    expect(
      ((list.body.contacts as Array<{ name: string }>) || []).some(
        (c) => c.name === beta
      )
    ).toBe(true)
    await context.close()
  })

  uiIt('AC-S05-3：重複加入提示已在小名單且不產生第二筆', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha)
    await createAndRegister(beta)
    await clearOwnerContacts(alpha)

    const { context, page } = await newAuthedPage('admin')
    await openAssignDialog(page, alpha)

    const add = page
      .getByTestId(`contacts-assign-source-${beta}`)
      .getByRole('button', { name: '加入→' })
    await add.click()
    await waitStatusMatch(page, new RegExp(`已把 ${beta}`))
    await add.click()
    await waitStatusMatch(page, new RegExp(`${beta} 已在`))

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    expect(
      ((list.body.contacts as Array<{ name: string }>) || []).filter(
        (c) => c.name === beta
      )
    ).toHaveLength(1)
    await context.close()
  })

  uiIt('AC-S05-4：確認移除後畫面與交握都沒有 beta', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha)
    await createAndRegister(beta)
    await clearOwnerContacts(alpha)
    await hs('POST', '/api/contacts', {
      owner: alpha,
      contact_name: beta,
      reason: 'manual',
    })

    const { context, page } = await newAuthedPage('admin')
    await openAssignDialog(page, alpha)

    await page
      .getByTestId('contacts-assign-dropzone')
      .getByText(beta, { exact: true })
      .waitFor({ state: 'visible', timeout: 15000 })
    await page
      .getByTestId('contacts-assign-dropzone')
      .getByRole('button', { name: '移除' })
      .click()
    await page.getByRole('button', { name: '確定移除' }).click()
    await waitStatusMatch(
      page,
      new RegExp(`已從 ${alpha} 的小清單移除 ${beta}`)
    )

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    expect(
      ((list.body.contacts as Array<{ name: string }>) || []).some(
        (c) => c.name === beta
      )
    ).toBe(false)
    await context.close()
  })

  uiIt('AC-S05-5：重新指定後有 delta 沒有 beta', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    const delta = unique('delta')
    namesToCleanup.push(alpha, beta, delta)
    await createAndRegister(alpha)
    await createAndRegister(beta)
    await createAndRegister(delta)
    await clearOwnerContacts(alpha)
    await hs('POST', '/api/contacts', {
      owner: alpha,
      contact_name: beta,
      reason: 'manual',
    })

    const { context, page } = await newAuthedPage('admin')
    await openAssignDialog(page, alpha)

    await page
      .getByTestId('contacts-assign-dropzone')
      .getByRole('button', { name: '重新指定' })
      .click()
    await page.locator('#reassign-pick').selectOption(delta)
    await page.getByRole('button', { name: '確定' }).click()
    await waitStatusMatch(page, new RegExp(`已把 ${beta} 改指定為 ${delta}`))

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    const names = ((list.body.contacts as Array<{ name: string }>) || []).map(
      (c) => c.name
    )
    expect(names).toContain(delta)
    expect(names).not.toContain(beta)
    await context.close()
  })

  uiIt(
    'AC-S05-6：[重試加入] 在真實失敗後可成功',
    async () => {
      const alpha = unique('alpha')
      const beta = unique('beta')
      const delta = unique('delta')
      namesToCleanup.push(alpha, beta, delta)
      await createAndRegister(alpha)
      await createAndRegister(beta)
      await createAndRegister(delta)
      await clearOwnerContacts(alpha)
      await hs('POST', '/api/contacts', {
        owner: alpha,
        contact_name: beta,
        reason: 'manual',
      })

      const { context, page } = await newAuthedPage('admin')
      await openAssignDialog(page, alpha)

      await page
        .getByTestId('contacts-assign-dropzone')
        .getByRole('button', { name: '重新指定' })
        .click()
      await page.locator('#reassign-pick').selectOption(delta)
      await hs('DELETE', `/api/names/${encodeURIComponent(delta)}`)
      const idx = namesToCleanup.indexOf(delta)
      if (idx >= 0) namesToCleanup.splice(idx, 1)

      await page.getByRole('button', { name: '確定' }).click()
      await page.getByText(/舊名稱已移除，新名稱還沒加入/).waitFor({
        state: 'visible',
        timeout: 15000,
      })
      await page.getByRole('button', { name: '重試加入' }).waitFor({
        state: 'visible',
      })

      await createAndRegister(delta)
      namesToCleanup.push(delta)
      await page.getByRole('button', { name: '重試加入' }).click()
      await waitStatusMatch(page, new RegExp(`已把 ${beta} 改指定為 ${delta}`))
      await context.close()
    },
    90000
  )

  uiIt('AC-S05-8：viewer 加入按鈕停用且不寫入', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha)
    await createAndRegister(beta)
    await clearOwnerContacts(alpha)

    const { context, page } = await newAuthedPage('viewer')
    await openAssignDialog(page, alpha)

    const addBtn = page
      .getByTestId(`contacts-assign-source-${beta}`)
      .getByRole('button', { name: '加入→' })
    expect(await addBtn.isDisabled()).toBe(true)
    await addBtn.click({ force: true }).catch(() => undefined)
    await delay(600)

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    expect(
      ((list.body.contacts as Array<{ name: string }>) || []).some(
        (c) => c.name === beta
      )
    ).toBe(false)
    await context.close()
  })

  uiIt('Panel 擋自己加自己', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha)
    await createAndRegister(beta)
    await clearOwnerContacts(alpha)

    const { context, page } = await newAuthedPage('admin')
    await openAssignDialog(page, alpha)

    await page
      .getByTestId(`contacts-assign-source-${alpha}`)
      .getByRole('button', { name: '加入→' })
      .click()
    await page.getByText(/不能把自己加進自己的小名單/).first().waitFor({
      state: 'visible',
    })

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    expect(
      ((list.body.contacts as Array<{ name: string }>) || []).some(
        (c) => c.name === alpha
      )
    ).toBe(false)
    await context.close()
  })

  uiIt('開窗後擁有者可選；關閉再開仍有擁有者（含 modules 補設）', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha)
    await createAndRegister(beta)

    const { context, page } = await newAuthedPage('admin')
    await openAssignDialog(page, alpha)

    expect(await page.locator('#contacts-assign-owner').inputValue()).not.toBe(
      ''
    )
    await page.locator('#contacts-assign-owner').selectOption(beta)
    expect(await page.locator('#contacts-assign-owner').inputValue()).toBe(beta)

    await page.getByRole('button', { name: '關閉' }).click()
    await page.getByTestId('open-contacts-assign').click()
    await page.getByTestId('contacts-assign-dialog').waitFor()
    expect(await page.locator('#contacts-assign-owner').inputValue()).not.toBe(
      ''
    )
    await context.close()
  })

  uiIt('背景 stopPropagation：關指派視窗不關模組詳細', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha)
    await createAndRegister(beta)

    const { context, page } = await newAuthedPage('admin')
    await page.goto(`${mcUrl}/handshake`, { waitUntil: 'domcontentloaded' })
    await delay(1500)
    await dismissOverlays(page)
    await page
      .locator('button, [role="tab"]')
      .filter({ hasText: '模組' })
      .first()
      .click()
    await delay(1000)

    await page.getByRole('button', { name: '詳細' }).first().click()
    await page.getByText('小清單', { exact: true }).click()
    await page.getByRole('button', { name: '開啟指派視窗' }).click()
    await page.getByTestId('contacts-assign-dialog').waitFor()

    await page
      .getByTestId('contacts-assign-dialog')
      .click({ position: { x: 5, y: 5 } })
    await page.getByTestId('contacts-assign-dialog').waitFor({
      state: 'detached',
      timeout: 5000,
    })
    await page.getByRole('button', { name: '開啟指派視窗' }).waitFor({
      state: 'visible',
    })
    await context.close()
  })

  uiIt(
    'CONTACT_NOT_FOUND 後左欄不再列出已刪名',
    async () => {
      const alpha = unique('alpha')
      const beta = unique('beta')
      const delta = unique('delta')
      namesToCleanup.push(alpha, beta, delta)
      await createAndRegister(alpha)
      await createAndRegister(beta)
      await createAndRegister(delta)
      await clearOwnerContacts(alpha)

      const { context, page } = await newAuthedPage('admin')
      await openAssignDialog(page, alpha)

      await page.getByTestId(`contacts-assign-source-${delta}`).waitFor()
      await page
        .getByTestId(`contacts-assign-source-${beta}`)
        .getByRole('button', { name: '加入→' })
        .click()
      await waitStatusMatch(page, new RegExp(`已把 ${beta}`))

      await page
        .getByTestId('contacts-assign-dropzone')
        .getByRole('button', { name: '重新指定' })
        .click()
      await page.locator('#reassign-pick').selectOption(delta)
      await hs('DELETE', `/api/names/${encodeURIComponent(delta)}`)
      const idx = namesToCleanup.indexOf(delta)
      if (idx >= 0) namesToCleanup.splice(idx, 1)

      await page.getByRole('button', { name: '確定' }).click()
      await page.getByText(/舊名稱已移除，新名稱還沒加入/).waitFor({
        state: 'visible',
        timeout: 15000,
      })

      const start = Date.now()
      while (Date.now() - start < 15000) {
        if (
          (await page.getByTestId(`contacts-assign-source-${delta}`).count()) ===
          0
        ) {
          break
        }
        await delay(300)
      }
      expect(
        await page.getByTestId(`contacts-assign-source-${delta}`).count()
      ).toBe(0)
      await context.close()
    },
    90000
  )

  uiIt('子彈窗背景點擊只關確認／重新指定，不關指派視窗', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha)
    await createAndRegister(beta)
    await clearOwnerContacts(alpha)
    await hs('POST', '/api/contacts', {
      owner: alpha,
      contact_name: beta,
      reason: 'manual',
    })

    const { context, page } = await newAuthedPage('admin')
    await openAssignDialog(page, alpha)
    await page
      .getByTestId('contacts-assign-dropzone')
      .getByText(beta, { exact: true })
      .waitFor({ state: 'visible', timeout: 15000 })

    await page
      .getByTestId('contacts-assign-dropzone')
      .getByRole('button', { name: '移除' })
      .click()
    await page.getByRole('button', { name: '確定移除' }).waitFor()
    // 點確認層背景（左上角）
    await page.locator('[role="alertdialog"]').locator('..').click({
      position: { x: 4, y: 4 },
      force: true,
    })
    await page.getByRole('button', { name: '確定移除' }).waitFor({
      state: 'detached',
      timeout: 5000,
    })
    await page.getByTestId('contacts-assign-dialog').waitFor({ state: 'visible' })

    await page
      .getByTestId('contacts-assign-dropzone')
      .getByRole('button', { name: '重新指定' })
      .click()
    await page.locator('#reassign-pick').waitFor()
    await page
      .locator('#reassign-pick')
      .locator('xpath=ancestor::div[contains(@class,"fixed")][1]')
      .click({ position: { x: 4, y: 4 }, force: true })
    await page.locator('#reassign-pick').waitFor({ state: 'detached', timeout: 5000 })
    await page.getByTestId('contacts-assign-dialog').waitFor({ state: 'visible' })
    await context.close()
  })

  uiIt(
    'AC-S05-7 補強：關係圖拖動節點後小名單不變（真實 Panel）',
    async () => {
      const alpha = unique('alpha')
      const beta = unique('beta')
      namesToCleanup.push(alpha, beta)
      await createAndRegister(alpha)
      await createAndRegister(beta)
      await clearOwnerContacts(alpha)
      await hs('POST', '/api/contacts', {
        owner: alpha,
        contact_name: beta,
        reason: 'manual',
      })

      const before = await hs(
        'GET',
        `/api/modules/${encodeURIComponent(alpha)}/contacts`
      )
      const beforeNames = (
        (before.body.contacts as Array<{ name: string }>) || []
      )
        .map((c) => c.name)
        .sort()

      const { context, page } = await newAuthedPage('admin')
      await page.goto(`${mcUrl}/handshake`, { waitUntil: 'domcontentloaded' })
      await delay(1500)
      await dismissOverlays(page)
      await page
        .locator('button, [role="tab"]')
        .filter({ hasText: '關係圖' })
        .first()
        .click()
      await delay(1500)

      const canvas = page.locator('canvas').first()
      await canvas.waitFor({ state: 'visible', timeout: 20000 })
      const box = await canvas.boundingBox()
      if (!box) throw new Error('graph canvas missing box')
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 40, y + 30, { steps: 8 })
      await page.mouse.up()
      await delay(800)

      const after = await hs(
        'GET',
        `/api/modules/${encodeURIComponent(alpha)}/contacts`
      )
      const afterNames = (
        (after.body.contacts as Array<{ name: string }>) || []
      )
        .map((c) => c.name)
        .sort()
      expect(afterNames).toEqual(beforeNames)
      await context.close()
    },
    90000
  )
})
