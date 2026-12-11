/**
 * TI-4.5.4 可重跑驗收：真實 Panel＋真實交握，關閉 10 秒輪詢，
 * gamma 註冊前後截圖（同一序列、不重新整理）。
 *
 * 執行（在 Panel repo 根目錄）：
 *
 *   # 1) 全新啟動交握（資料夾名必須是 handshake）
 *   PYTHONPATH=<父目錄> HANDSHAKE_API_PORT=18765 PYTHONDONTWRITEBYTECODE=1 \
 *     python3 -c 'from handshake.api.server import run_server; run_server()'
 *
 *   # 2) 啟動 Panel
 *   MISSION_CONTROL_DATA_DIR=/tmp/mc-ti454 \
 *   HANDSHAKE_SERVER_URL=http://127.0.0.1:18765 \
 *   AUTH_USER=admin AUTH_PASS='temp-pass-ti454' AUTH_SECRET='temp-secret-ti454' \
 *   NEXT_PUBLIC_GATEWAY_OPTIONAL=true PORT=3045 pnpm dev
 *
 *   # 3) 本腳本
 *   MC_URL=http://127.0.0.1:3045 \
 *   HANDSHAKE_SERVER_URL=http://127.0.0.1:18765 \
 *   MC_USERNAME=admin MC_PASSWORD='temp-pass-ti454' \
 *   node panel-artifacts/TI-4.5.4/reproduce-ac.mjs
 *
 * 環境變數見同目錄 README.md。
 */

import { chromium } from 'playwright'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const MC_URL = process.env.MC_URL || 'http://127.0.0.1:3045'
const HS_URL = process.env.HANDSHAKE_SERVER_URL || 'http://127.0.0.1:18765'
const USER = process.env.MC_USERNAME || 'admin'
const PASS = process.env.MC_PASSWORD || 'temp-pass-ti454'
const OUT = process.env.OUT_DIR || __dirname
const TIMINGS = Number(process.env.TIMING_RUNS || '3')

fs.mkdirSync(OUT, { recursive: true })

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

async function dismissOverlays(page) {
  for (let i = 0; i < 8; i++) {
    const skip = page.getByRole('button', { name: /Skip setup|跳過|Skip/i })
    if (await skip.isVisible({ timeout: 600 }).catch(() => false)) {
      await skip.click({ force: true })
      await page.waitForTimeout(400)
      continue
    }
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
  await page.evaluate(() => {
    document.querySelectorAll('nextjs-portal').forEach((el) => el.remove())
    document
      .querySelectorAll('[data-nextjs-dev-overlay], [data-nextjs-toast]')
      .forEach((el) => el.remove())
  })
  await page.keyboard.press('Escape').catch(() => {})
}

async function oneRun(browser, runIndex) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const gamma = `gamma-${Date.now()}-${runIndex}`
  const cred = `cred-${gamma}`

  await page.goto(`${MC_URL}/login`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.fill('#username', USER)
  await page.fill('#password', PASS)
  await Promise.all([
    page.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 30000 }).catch(() => {}),
    page.click('button[type="submit"]'),
  ])
  await page.waitForTimeout(800)
  await dismissOverlays(page)

  await page.goto(`${MC_URL}/handshake`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(1200)
  await dismissOverlays(page)
  await page.waitForSelector('text=交握模組', { timeout: 30000 })
  await dismissOverlays(page)
  await page.getByRole('tab', { name: '模組總表' }).click({ force: true })
  await page.waitForTimeout(800)

  const autoBtn = page.locator('button[aria-pressed="true"]').filter({ hasText: '自動更新' })
  if (await autoBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await autoBtn.click({ force: true })
    await page.waitForTimeout(300)
  }

  const beforePath = path.join(OUT, `01-before-${gamma}-${stamp()}.png`)
  await page.screenshot({ path: beforePath, fullPage: false })

  const createRes = await fetch(`${HS_URL}/api/names`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: gamma,
      credential: cred,
      module_type: 'grok_bot',
      created_by: 'ti454-reproduce',
    }),
  })
  if (!createRes.ok) throw new Error(`create name: ${await createRes.text()}`)

  const reg = await (
    await fetch(`${HS_URL}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: gamma, credential: cred, module_type: 'grok_bot' }),
    })
  ).json()
  if (!reg.ok) throw new Error(`register: ${JSON.stringify(reg)}`)

  const hbAt = Date.now()
  const hb = await (
    await fetch(`${HS_URL}/api/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: gamma,
        credential: cred,
        instance_id: reg.instance_id,
      }),
    })
  ).json()
  if (!hb.ok) throw new Error(`heartbeat: ${JSON.stringify(hb)}`)

  let appeared = false
  let appearedAt = 0
  const deadline = hbAt + 15000
  while (Date.now() < deadline) {
    const n = await page.getByText(gamma, { exact: true }).count()
    if (n > 0) {
      appeared = true
      appearedAt = Date.now()
      break
    }
    await page.waitForTimeout(200)
  }
  const elapsed = appeared ? (appearedAt - hbAt) / 1000 : (Date.now() - hbAt) / 1000

  const afterPath = path.join(OUT, `02-after-${gamma}-${stamp()}.png`)
  await page.screenshot({ path: afterPath, fullPage: false })

  const result = {
    gamma,
    appeared,
    elapsed_sec: Number(elapsed.toFixed(2)),
    before: path.basename(beforePath),
    after: path.basename(afterPath),
    page_url: page.url(),
    auto_refresh_disabled: true,
  }
  console.log('RUN', JSON.stringify(result))
  await page.close()
  return result
}

async function main() {
  const health = await fetch(`${HS_URL}/api/health`).then((r) => r.ok).catch(() => false)
  if (!health) {
    console.error(`BLOCKED: 交握不可用 ${HS_URL}`)
    process.exit(3)
  }
  const panel = await fetch(`${MC_URL}/login`).then((r) => r.ok).catch(() => false)
  if (!panel) {
    console.error(`BLOCKED: Panel 不可用 ${MC_URL}`)
    process.exit(3)
  }

  const browser = await chromium.launch({ headless: true })
  const runs = []
  try {
    for (let i = 0; i < TIMINGS; i++) {
      runs.push(await oneRun(browser, i + 1))
    }
  } finally {
    await browser.close()
  }

  const summary = {
    ac: 'AC-TI4.5.4-1',
    timings_sec: runs.map((r) => r.elapsed_sec),
    all_appeared: runs.every((r) => r.appeared),
    runs,
  }
  fs.writeFileSync(path.join(OUT, 'ac-result.json'), JSON.stringify(summary, null, 2))
  console.log('SUMMARY', JSON.stringify(summary, null, 2))

  if (!summary.all_appeared || runs.some((r) => r.elapsed_sec > 15)) {
    process.exit(2)
  }
}

main().catch((err) => {
  console.error('CAPTURE_FAILED', err)
  process.exit(1)
})
