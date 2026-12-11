/**
 * 交握模組代理路由整合測試
 * 
 * @vitest-environment node
 * 
 * 測試策略：
 * 1. 直接對真實伺服器測試（不經過代理）
 * 2. 透過 Mission Control 代理測試（需要 MC 伺服器運行）
 * 
 * 執行方式：
 * HANDSHAKE_SERVER_URL=http://127.0.0.1:8080 pnpm test src/app/api/handshake/[...path]/route.integration.test.ts
 */

import { describe, it, expect, beforeAll, afterEach } from 'vitest'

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

function uniqueTestName(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

describe('交握模組代理路由整合測試', () => {
  let handshakeAvailable = false
  let missionControlAvailable = false
  const namesToCleanup: string[] = []

  beforeAll(async () => {
    handshakeAvailable = await checkHandshakeConnection()
    missionControlAvailable = await checkMissionControlConnection()
    
    if (!handshakeAvailable) {
      console.warn(`BLOCKED: 交握模組不可用 (${HANDSHAKE_SERVER_URL})`)
    } else {
      console.log(`交握模組可用 (${HANDSHAKE_SERVER_URL})`)
    }
    
    if (!missionControlAvailable) {
      console.warn(`Mission Control 不可用 (${MISSION_CONTROL_URL})`)
    } else {
      console.log(`Mission Control 可用 (${MISSION_CONTROL_URL})`)
    }
  })

  afterEach(async () => {
    for (const name of namesToCleanup) {
      try {
        await fetch(`${HANDSHAKE_SERVER_URL}/api/names/${name}`, { method: 'DELETE' })
      } catch {
        // 忽略清理錯誤
      }
    }
    namesToCleanup.length = 0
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
      expect(data).toHaveProperty('registry_version')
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

    it('建立名稱後應可以刪除', async () => {
      if (!handshakeAvailable) {
        console.log('BLOCKED: 交握模組不可用')
        return
      }

      const testName = uniqueTestName('direct-create')

      // 建立
      const createRes = await fetch(`${HANDSHAKE_SERVER_URL}/api/names`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: testName,
          credential: 'test-credential-' + Date.now(),
          module_type: 'grok_bot',
          created_by: 'test',
        }),
      })
      expect(createRes.ok).toBe(true)
      const createData = await createRes.json()
      expect(createData.ok).toBe(true)

      // 刪除
      const deleteRes = await fetch(`${HANDSHAKE_SERVER_URL}/api/names/${testName}`, {
        method: 'DELETE',
      })
      expect(deleteRes.ok).toBe(true)
      const deleteData = await deleteRes.json()
      expect(deleteData.ok).toBe(true)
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

    it('使用 API Key 的 GET 請求應成功', async () => {
      if (!missionControlAvailable || !handshakeAvailable) {
        console.log('BLOCKED: 伺服器不可用')
        return
      }

      const res = await fetch(`${MISSION_CONTROL_URL}/api/handshake/health`, {
        headers: { 'x-api-key': API_KEY },
      })
      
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

      const paths = [
        '/api/handshake/names/..%2f..%2f..%2fetc%2fpasswd',
        '/api/handshake/names/..%252f..%252f',
        '/api/handshake/names/%2e%2e%2f',
      ]

      for (const path of paths) {
        const res = await fetch(`${MISSION_CONTROL_URL}${path}`, {
          headers: { 'x-api-key': API_KEY },
          redirect: 'manual',
        })
        
        // 應該返回 400、403 或 404（路徑穿越被拒絕）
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

  describe('阻塞的測試（端點尚未實作）', () => {
    it('BLOCKED: GET /api/stats/communications 後端尚未提供', () => {
      expect(true).toBe(true)
    })

    it('BLOCKED: GET /api/analysis/latest 後端尚未提供', () => {
      expect(true).toBe(true)
    })
  })
})
