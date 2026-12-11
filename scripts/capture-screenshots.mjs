/**
 * 擷取交握模組面板截圖
 */

import { chromium } from '@playwright/test'
import { mkdir } from 'fs/promises'
import { join } from 'path'

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000'
const USERNAME = process.env.USERNAME || 'admin'
const PASSWORD = process.env.PASSWORD || 'testpassword123'
const OUTPUT_DIR = process.env.OUTPUT_DIR || '/workspace/panel-artifacts/after'

const TABS = ['overview', 'modules', 'names', 'graph', 'params', 'logs']
const VIEWPORTS = [
  { name: '375', width: 375, height: 812 },
  { name: '1280', width: 1280, height: 800 },
]

async function captureScreenshots() {
  await mkdir(OUTPUT_DIR, { recursive: true })
  
  const browser = await chromium.launch({ headless: true })
  
  // 先登入
  console.log('Logging in...')
  const loginContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  })
  const loginPage = await loginContext.newPage()
  
  await loginPage.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' })
  
  // 填寫登入表單
  try {
    await loginPage.fill('input[name="username"], input[placeholder*="username" i]', USERNAME)
    await loginPage.fill('input[name="password"], input[type="password"]', PASSWORD)
    await loginPage.click('button[type="submit"], button:has-text("Sign in")')
    await loginPage.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 10000 })
    console.log('Login successful! URL:', loginPage.url())
  } catch (e) {
    console.log('Login failed or already logged in:', e.message)
  }
  
  // 保存 cookies
  const cookies = await loginContext.cookies()
  await loginContext.close()
  
  // 在每個 viewport 下擷取截圖
  for (const viewport of VIEWPORTS) {
    console.log(`\n=== Viewport: ${viewport.name}px ===`)
    
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
    })
    
    // 設定 cookies
    await context.addCookies(cookies)
    
    const page = await context.newPage()
    
    // 載入面板首頁
    console.log('Loading panel...')
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(2000)
    
    console.log('Current URL:', page.url())
    
    // 擷取首頁截圖
    const homeFilename = `home-${viewport.name}.png`
    await page.screenshot({
      path: join(OUTPUT_DIR, homeFilename),
      fullPage: false,
    })
    console.log(`  Saved: ${homeFilename}`)
    
    // 檢查是否有交握模組面板
    const hasHandshakePanel = await page.locator('text=交握模組').isVisible({ timeout: 3000 }).catch(() => false)
    
    if (hasHandshakePanel) {
      console.log('Found 交握模組 panel!')
      
      // 嘗試擷取每個 tab 的截圖
      for (const tab of TABS) {
        console.log(`Capturing ${tab}...`)
        
        const tabLabel = getTabLabel(tab)
        try {
          const tabButton = page.locator(`button:has-text("${tabLabel}")`).first()
          await tabButton.waitFor({ state: 'visible', timeout: 2000 })
          await tabButton.click()
          await page.waitForTimeout(500)
          
          const filename = `handshake-${tab}-${viewport.name}.png`
          await page.screenshot({
            path: join(OUTPUT_DIR, filename),
            fullPage: false,
          })
          console.log(`  Saved: ${filename}`)
        } catch (e) {
          console.log(`  Error: ${e.message}`)
        }
      }
    } else {
      console.log('Handshake panel not visible on this page')
      
      // 嘗試找到側邊欄中的交握模組連結
      try {
        const sidebarLink = page.locator('a:has-text("交握"), button:has-text("交握")').first()
        if (await sidebarLink.isVisible({ timeout: 2000 })) {
          await sidebarLink.click()
          await page.waitForTimeout(1000)
          console.log('Navigated to handshake panel')
          
          // 再次擷取
          for (const tab of TABS) {
            console.log(`Capturing ${tab}...`)
            const tabLabel = getTabLabel(tab)
            try {
              const tabButton = page.locator(`button:has-text("${tabLabel}")`).first()
              await tabButton.waitFor({ state: 'visible', timeout: 2000 })
              await tabButton.click()
              await page.waitForTimeout(500)
              
              const filename = `handshake-${tab}-${viewport.name}.png`
              await page.screenshot({
                path: join(OUTPUT_DIR, filename),
                fullPage: false,
              })
              console.log(`  Saved: ${filename}`)
            } catch (e) {
              console.log(`  Error: ${e.message}`)
            }
          }
        }
      } catch {
        console.log('Could not find handshake link')
      }
    }
    
    await context.close()
  }
  
  await browser.close()
  console.log('\nDone!')
}

function getTabLabel(tab) {
  const labels = {
    overview: '概覽',
    modules: '模組總表',
    names: '名稱管理',
    graph: '關係圖',
    params: '參數設定',
    logs: '事件紀錄',
  }
  return labels[tab] || tab
}

captureScreenshots().catch(console.error)
