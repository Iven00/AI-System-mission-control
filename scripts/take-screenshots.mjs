#!/usr/bin/env node
import { chromium } from '@playwright/test'
import fs from 'fs'
import path from 'path'

const BASE_URL = 'http://localhost:3000'
const OUTPUT_DIR = '/opt/cursor/artifacts'

async function takeScreenshots() {
  // Ensure output directory exists
  fs.mkdirSync(OUTPUT_DIR, { recursive: true })

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({
    viewport: { width: 1600, height: 900 },
  })
  const page = await context.newPage()

  try {
    // Login via the UI
    console.log('Navigating to login page...')
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2000)

    // Fill login form
    console.log('Filling login form...')
    const usernameInput = page.locator('input').first()
    const passwordInput = page.locator('input[type="password"]')
    
    await usernameInput.fill('admin')
    await passwordInput.fill('admin123')
    
    // Click sign in button
    const signInButton = page.locator('button:has-text("Sign in")')
    await signInButton.click()
    
    // Wait for redirect to main page
    console.log('Waiting for redirect...')
    await page.waitForURL(`${BASE_URL}/**`, { timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(3000)

    // Dismiss onboarding wizard if present
    console.log('Checking for onboarding wizard...')
    const skipButton = page.locator('button:has-text("Skip setup"), button:has-text("Skip")')
    if (await skipButton.count() > 0) {
      console.log('Dismissing onboarding wizard...')
      await skipButton.first().click()
      await page.waitForTimeout(1500)
    }

    // Also try to click backdrop to close modal
    const backdrop = page.locator('div[class*="bg-black"][class*="backdrop"]')
    if (await backdrop.count() > 0) {
      console.log('Closing modal backdrop...')
      await page.keyboard.press('Escape')
      await page.waitForTimeout(1000)
    }

    // Take overview screenshot
    console.log('Taking screenshot: Handshake Overview...')
    await page.screenshot({
      path: path.join(OUTPUT_DIR, 'handshake-overview.png'),
      fullPage: false,
    })

    // Click tabs
    const tabConfigs = [
      { name: '模組總表', file: 'handshake-modules.png' },
      { name: '名稱管理', file: 'handshake-names.png' },
      { name: '關係圖', file: 'handshake-graph.png', wait: 2500 },
      { name: '參數設定', file: 'handshake-params.png' },
      { name: '事件紀錄', file: 'handshake-logs.png' },
    ]

    for (const { name, file, wait = 1500 } of tabConfigs) {
      console.log(`Taking screenshot: ${name}...`)
      try {
        const tab = page.locator(`button:text-is("${name}")`)
        if (await tab.count() > 0) {
          await tab.first().click({ force: true })
          await page.waitForTimeout(wait)
          await page.screenshot({
            path: path.join(OUTPUT_DIR, file),
            fullPage: false,
          })
        }
      } catch (e) {
        console.log(`Error with ${name}:`, e.message)
      }
    }

    // Settings page via sidebar
    console.log('Taking screenshot: Settings...')
    try {
      const settingsNav = page.locator('button:has-text("Settings"), nav button:has-text("Settings")').first()
      if (await settingsNav.count() > 0) {
        await settingsNav.click({ force: true })
        await page.waitForTimeout(2000)
      }
    } catch {}
    await page.screenshot({
      path: path.join(OUTPUT_DIR, 'settings.png'),
      fullPage: false,
    })

    console.log('Screenshots saved to', OUTPUT_DIR)
    console.log('Files:', fs.readdirSync(OUTPUT_DIR).filter(f => f.endsWith('.png')))

  } catch (error) {
    console.error('Error taking screenshots:', error)
    // Save error screenshot
    try {
      await page.screenshot({
        path: path.join(OUTPUT_DIR, 'error-state.png'),
        fullPage: false,
      })
    } catch {}
  } finally {
    await browser.close()
  }
}

takeScreenshots()
