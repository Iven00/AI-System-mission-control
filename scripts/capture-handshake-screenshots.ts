/**
 * 交握模組截圖擷取腳本
 * 
 * 擷取 8 個頁面在 375px（行動裝置）和 1280px（桌面）兩種視窗大小的截圖。
 * 
 * 執行方式：
 * npx tsx scripts/capture-handshake-screenshots.ts
 */

import { chromium, type Browser, type Page } from 'playwright'
import * as fs from 'fs'
import * as path from 'path'

const MC_URL = process.env.MC_URL || 'http://localhost:3000'
const MC_USERNAME = process.env.MC_USERNAME || 'admin'
const MC_PASSWORD = process.env.MC_PASSWORD || 'adminpassword123'
const ARTIFACTS_DIR = '/opt/cursor/artifacts'

// 視窗大小
const VIEWPORTS = {
  mobile: { width: 375, height: 812 },
  desktop: { width: 1280, height: 800 },
}

// 要截圖的頁面
const PAGES_TO_CAPTURE = [
  { name: 'login', path: '/login', requiresAuth: false },
  { name: 'setup', path: '/setup', requiresAuth: false, skipIfNoSetup: true },
  { name: 'overview', path: '/', tab: 'overview', requiresAuth: true },
  { name: 'modules', path: '/', tab: 'modules', requiresAuth: true },
  { name: 'names', path: '/', tab: 'names', requiresAuth: true },
  { name: 'graph', path: '/', tab: 'graph', requiresAuth: true },
  { name: 'params', path: '/', tab: 'params', requiresAuth: true },
  { name: 'logs', path: '/', tab: 'logs', requiresAuth: true },
]

async function ensureDirectoryExists(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
}

async function waitForPageReady(page: Page) {
  // 等待頁面載入完成
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {})
  // 額外等待動畫完成
  await page.waitForTimeout(500)
}

async function dismissOnboarding(page: Page) {
  // 檢查是否有 onboarding wizard
  const wizard = await page.locator('[data-testid="onboarding-wizard"], .onboarding-wizard').first()
  if (await wizard.isVisible({ timeout: 1000 }).catch(() => false)) {
    // 嘗試關閉或跳過
    const skipButton = await page.locator('button:has-text("跳過"), button:has-text("Skip"), button:has-text("關閉")').first()
    if (await skipButton.isVisible({ timeout: 500 }).catch(() => false)) {
      await skipButton.click()
      await page.waitForTimeout(500)
    }
  }
}

async function waitForHandshakeData(page: Page) {
  // 等待交握模組資料載入
  // 1. 等待載入指示器消失
  const loader = page.locator('[data-testid="loader"], .animate-spin').first()
  if (await loader.isVisible({ timeout: 1000 }).catch(() => false)) {
    await loader.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})
  }
  
  // 2. 等待狀態指示器出現
  await page.waitForSelector('[role="status"]', { timeout: 5000 }).catch(() => {})
  
  // 3. 等待資料渲染
  await page.waitForTimeout(1000)
}

async function login(page: Page) {
  await page.goto(`${MC_URL}/login`)
  await waitForPageReady(page)
  
  // 檢查是否需要設定
  const setupButton = await page.locator('button:has-text("建立管理員帳號")').first()
  if (await setupButton.isVisible({ timeout: 1000 }).catch(() => false)) {
    console.log('偵測到需要初始設定，跳過登入')
    return false
  }
  
  // 輸入帳號密碼
  await page.fill('#username', MC_USERNAME)
  await page.fill('#password', MC_PASSWORD)
  
  // 點擊登入按鈕並等待導航
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle', timeout: 15000 }),
    page.click('button[type="submit"]'),
  ]).catch(async () => {
    // 如果 navigation 超時，檢查是否已經在首頁
    const currentUrl = page.url()
    if (currentUrl.includes('/login')) {
      console.log('登入可能失敗，當前 URL:', currentUrl)
      return false
    }
  })
  
  // 額外等待確保 session 設置完成
  await page.waitForTimeout(2000)
  
  // 檢查是否還在登入頁
  const currentUrl = page.url()
  if (currentUrl.includes('/login')) {
    // 嘗試檢查錯誤訊息
    const errorMsg = await page.locator('[role="alert"]').textContent().catch(() => null)
    console.log('登入失敗:', errorMsg || '未知錯誤')
    return false
  }
  
  // 關閉 onboarding wizard
  await dismissOnboarding(page)
  
  return true
}

async function captureScreenshot(
  page: Page,
  pageName: string,
  viewport: 'mobile' | 'desktop'
) {
  const filename = `handshake-${pageName}-${viewport}.png`
  const filepath = path.join(ARTIFACTS_DIR, filename)
  
  await page.setViewportSize(VIEWPORTS[viewport])
  await page.waitForTimeout(300) // 等待 viewport 調整完成
  
  await page.screenshot({
    path: filepath,
    fullPage: false, // 只截取可見區域
  })
  
  console.log(`✓ 已儲存: ${filepath}`)
  return filepath
}

async function capturePageScreenshots(
  page: Page,
  pageConfig: typeof PAGES_TO_CAPTURE[0],
  isLoggedIn: boolean
): Promise<string[]> {
  const screenshots: string[] = []
  
  if (pageConfig.requiresAuth && !isLoggedIn) {
    console.log(`⏭ 跳過 ${pageConfig.name}（需要登入）`)
    return screenshots
  }
  
  if (pageConfig.skipIfNoSetup) {
    // 檢查 setup 頁面是否可用
    await page.goto(`${MC_URL}/api/setup`)
    const response = await page.evaluate(() => {
      return fetch('/api/setup').then(r => r.json()).catch(() => null)
    })
    if (!response?.needsSetup) {
      console.log(`⏭ 跳過 ${pageConfig.name}（已完成設定）`)
      return screenshots
    }
  }
  
  await page.goto(`${MC_URL}${pageConfig.path}`)
  await waitForPageReady(page)
  
  // 如果需要切換 tab
  if (pageConfig.tab && pageConfig.requiresAuth) {
    await waitForHandshakeData(page)
    
    // 點擊對應的分頁
    const tabButton = page.locator(`[role="tab"]:has-text("${getTabLabel(pageConfig.tab)}")`)
    if (await tabButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await tabButton.click()
      await page.waitForTimeout(500)
    }
  }
  
  // 等待內容載入
  await waitForHandshakeData(page)
  
  // 擷取兩種視窗大小的截圖
  for (const viewport of ['mobile', 'desktop'] as const) {
    const filepath = await captureScreenshot(page, pageConfig.name, viewport)
    screenshots.push(filepath)
  }
  
  return screenshots
}

function getTabLabel(tab: string): string {
  const labels: Record<string, string> = {
    overview: '概覽',
    modules: '模組總表',
    names: '名稱管理',
    graph: '關係圖',
    params: '參數設定',
    logs: '事件紀錄',
  }
  return labels[tab] || tab
}

async function main() {
  console.log('═══════════════════════════════════════════════')
  console.log('交握模組截圖擷取腳本')
  console.log('═══════════════════════════════════════════════')
  console.log(`目標: ${MC_URL}`)
  console.log(`輸出目錄: ${ARTIFACTS_DIR}`)
  console.log('')
  
  // 確保輸出目錄存在
  await ensureDirectoryExists(ARTIFACTS_DIR)
  
  let browser: Browser | null = null
  
  try {
    // 啟動瀏覽器
    browser = await chromium.launch({
      headless: true,
    })
    
    const context = await browser.newContext({
      locale: 'zh-TW',
      colorScheme: 'dark',
    })
    
    const page = await context.newPage()
    
    // 登入
    console.log('正在登入...')
    const isLoggedIn = await login(page).catch((err) => {
      console.warn('登入失敗:', err.message)
      return false
    })
    
    if (isLoggedIn) {
      console.log('✓ 登入成功')
    } else {
      console.log('⚠ 未登入，將只擷取公開頁面')
    }
    
    console.log('')
    console.log('開始擷取截圖...')
    console.log('')
    
    const allScreenshots: string[] = []
    
    for (const pageConfig of PAGES_TO_CAPTURE) {
      console.log(`📸 ${pageConfig.name}`)
      const screenshots = await capturePageScreenshots(page, pageConfig, isLoggedIn)
      allScreenshots.push(...screenshots)
    }
    
    console.log('')
    console.log('═══════════════════════════════════════════════')
    console.log(`完成！共擷取 ${allScreenshots.length} 張截圖`)
    console.log('═══════════════════════════════════════════════')
    console.log('')
    console.log('截圖清單:')
    for (const screenshot of allScreenshots) {
      console.log(`  - ${screenshot}`)
    }
    
    await context.close()
  } catch (error) {
    console.error('執行失敗:', error)
    process.exit(1)
  } finally {
    if (browser) {
      await browser.close()
    }
  }
}

main()
