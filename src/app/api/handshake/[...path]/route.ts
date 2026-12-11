/**
 * 交握模組代理路由
 * 
 * 將前端請求轉發到伺服器端的 HANDSHAKE_SERVER_URL。
 * 此代理確保：
 * 1. 交握模組 URL 不會暴露給瀏覽器
 * 2. 所有請求經過 Mission Control 認證
 * 3. 有完整的錯誤處理和超時機制
 * 4. 路徑規範化和穿越防護
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireRole, ROLE_LEVELS, type User } from '@/lib/auth'

const HANDSHAKE_SERVER_URL = process.env.HANDSHAKE_SERVER_URL || 'http://127.0.0.1:8080'
const REQUEST_TIMEOUT_MS = 30000
const MAX_REQUEST_BODY_SIZE = 1024 * 1024 // 1MB

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const WRITE_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH'])
const ALLOWED_METHODS = new Set([...READ_METHODS, ...WRITE_METHODS])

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

/**
 * 規範化路徑並檢查路徑穿越攻擊
 * 拒絕包含 '..'、編碼穿越或雙斜線的路徑
 */
function normalizePath(pathSegments: string[]): { path: string; error?: string } {
  const joined = pathSegments.join('/')
  
  // 解碼並檢查原始路徑
  let decoded: string
  try {
    decoded = decodeURIComponent(joined)
  } catch {
    return { path: '', error: 'Invalid path encoding' }
  }
  
  // 檢查路徑穿越模式（原始和解碼後）
  const traversalPatterns = [
    /\.\./,                     // 相對路徑穿越
    /%2e%2e/i,                  // URL 編碼的 ..
    /%252e%252e/i,              // 雙重編碼的 ..
    /\/\//,                     // 雙斜線
    /%2f/i,                     // URL 編碼的 /
    /\0/,                       // Null byte
    /%00/i,                     // URL 編碼的 null
  ]
  
  for (const pattern of traversalPatterns) {
    if (pattern.test(joined) || pattern.test(decoded)) {
      return { path: '', error: 'Path traversal detected' }
    }
  }
  
  // 檢查每個區段是否有效（非空、無特殊字元）
  for (const segment of pathSegments) {
    if (segment === '' || segment === '.' || segment === '..') {
      return { path: '', error: 'Invalid path segment' }
    }
  }
  
  return { path: `/api/${joined}` }
}

/**
 * 使用精確區段匹配檢查路徑是否允許
 */
function isPathAllowed(normalizedPath: string): boolean {
  // 移除查詢字串
  const pathOnly = normalizedPath.split('?')[0]
  
  for (const prefix of ALLOWED_PATH_PREFIXES) {
    // 精確匹配：路徑完全等於前綴，或是前綴後接 /
    if (pathOnly === prefix) return true
    if (pathOnly.startsWith(prefix + '/')) return true
  }
  
  return false
}

/**
 * 建立安全的 JSON 回應（帶 Cache-Control）
 */
function jsonResponse(
  data: Record<string, unknown>,
  status: number
): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    },
  })
}

async function proxyRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const method = request.method
  
  // 決定所需的最低角色
  const minRole: User['role'] = WRITE_METHODS.has(method) ? 'operator' : 'viewer'
  
  const auth = requireRole(request, minRole)
  if (!('user' in auth) || !auth.user) {
    const errorAuth = auth as { error: string; status: number }
    return jsonResponse({ error: errorAuth.error }, errorAuth.status)
  }

  const { path } = await context.params
  
  // 規範化並驗證路徑
  const { path: targetPath, error: pathError } = normalizePath(path)
  if (pathError) {
    return jsonResponse(
      { error: pathError, code: 'INVALID_PATH' },
      400
    )
  }
  
  // 檢查路徑白名單
  if (!isPathAllowed(targetPath)) {
    return jsonResponse(
      { error: 'Path not allowed', code: 'PATH_NOT_ALLOWED' },
      403
    )
  }

  if (!ALLOWED_METHODS.has(method)) {
    return jsonResponse(
      { error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' },
      405
    )
  }

  const url = new URL(request.url)
  const targetUrl = `${HANDSHAKE_SERVER_URL}${targetPath}${url.search}`

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    let body: string | undefined
    if (!READ_METHODS.has(method)) {
      const contentLength = request.headers.get('content-length')
      if (contentLength && parseInt(contentLength, 10) > MAX_REQUEST_BODY_SIZE) {
        return jsonResponse(
          { error: 'Request body too large', code: 'PAYLOAD_TOO_LARGE' },
          413
        )
      }
      body = await request.text()
      if (body.length > MAX_REQUEST_BODY_SIZE) {
        return jsonResponse(
          { error: 'Request body too large', code: 'PAYLOAD_TOO_LARGE' },
          413
        )
      }
    }

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    }

    const response = await fetch(targetUrl, {
      method,
      headers,
      body,
      signal: controller.signal,
    })

    clearTimeout(timeout)

    const responseHeaders = new Headers()
    const contentType = response.headers.get('content-type')
    if (contentType) {
      responseHeaders.set('Content-Type', contentType)
    }
    
    // 所有 JSON 回應都加上 Cache-Control: no-store
    responseHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
    responseHeaders.set('Pragma', 'no-cache')
    responseHeaders.set('Expires', '0')

    // SSE 串流處理
    if (contentType?.includes('text/event-stream')) {
      responseHeaders.set('Connection', 'keep-alive')
      
      return new NextResponse(response.body, {
        status: response.status,
        headers: responseHeaders,
      })
    }

    const data = await response.text()
    
    return new NextResponse(data, {
      status: response.status,
      headers: responseHeaders,
    })
  } catch (error) {
    clearTimeout(timeout)
    
    if (error instanceof Error) {
      if (error.name === 'AbortError') {
        // 不洩漏上游主機位址
        return jsonResponse(
          { 
            error: '交握模組回應逾時',
            code: 'GATEWAY_TIMEOUT',
          },
          504
        )
      }
      
      if (error.message.includes('ECONNREFUSED') || 
          error.message.includes('ENOTFOUND') ||
          error.message.includes('fetch failed')) {
        // 不洩漏上游主機位址或詳細錯誤
        return jsonResponse(
          { 
            error: '無法連線到交握模組',
            code: 'BAD_GATEWAY',
          },
          502
        )
      }
    }

    return jsonResponse(
      { 
        error: '代理請求失敗',
        code: 'PROXY_ERROR',
      },
      500
    )
  }
}

export const GET = proxyRequest
export const POST = proxyRequest
export const PUT = proxyRequest
export const DELETE = proxyRequest
export const PATCH = proxyRequest
