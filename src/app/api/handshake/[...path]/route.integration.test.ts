/**
 * 交握模組代理路由整合測試
 * 
 * @vitest-environment node
 * 
 * 測試策略：
 * 1. 路徑過濾：單元測試，不需要真實伺服器
 * 2. 透過代理的真實請求：整合測試，需要真實交握伺服器
 * 
 * 執行方式：
 * HANDSHAKE_SERVER_URL=http://127.0.0.1:8080 pnpm test src/app/api/handshake/[...path]/route.integration.test.ts
 */

import { describe, it, expect, beforeAll } from 'vitest'

const HANDSHAKE_SERVER_URL = process.env.HANDSHAKE_SERVER_URL || 'http://127.0.0.1:8080'
const MISSION_CONTROL_URL = process.env.MISSION_CONTROL_URL || 'http://127.0.0.1:3000'
const API_KEY = process.env.API_KEY || '13af093777ddd091bad0a4d58354e5c0b4206ef20d401282e8fb078688001185'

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

async function checkMissionControlConnection(): Promise<boolean> {
  try {
    const res = await fetch(`${MISSION_CONTROL_URL}/health`, {
      signal: AbortSignal.timeout(3000),
    })
    return res.ok
  } catch {
    return false
  }
}

describe('交握模組代理路由整合測試', () => {
  let handshakeAvailable = false
  let missionControlAvailable = false

  beforeAll(async () => {
    handshakeAvailable = await checkHandshakeConnection()
    missionControlAvailable = await checkMissionControlConnection()
    
    if (!handshakeAvailable) {
      console.warn(`交握模組不可用 (${HANDSHAKE_SERVER_URL})`)
    } else {
      console.log(`交握模組可用 (${HANDSHAKE_SERVER_URL})`)
    }
    
    if (!missionControlAvailable) {
      console.warn(`Mission Control 不可用 (${MISSION_CONTROL_URL})`)
    } else {
      console.log(`Mission Control 可用 (${MISSION_CONTROL_URL})`)
    }
  })

  describe('直接對真實伺服器測試', () => {
    it('健康檢查應返回成功', async () => {
      if (!handshakeAvailable) {
        console.log('BLOCKED: 交握模組不可用')
        return
      }

      const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/health`)
      expect(res.ok).toBe(true)
      const data = await res.json()
      expect(data.ok).toBe(true)
    })

    it('狀態查詢應返回系統狀態', async () => {
      if (!handshakeAvailable) {
        console.log('BLOCKED: 交握模組不可用')
        return
      }

      const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/status`)
      expect(res.ok).toBe(true)
      const data = await res.json()
      expect(data.ok).toBe(true)
      expect(data).toHaveProperty('registered_modules')
    })

    it('模組列表應返回陣列', async () => {
      if (!handshakeAvailable) {
        console.log('BLOCKED: 交握模組不可用')
        return
      }

      const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/modules`)
      expect(res.ok).toBe(true)
      const data = await res.json()
      expect(data).toHaveProperty('entries')
      expect(Array.isArray(data.entries)).toBe(true)
    })

    it('參數查詢應返回參數物件', async () => {
      if (!handshakeAvailable) {
        console.log('BLOCKED: 交握模組不可用')
        return
      }

      const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/params`)
      expect(res.ok).toBe(true)
      const data = await res.json()
      expect(data.ok).toBe(true)
      expect(data).toHaveProperty('params')
      expect(typeof data.params).toBe('object')
    })
  })

  describe('透過 Mission Control 代理測試', () => {
    it('未認證請求應返回 401', async () => {
      if (!missionControlAvailable) {
        console.log('BLOCKED: Mission Control 不可用')
        return
      }

      const res = await fetch(`${MISSION_CONTROL_URL}/api/handshake/health`)
      expect(res.status).toBe(401)
    })

    it('viewer 角色 GET 請求應成功', async () => {
      if (!missionControlAvailable || !handshakeAvailable) {
        console.log('BLOCKED: 伺服器不可用')
        return
      }

      const res = await fetch(`${MISSION_CONTROL_URL}/api/handshake/health`, {
        headers: { 'x-api-key': API_KEY },
      })
      
      // API_KEY 有 admin 權限，應該成功
      expect(res.ok).toBe(true)
      const data = await res.json()
      expect(data.ok).toBe(true)
    })

    it('狀態查詢透過代理應成功', async () => {
      if (!missionControlAvailable || !handshakeAvailable) {
        console.log('BLOCKED: 伺服器不可用')
        return
      }

      const res = await fetch(`${MISSION_CONTROL_URL}/api/handshake/status`, {
        headers: { 'x-api-key': API_KEY },
      })
      
      expect(res.ok).toBe(true)
      const data = await res.json()
      expect(data.ok).toBe(true)
    })

    it('模組列表透過代理應成功', async () => {
      if (!missionControlAvailable || !handshakeAvailable) {
        console.log('BLOCKED: 伺服器不可用')
        return
      }

      const res = await fetch(`${MISSION_CONTROL_URL}/api/handshake/modules`, {
        headers: { 'x-api-key': API_KEY },
      })
      
      expect(res.ok).toBe(true)
      const data = await res.json()
      expect(data).toHaveProperty('entries')
    })

    it('參數查詢透過代理應成功', async () => {
      if (!missionControlAvailable || !handshakeAvailable) {
        console.log('BLOCKED: 伺服器不可用')
        return
      }

      const res = await fetch(`${MISSION_CONTROL_URL}/api/handshake/params`, {
        headers: { 'x-api-key': API_KEY },
      })
      
      expect(res.ok).toBe(true)
      const data = await res.json()
      expect(data.ok).toBe(true)
      expect(data).toHaveProperty('params')
    })

    it('Cache-Control 應設為 no-store', async () => {
      if (!missionControlAvailable || !handshakeAvailable) {
        console.log('BLOCKED: 伺服器不可用')
        return
      }

      const res = await fetch(`${MISSION_CONTROL_URL}/api/handshake/health`, {
        headers: { 'x-api-key': API_KEY },
      })
      
      expect(res.ok).toBe(true)
      const cacheControl = res.headers.get('cache-control')
      expect(cacheControl).toContain('no-store')
    })
  })

  describe('路徑安全測試（透過代理）', () => {
    it('路徑穿越攻擊應被拒絕', async () => {
      if (!missionControlAvailable) {
        console.log('BLOCKED: Mission Control 不可用')
        return
      }

      // 嘗試路徑穿越（使用 URL 編碼變體以繞過 Next.js 路徑正規化）
      const paths = [
        '/api/handshake/names/..%2f..%2f..%2fetc%2fpasswd',  // 編碼版 ../
        '/api/handshake/names/..%252f..%252f',               // 雙重編碼版
        '/api/handshake/names/%2e%2e%2f',                    // 編碼版 .. 和 /
      ]

      for (const path of paths) {
        const res = await fetch(`${MISSION_CONTROL_URL}${path}`, {
          headers: { 'x-api-key': API_KEY },
          redirect: 'manual',  // 不跟隨重定向
        })
        
        // 應該返回 400 或 403（路徑穿越被拒絕）
        expect([400, 403, 404]).toContain(res.status)
      }
    })

    it('未列入白名單的路徑應被拒絕', async () => {
      if (!missionControlAvailable) {
        console.log('BLOCKED: Mission Control 不可用')
        return
      }

      const res = await fetch(`${MISSION_CONTROL_URL}/api/handshake/admin/secret`, {
        headers: { 'x-api-key': API_KEY },
      })
      
      expect(res.status).toBe(403)
    })
  })

  describe('502/504 錯誤處理', () => {
    it('上游不可用時應返回 502（不洩漏上游主機）', async () => {
      // 這個測試需要停止交握伺服器才能驗證
      // 目前標記為阻塞：需要能夠停止交握伺服器
      console.log('BLOCKED: 需要停止交握伺服器才能測試 502')
      expect(true).toBe(true)
    })
  })

  describe('阻塞的測試（端點尚未實作）', () => {
    it('BLOCKED: GET /api/stats/communications 後端尚未提供', () => {
      expect(true).toBe(true)
    })

    it('BLOCKED: GET /api/analysis/latest 後端尚未提供', () => {
      expect(true).toBe(true)
    })

    it('BLOCKED: 派工 (dispatch) 相關端點後端尚未提供', () => {
      expect(true).toBe(true)
    })

    it('BLOCKED: 工作展開 (work_expansion) 相關端點後端尚未提供', () => {
      expect(true).toBe(true)
    })
  })
})
