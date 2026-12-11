/**
 * Service Worker for 交握模組控制台
 * 
 * 快取策略：
 * - 僅快取 App Shell 和靜態資源
 * - 絕不快取 /api/* 或交握模組資料
 * - 離線時顯示離線頁面
 */

const CACHE_NAME = 'handshake-panel-v1'
const OFFLINE_URL = '/offline.html'

const STATIC_ASSETS = [
  '/',
  '/offline.html',
  '/manifest.json',
  '/brand/mc-logo-128.png',
  '/brand/mc-logo-256.png',
  '/brand/mc-logo-512.png',
  '/icons/maskable-512.png',
]

const CACHEABLE_EXTENSIONS = [
  '.js',
  '.css',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.png',
  '.jpg',
  '.jpeg',
  '.svg',
  '.ico',
  '.webp',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('Service Worker: Failed to cache some assets', err)
      })
    })
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      )
    })
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)

  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/api/handshake')) {
    return
  }

  if (event.request.method !== 'GET') {
    return
  }

  const isCacheable = 
    url.origin === self.location.origin &&
    (url.pathname === '/' || 
     CACHEABLE_EXTENSIONS.some((ext) => url.pathname.endsWith(ext)) ||
     url.pathname.startsWith('/_next/static/'))

  if (isCacheable) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) {
          fetch(event.request)
            .then((response) => {
              if (response.ok) {
                caches.open(CACHE_NAME).then((cache) => {
                  cache.put(event.request, response)
                })
              }
            })
            .catch(() => {})
          return cached
        }

        return fetch(event.request)
          .then((response) => {
            if (response.ok) {
              const responseClone = response.clone()
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(event.request, responseClone)
              })
            }
            return response
          })
          .catch(() => {
            if (event.request.mode === 'navigate') {
              return caches.match(OFFLINE_URL)
            }
            return new Response('', { status: 503 })
          })
      })
    )
    return
  }

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() => {
        return caches.match(OFFLINE_URL)
      })
    )
    return
  }
})
