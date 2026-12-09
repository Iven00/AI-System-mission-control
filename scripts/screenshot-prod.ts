/**
 * 正式版截圖腳本
 * 使用 pnpm build && pnpm start 啟動的正式版伺服器
 * 無 Next.js dev overlay
 */
import { chromium, type Page, type BrowserContext } from 'playwright'
import { mkdir, writeFile } from 'fs/promises'
import { join } from 'path'
import { createHash } from 'crypto'
import { readFileSync } from 'fs'

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const OUTPUT_DIR = process.env.OUTPUT_DIR || '/opt/cursor/artifacts/after'

const VIEWPORTS = {
  mobile: { width: 375, height: 812 },
  desktop: { width: 1280, height: 800 },
}

const HANDSHAKE_TABS = ['overview', 'modules', 'names', 'graph', 'params', 'logs']

async function md5File(filepath: string): Promise<string> {
  const content = readFileSync(filepath)
  return createHash('md5').update(content).digest('hex')
}

async function captureScreenshots() {
  await mkdir(OUTPUT_DIR, { recursive: true })

  const browser = await chromium.launch({ headless: true })
  const results: { file: string; md5: string }[] = []

  for (const [sizeName, viewport] of Object.entries(VIEWPORTS)) {
    const context = await browser.newContext({ viewport })
    const page = await context.newPage()

    // 1. 登入頁
    {
      const filename = `login-${sizeName}-${viewport.width}.png`
      const filepath = join(OUTPUT_DIR, filename)
      console.log(`Capturing ${filename}...`)
      await page.goto(`${BASE_URL}/login`, { waitUntil: 'load', timeout: 30000 })
      await page.waitForTimeout(1000)
      await page.screenshot({ path: filepath, fullPage: false })
      results.push({ file: filename, md5: await md5File(filepath) })
      console.log(`  Saved: ${filepath}`)
    }

    // 2. 設定頁 - 使用 test-setup 測試路由避免重定向
    {
      const filename = `setup-${sizeName}-${viewport.width}.png`
      const filepath = join(OUTPUT_DIR, filename)
      console.log(`Capturing ${filename}...`)
      
      await page.goto(`${BASE_URL}/test-setup`, { waitUntil: 'load', timeout: 30000 })
      await page.waitForTimeout(1000)
      
      await page.screenshot({ path: filepath, fullPage: false })
      results.push({ file: filename, md5: await md5File(filepath) })
      console.log(`  Saved: ${filepath}`)
    }

    // 3. 交握分頁 - 使用測試頁面
    for (const tab of HANDSHAKE_TABS) {
      const filename = `${tab}-${sizeName}-${viewport.width}.png`
      const filepath = join(OUTPUT_DIR, filename)
      console.log(`Capturing ${filename}...`)
      
      await page.goto(`${BASE_URL}/test-handshake?tab=${tab}`, { waitUntil: 'load', timeout: 30000 })
      await page.waitForTimeout(1500)
      await page.screenshot({ path: filepath, fullPage: false })
      results.push({ file: filename, md5: await md5File(filepath) })
      console.log(`  Saved: ${filepath}`)
    }

    await context.close()
  }

  await browser.close()

  // 輸出 MD5 摘要
  console.log('\n=== MD5 Checksums ===')
  for (const r of results) {
    console.log(`${r.md5}  ${r.file}`)
  }

  // 保存 MD5 清單
  const md5List = results.map(r => `${r.md5}  ${r.file}`).join('\n')
  await writeFile(join(OUTPUT_DIR, 'checksums.md5'), md5List)
  
  console.log('\nDone!')
  return results
}

captureScreenshots().catch(console.error)
