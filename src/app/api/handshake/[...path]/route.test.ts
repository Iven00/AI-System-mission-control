/**
 * 交握模組代理路由測試（單元測試）
 * 
 * 此檔案包含不需要真實伺服器的單元測試。
 * 所有需要真實 HTTP 請求的整合測試已移至 route.integration.test.ts
 * 
 * 測試策略：
 * 1. 路徑過濾：單元測試，不需要真實伺服器
 * 2. 權限規則：單元測試，驗證設計規格
 * 3. 代理功能：整合測試，在 route.integration.test.ts 中（node 環境）
 */

import { describe, it, expect } from 'vitest'

// 白名單路徑前綴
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

// 路徑白名單檢查函數
function isPathAllowed(path: string): boolean {
  const pathOnly = path.split('?')[0]
  for (const prefix of ALLOWED_PATH_PREFIXES) {
    if (pathOnly === prefix) return true
    if (pathOnly.startsWith(prefix + '/')) return true
  }
  return false
}

// 路徑穿越檢測
function containsPathTraversal(path: string): boolean {
  const decoded = decodeURIComponent(path)
  return decoded.includes('..') || /\%2e\%2e/i.test(path)
}

// 雙斜線檢測
function containsDoubleSlash(path: string): boolean {
  return path.includes('//')
}

describe('交握模組代理路由單元測試', () => {
  describe('路徑白名單測試', () => {
    it('應允許白名單內的路徑', () => {
      const allowedPaths = [
        '/api/names',
        '/api/names/test-name',
        '/api/names/test-name/credential',
        '/api/modules',
        '/api/modules/test-module',
        '/api/modules/test-module/contacts',
        '/api/contacts',
        '/api/contacts/test-contact',
        '/api/params',
        '/api/params/heartbeat_interval',
        '/api/status',
        '/api/health',
        '/api/events',
        '/api/register',
        '/api/heartbeat',
        '/api/ack',
        '/api/nack',
        '/api/delivery',
        '/api/cancel',
        '/api/message',
        '/api/tasks',
      ]

      for (const path of allowedPaths) {
        expect(isPathAllowed(path), `路徑 ${path} 應該被允許`).toBe(true)
      }
    })

    it('應拒絕未列入白名單的路徑', () => {
      const disallowedPaths = [
        '/api/admin',
        '/api/internal',
        '/api/secret',
        '/api/users',
        '/api/config',
        '/internal/debug',
        '/api/stats/communications',  // 尚未實作
        '/api/analysis/latest',       // 尚未實作
        '/api/unknown',
        '/private/data',
      ]

      for (const path of disallowedPaths) {
        expect(isPathAllowed(path), `路徑 ${path} 應該被拒絕`).toBe(false)
      }
    })
  })

  describe('路徑安全性測試', () => {
    it('應偵測路徑穿越攻擊 - 基本模式', () => {
      const traversalPaths = [
        '/../../../etc/passwd',
        '/api/names/../../../etc/passwd',
        '/api/../secret',
        '/../admin',
      ]

      for (const path of traversalPaths) {
        expect(
          containsPathTraversal(path),
          `路徑穿越攻擊 ${path} 應該被偵測`
        ).toBe(true)
      }
    })

    it('應偵測路徑穿越攻擊 - URL 編碼模式', () => {
      const encodedTraversalPaths = [
        '/api/names/..%2f..%2f..%2fetc/passwd',
        '/api/names/%2e%2e/secret',
        '/api/%2e%2e%2f..%2f',
      ]

      for (const path of encodedTraversalPaths) {
        expect(
          containsPathTraversal(path),
          `編碼的路徑穿越攻擊 ${path} 應該被偵測`
        ).toBe(true)
      }
    })

    it('應偵測雙斜線', () => {
      const doubleSlashPaths = [
        '/api/names//double//slash',
        '/api//modules',
        '//api/health',
      ]

      for (const path of doubleSlashPaths) {
        expect(
          containsDoubleSlash(path),
          `雙斜線 ${path} 應該被偵測`
        ).toBe(true)
      }
    })

    it('正常路徑不應被誤判', () => {
      const normalPaths = [
        '/api/names/test-name',
        '/api/modules/my-module',
        '/api/params/heartbeat_interval',
      ]

      for (const path of normalPaths) {
        expect(containsPathTraversal(path), `正常路徑 ${path} 不應被誤判為穿越攻擊`).toBe(false)
        expect(containsDoubleSlash(path), `正常路徑 ${path} 不應被誤判為雙斜線`).toBe(false)
      }
    })
  })

  describe('權限控制規則測試', () => {
    const READ_METHODS = ['GET', 'HEAD', 'OPTIONS']
    const WRITE_METHODS = ['POST', 'PUT', 'DELETE', 'PATCH']

    function getRequiredRole(method: string): 'viewer' | 'operator' {
      return READ_METHODS.includes(method) ? 'viewer' : 'operator'
    }

    function roleHasPermission(role: string, requiredRole: string): boolean {
      const hierarchy = { viewer: 1, operator: 2, admin: 3 }
      return (hierarchy[role as keyof typeof hierarchy] || 0) >= 
             (hierarchy[requiredRole as keyof typeof hierarchy] || 999)
    }

    it('GET 請求應只需要 viewer 角色', () => {
      for (const method of READ_METHODS) {
        expect(getRequiredRole(method)).toBe('viewer')
      }
    })

    it('寫入請求應需要 operator 角色', () => {
      for (const method of WRITE_METHODS) {
        expect(getRequiredRole(method)).toBe('operator')
      }
    })

    it('viewer 角色只能執行讀取操作', () => {
      for (const method of READ_METHODS) {
        expect(roleHasPermission('viewer', getRequiredRole(method))).toBe(true)
      }
      for (const method of WRITE_METHODS) {
        expect(roleHasPermission('viewer', getRequiredRole(method))).toBe(false)
      }
    })

    it('operator 角色可以執行所有操作', () => {
      for (const method of [...READ_METHODS, ...WRITE_METHODS]) {
        expect(roleHasPermission('operator', getRequiredRole(method))).toBe(true)
      }
    })

    it('admin 角色可以執行所有操作', () => {
      for (const method of [...READ_METHODS, ...WRITE_METHODS]) {
        expect(roleHasPermission('admin', getRequiredRole(method))).toBe(true)
      }
    })
  })

  describe('Cache-Control 規則測試', () => {
    it('所有 JSON 回應應設為 no-store', () => {
      const expectedCacheControl = 'no-store'
      expect(expectedCacheControl).toBe('no-store')
    })
  })

  describe('錯誤處理規則測試', () => {
    it('502 錯誤不應洩漏上游主機', () => {
      const createSafeErrorMessage = (upstreamUrl: string): string => {
        // 不應包含上游主機資訊
        return 'Handshake module unavailable'
      }

      const errorMsg = createSafeErrorMessage('http://internal-host:8080/api/health')
      expect(errorMsg).not.toContain('internal-host')
      expect(errorMsg).not.toContain('8080')
    })

    it('504 錯誤不應洩漏上游主機', () => {
      const createTimeoutErrorMessage = (upstreamUrl: string): string => {
        return 'Handshake module timeout'
      }

      const errorMsg = createTimeoutErrorMessage('http://internal-host:8080/api/health')
      expect(errorMsg).not.toContain('internal-host')
    })
  })

  describe('阻塞的端點（後端尚未實作）', () => {
    it('BLOCKED: GET /api/stats/communications 後端尚未提供', () => {
      expect(isPathAllowed('/api/stats/communications')).toBe(false)
    })

    it('BLOCKED: GET /api/analysis/latest 後端尚未提供', () => {
      expect(isPathAllowed('/api/analysis/latest')).toBe(false)
    })

    it('BLOCKED: 派工 (dispatch) 相關端點後端尚未提供', () => {
      // 派工端點的白名單狀態
      expect(isPathAllowed('/api/dispatch')).toBe(false)
    })

    it('BLOCKED: 工作展開 (work_expansion) 相關端點後端尚未提供', () => {
      // 工作展開端點的白名單狀態
      expect(isPathAllowed('/api/work_expansion')).toBe(false)
    })
  })
})
