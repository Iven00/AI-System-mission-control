#!/usr/bin/env node
/**
 * Screenshot script for handshake panel redesign - before/after comparison
 * Takes screenshots at 375px (mobile) and 1280px (desktop) widths
 */

import { chromium } from 'playwright';
import { mkdir } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ARTIFACTS_DIR = '/opt/cursor/artifacts';

const MC_URL = process.env.MC_URL || 'http://127.0.0.1:3000';
const PREFIX = process.env.SCREENSHOT_PREFIX || 'before';
const API_KEY = process.env.API_KEY || '';
const AUTH_USER = process.env.AUTH_USER || 'admin';
const AUTH_PASS = process.env.AUTH_PASS || 'testpassword123';

// Pages to screenshot
const PAGES = [
  { name: 'login', path: '/login', noAuth: true },
  { name: 'setup', path: '/setup', noAuth: true },
  { name: 'handshake-overview', path: '/handshake', tabLabel: '概覽' },
  { name: 'handshake-modules', path: '/handshake', tabLabel: '模組總表' },
  { name: 'handshake-names', path: '/handshake', tabLabel: '名稱管理' },
  { name: 'handshake-graph', path: '/handshake', tabLabel: '關係圖' },
  { name: 'handshake-params', path: '/handshake', tabLabel: '參數設定' },
  { name: 'handshake-logs', path: '/handshake', tabLabel: '事件紀錄' },
];

const WIDTHS = [
  { name: 'mobile', width: 375, height: 812 },
  { name: 'desktop', width: 1280, height: 800 },
];

async function takeScreenshots() {
  await mkdir(ARTIFACTS_DIR, { recursive: true });
  
  const browser = await chromium.launch({ headless: true });
  const screenshots = [];

  for (const viewport of WIDTHS) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 2, // Retina
    });

    // Handle login for authenticated pages
    let authenticatedContext = context;
    
    // First, do unauthenticated screenshots (login, setup)
    for (const page of PAGES.filter(p => p.noAuth)) {
      const browserPage = await context.newPage();
      await browserPage.goto(`${MC_URL}${page.path}`, { waitUntil: 'load', timeout: 15000 });
      await browserPage.waitForTimeout(1000); // Wait for animations
      
      const filename = `${PREFIX}-${page.name}-${viewport.name}.png`;
      const filepath = resolve(ARTIFACTS_DIR, filename);
      await browserPage.screenshot({ path: filepath, fullPage: true });
      screenshots.push(filepath);
      console.log(`Saved: ${filename}`);
      await browserPage.close();
    }

    // Login for authenticated pages
    const loginPage = await authenticatedContext.newPage();
    await loginPage.goto(`${MC_URL}/login`, { waitUntil: 'networkidle' });
    
    // Fill in login form
    try {
      await loginPage.fill('input#username', AUTH_USER, { timeout: 5000 });
      await loginPage.fill('input#password', AUTH_PASS, { timeout: 5000 });
      await loginPage.click('button[type="submit"]');
      await loginPage.waitForURL(/\/(dashboard|handshake)?$/, { timeout: 15000 });
      console.log('Logged in successfully');
      
      // Dismiss onboarding wizard via session storage
      await loginPage.evaluate(() => {
        sessionStorage.setItem('mc-onboarding-dismissed', '1');
      });
      // Reload to apply the session storage change
      await loginPage.reload();
      await loginPage.waitForTimeout(2000);
    } catch (e) {
      console.log('Login failed or already logged in:', e.message);
    }
    await loginPage.close();

    // Now take authenticated screenshots
    for (const page of PAGES.filter(p => !p.noAuth)) {
      const browserPage = await authenticatedContext.newPage();
      
      // Dismiss onboarding wizard via session storage before navigating
      await browserPage.goto(`${MC_URL}${page.path}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await browserPage.evaluate(() => {
        sessionStorage.setItem('mc-onboarding-dismissed', '1');
      });
      await browserPage.reload({ waitUntil: 'load', timeout: 30000 });
      
      // Wait for the handshake panel to finish loading
      try {
        // First wait for the loader to disappear (the panel shows loader during initial fetch)
        const loaderSelector = '[data-testid="loader"], div:has-text("載入交握模組"):has(svg.animate-spin)';
        try {
          // Check if loader is present
          const hasLoader = await browserPage.locator(loaderSelector).count() > 0;
          if (hasLoader) {
            console.log('Waiting for loader to disappear...');
            await browserPage.waitForFunction(
              () => !document.querySelector('[data-testid="loader"]') && 
                    !document.body.textContent?.includes('載入交握模組'),
              { timeout: 30000 }
            );
            console.log('Loader disappeared');
          }
        } catch (e) {
          console.log('Loader wait timed out, continuing...');
        }
        
        // Now wait for tabs to appear
        await browserPage.waitForSelector('nav[role="tablist"] button[role="tab"]', { timeout: 15000 });
        console.log('Tabs found');
        
        // Wait for the loading spinner to disappear (look for "已連線" or connection status)
        try {
          await browserPage.waitForSelector('[role="status"]:has-text("已連線"), [role="status"]:has-text("connected"), [role="status"]:has-text("未連線")', { timeout: 10000 });
          console.log('Status indicator found');
        } catch (e) {
          console.log('Status indicator not found, continuing...');
        }
        
        // Extra wait for data to render
        await browserPage.waitForTimeout(2000);
      } catch (e) {
        console.log('Tabs not found within timeout, proceeding with screenshot:', e.message);
      }
      
      // If we need to click a specific tab
      if (page.tabLabel) {
        try {
          // Try to find and click the tab by label
          const tabButton = browserPage.getByRole('tab', { name: page.tabLabel });
          if (await tabButton.count() > 0) {
            await tabButton.click();
            await browserPage.waitForTimeout(500);
          } else {
            console.log(`Tab "${page.tabLabel}" not found`);
          }
        } catch (e) {
          console.log(`Tab ${page.tabLabel} not found, using default view:`, e.message);
        }
      }
      
      await browserPage.waitForTimeout(1000); // Wait for data to load
      
      const filename = `${PREFIX}-${page.name}-${viewport.name}.png`;
      const filepath = resolve(ARTIFACTS_DIR, filename);
      await browserPage.screenshot({ path: filepath, fullPage: true });
      screenshots.push(filepath);
      console.log(`Saved: ${filename}`);
      await browserPage.close();
    }

    await context.close();
  }

  await browser.close();
  
  console.log('\n=== Screenshots taken ===');
  screenshots.forEach(s => console.log(s));
  return screenshots;
}

takeScreenshots().catch(console.error);
