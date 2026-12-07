/**
 * 交握模組代理路由
 * 
 * 將前端請求轉發到伺服器端的 HANDSHAKE_SERVER_URL。
 * 此代理確保：
 * 1. 交握模組 URL 不會暴露給瀏覽器
 * 2. 所有請求經過 Mission Control 認證
 * 3. 有完整的錯誤處理和超時機制
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth'

const HANDSHAKE_SERVER_URL = process.env.HANDSHAKE_SERVER_URL || 'http://127.0.0.1:8080'
const REQUEST_TIMEOUT_MS = 30000
const MAX_REQUEST_BODY_SIZE = 1024 * 1024 // 1MB

const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE', 'PATCH'])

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

async function proxyRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const auth = requireRole(request, 'viewer')
  if ('error' in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const { path } = await context.params
  const targetPath = `/api/${path.join('/')}`
  
  if (!isPathAllowed(targetPath)) {
    return NextResponse.json(
      { error: 'Path not allowed', code: 'PATH_NOT_ALLOWED' },
      { status: 403 }
    )
  }

  if (!ALLOWED_METHODS.has(request.method)) {
    return NextResponse.json(
      { error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' },
      { status: 405 }
    )
  }

  const url = new URL(request.url)
  const targetUrl = `${HANDSHAKE_SERVER_URL}${targetPath}${url.search}`

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    let body: string | undefined
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const contentLength = request.headers.get('content-length')
      if (contentLength && parseInt(contentLength, 10) > MAX_REQUEST_BODY_SIZE) {
        return NextResponse.json(
          { error: 'Request body too large', code: 'PAYLOAD_TOO_LARGE' },
          { status: 413 }
        )
      }
      body = await request.text()
      if (body.length > MAX_REQUEST_BODY_SIZE) {
        return NextResponse.json(
          { error: 'Request body too large', code: 'PAYLOAD_TOO_LARGE' },
          { status: 413 }
        )
      }
    }

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    }

    const response = await fetch(targetUrl, {
      method: request.method,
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

    if (contentType?.includes('text/event-stream')) {
      responseHeaders.set('Cache-Control', 'no-cache')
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
        return NextResponse.json(
          { 
            error: '交握模組回應逾時',
            code: 'GATEWAY_TIMEOUT',
            upstream: HANDSHAKE_SERVER_URL.replace(/^https?:\/\/[^@]*@/, '***@'),
          },
          { status: 504 }
        )
      }
      
      if (error.message.includes('ECONNREFUSED') || 
          error.message.includes('ENOTFOUND') ||
          error.message.includes('fetch failed')) {
        return NextResponse.json(
          { 
            error: '無法連線到交握模組',
            code: 'BAD_GATEWAY',
            detail: '交握模組服務可能未啟動或網路不通',
          },
          { status: 502 }
        )
      }
    }

    return NextResponse.json(
      { 
        error: '代理請求失敗',
        code: 'PROXY_ERROR',
      },
      { status: 500 }
    )
  }
}

export const GET = proxyRequest
export const POST = proxyRequest
export const PUT = proxyRequest
export const DELETE = proxyRequest
export const PATCH = proxyRequest
