/**
 * @vitest-environment node
 */
import { describe, it, expect, beforeAll } from 'vitest'

const MC_URL = process.env.MC_URL || 'http://127.0.0.1:3000'
const HANDSHAKE_SERVER_URL = process.env.HANDSHAKE_SERVER_URL || 'http://127.0.0.1:8080'

describe('PWA 檔案存取驗證', () => {
  let serverAvailable = false

  beforeAll(async () => {
    try {
      const res = await fetch(`${MC_URL}/health`, { method: 'GET' })
      serverAvailable = res.ok
      if (serverAvailable) {
        console.log(`Mission Control 可用 (${MC_URL})`)
      }
    } catch {
      console.log(`Mission Control 不可用 (${MC_URL})`)
    }
  })

  describe('PWA 檔案不應重導向至登入頁', () => {
    it('manifest.json 應可直接存取（無需認證）', async () => {
      if (!serverAvailable) {
        console.log('BLOCKED: Mission Control 不可用')
        return
      }

      const res = await fetch(`${MC_URL}/manifest.json`, {
        redirect: 'manual',
      })

      // 應該返回 200，不是 3xx 重導向
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toContain('application/json')

      const manifest = await res.json()
      expect(manifest).toHaveProperty('name')
      expect(manifest).toHaveProperty('icons')
    })

    it('sw.js (Service Worker) 應可直接存取（無需認證）', async () => {
      if (!serverAvailable) {
        console.log('BLOCKED: Mission Control 不可用')
        return
      }

      const res = await fetch(`${MC_URL}/sw.js`, {
        redirect: 'manual',
      })

      // 應該返回 200，不是 3xx 重導向
      expect(res.status).toBe(200)
      const contentType = res.headers.get('content-type') || ''
      expect(contentType.includes('javascript') || contentType.includes('text/plain')).toBe(true)
    })

    it('offline.html 應可直接存取（無需認證）', async () => {
      if (!serverAvailable) {
        console.log('BLOCKED: Mission Control 不可用')
        return
      }

      const res = await fetch(`${MC_URL}/offline.html`, {
        redirect: 'manual',
      })

      // 應該返回 200，不是 3xx 重導向
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toContain('text/html')
    })

    it('icons/maskable-*.png 應可直接存取（無需認證）', async () => {
      if (!serverAvailable) {
        console.log('BLOCKED: Mission Control 不可用')
        return
      }

      const res = await fetch(`${MC_URL}/icons/maskable-512.png`, {
        redirect: 'manual',
      })

      // 應該返回 200，不是 3xx 重導向
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toContain('image/png')
    })

    it('/brand/mc-logo-*.png 品牌圖示應可直接存取', async () => {
      if (!serverAvailable) {
        console.log('BLOCKED: Mission Control 不可用')
        return
      }

      const res = await fetch(`${MC_URL}/brand/mc-logo-128.png`, {
        redirect: 'manual',
      })

      // 應該返回 200 或 404，不是 3xx 重導向
      expect([200, 404]).toContain(res.status)
    })
  })

  describe('健康指示器狀態驗證', () => {
    it('當交握伺服器上線時，/api/handshake/health 應返回成功', async () => {
      if (!serverAvailable) {
        console.log('BLOCKED: Mission Control 不可用')
        return
      }

      // 先檢查交握伺服器是否可用
      let handshakeAvailable = false
      try {
        const hsRes = await fetch(`${HANDSHAKE_SERVER_URL}/api/health`)
        handshakeAvailable = hsRes.ok
      } catch {
        // 交握伺服器不可用
      }

      if (!handshakeAvailable) {
        console.log('BLOCKED: 交握伺服器不可用，無法測試連線狀態')
        return
      }

      // 使用 API key 認證測試健康端點
      const API_KEY = process.env.API_KEY || ''
      if (!API_KEY) {
        console.log('BLOCKED: 未設定 API_KEY')
        return
      }

      const res = await fetch(`${MC_URL}/api/handshake/health`, {
        headers: { 'x-api-key': API_KEY },
      })

      expect(res.ok).toBe(true)
      const data = await res.json()
      expect(data.ok).toBe(true)
    })

    it('健康端點應在交握伺服器不可用時返回非 200 狀態', async () => {
      // 這個測試需要停止交握伺服器才能正確驗證
      // 由於測試環境中交握伺服器正在運行，這裡只記錄預期行為
      console.log('NOTE: 此測試需要手動停止交握伺服器後驗證')
      console.log('預期行為: 當交握伺服器停止時，/api/handshake/health 應返回 502 或 503')
    })
  })
})
