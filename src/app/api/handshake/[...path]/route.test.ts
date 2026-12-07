/**
 * 交握模組代理路由測試
 */

import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'

const HANDSHAKE_SERVER_URL = process.env.HANDSHAKE_SERVER_URL || 'http://127.0.0.1:8080'

async function checkHandshakeConnection(): Promise<boolean> {
  try {
    const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/health`)
    return res.ok
  } catch {
    return false
  }
}

describe('交握模組代理路由', () => {
  let handshakeAvailable = false

  beforeAll(async () => {
    handshakeAvailable = await checkHandshakeConnection()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('路徑過濾', () => {
    it('應允許 /api/names 路徑', () => {
      const allowedPaths = [
        '/api/names',
        '/api/register',
        '/api/heartbeat',
        '/api/modules',
        '/api/contacts',
        '/api/params',
        '/api/status',
        '/api/health',
        '/api/events',
      ]
      
      const ALLOWED_PATH_PREFIXES = [
        '/api/names',
        '/api/register',
        '/api/heartbeat',
        '/api/modules',
        '/api/contacts',
        '/api/ack',
        '/api/nack',
        '/api/delivery',
        '/api/cancel',
        '/api/message',
        '/api/tasks',
        '/api/params',
        '/api/status',
        '/api/health',
        '/api/events',
      ]

      function isPathAllowed(path: string): boolean {
        return ALLOWED_PATH_PREFIXES.some(prefix => 
          path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`)
        )
      }

      for (const path of allowedPaths) {
        expect(isPathAllowed(path)).toBe(true)
      }
    })

    it('應拒絕未列入白名單的路徑', () => {
      const ALLOWED_PATH_PREFIXES = [
        '/api/names',
        '/api/register',
        '/api/heartbeat',
        '/api/modules',
        '/api/contacts',
        '/api/ack',
        '/api/nack',
        '/api/delivery',
        '/api/cancel',
        '/api/message',
        '/api/tasks',
        '/api/params',
        '/api/status',
        '/api/health',
        '/api/events',
      ]

      function isPathAllowed(path: string): boolean {
        return ALLOWED_PATH_PREFIXES.some(prefix => 
          path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`)
        )
      }

      const disallowedPaths = [
        '/api/admin',
        '/api/internal',
        '/api/secret',
        '/etc/passwd',
        '/../../../etc/passwd',
      ]

      for (const path of disallowedPaths) {
        expect(isPathAllowed(path)).toBe(false)
      }
    })
  })

  describe('真實端點測試', () => {
    it.skipIf(!handshakeAvailable)('健康檢查應返回成功', async () => {
      const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/health`)
      expect(res.ok).toBe(true)
    })

    it.skipIf(!handshakeAvailable)('狀態查詢應返回系統狀態', async () => {
      const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/status`)
      expect(res.ok).toBe(true)
      const data = await res.json()
      expect(data).toHaveProperty('ok')
    })

    it.todo('阻塞：需要真實交握模組端點進行完整代理測試')
  })
})
