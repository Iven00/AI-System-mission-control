/**
 * TI-2.1.3 / S-05：真正載入 ContactsAssignDialog，對真實交握伺服器操作。
 *
 * @vitest-environment jsdom
 *
 * 本機轉發代理（動態埠）把 /api/handshake/* 轉到 HANDSHAKE_SERVER_URL（真實回應）。
 * jsdom 使用 Node fetch，不會像瀏覽器依 document base 解析相對 URL；
 * 因此僅補上「相對路徑 → 代理絕對 URL」的瀏覽器行為（不改回應內容）。
 *
 * HANDSHAKE_SERVER_URL=http://127.0.0.1:<port> pnpm exec vitest run \
 *   src/components/panels/handshake/__tests__/handshake-contacts-assign.test.tsx
 *
 * 未設 HANDSHAKE_SERVER_URL 時整份 suite skip（不是印 BLOCKED 後 passed）。
 */

import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
} from 'vitest'
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
  cleanup,
} from '@testing-library/react'
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ContactsAssignDialog, canOperate } from '../contacts-assign-dialog'
import { useHandshakeStore } from '@/store/handshake-store'
import { useMissionControl } from '@/store'
import type { ModuleEntry } from '@/lib/handshake-types'

const HANDSHAKE_SERVER_URL = process.env.HANDSHAKE_SERVER_URL || ''
const hasHandshake = Boolean(HANDSHAKE_SERVER_URL)

const suite = hasHandshake ? describe : describe.skip

let proxyServer: http.Server | null = null
let proxyBaseUrl = ''
let restoreFetch: (() => void) | null = null

/** 讓 jsdom 中的相對 fetch 行為與瀏覽器一致（解析到本機轉發代理） */
function installBrowserRelativeFetch(baseUrl: string) {
  const baseFetch = globalThis.fetch.bind(globalThis)
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string' && input.startsWith('/')) {
      input = new URL(input, baseUrl).toString()
    } else if (input instanceof Request) {
      const u = input.url
      if (u.startsWith('/')) {
        input = new Request(new URL(u, baseUrl).toString(), input)
      }
    }
    return baseFetch(input, init)
  }) as typeof fetch
  restoreFetch = () => {
    globalThis.fetch = baseFetch
  }
}

async function checkHandshake(): Promise<boolean> {
  if (!HANDSHAKE_SERVER_URL) return false
  try {
    const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/health`, {
      signal: AbortSignal.timeout(3000),
    })
    return res.ok
  } catch {
    return false
  }
}

function unique(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

async function hs(
  method: string,
  path: string,
  body?: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${HANDSHAKE_SERVER_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}

async function createAndRegister(name: string): Promise<string> {
  const credential = `cred-${name}`
  await hs('POST', '/api/names', {
    name,
    credential,
    module_type: 'grok_bot',
    created_by: 'ti-2.1.3-ui',
  })
  const reg = await hs('POST', '/api/register', {
    name,
    credential,
    module_type: 'grok_bot',
    capabilities: ['chat'],
    channels: ['default'],
  })
  const instanceId = String(
    (reg.body as { instance_id?: string }).instance_id || `inst-${name}`
  )
  await hs('POST', '/api/heartbeat', {
    name,
    credential,
    instance_id: instanceId,
  })
  return instanceId
}

function toModuleEntry(name: string, instanceId: string): ModuleEntry {
  return {
    name,
    module_type: 'grok_bot',
    instance_id: instanceId,
    capabilities: ['chat'],
    channels: ['default'],
    status: 'ONLINE',
    created_at: new Date().toISOString(),
    last_heartbeat_at: new Date().toISOString(),
  }
}

function seedStores(
  modules: ModuleEntry[],
  role: 'admin' | 'operator' | 'viewer' = 'operator'
) {
  useHandshakeStore.getState().reset()
  useHandshakeStore.getState().setModules(modules, 1)
  useMissionControl.getState().setCurrentUser({
    id: 1,
    username: 'tester',
    display_name: 'Tester',
    role,
  })
}

function startProxy(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolvePromise, reject) => {
    const baseFetch = globalThis.fetch.bind(globalThis)
    const server = http.createServer(async (req, res) => {
      try {
        const url = req.url || '/'
        if (!url.startsWith('/api/handshake')) {
          res.writeHead(404)
          res.end('not found')
          return
        }
        const upstreamPath =
          url.replace(/^\/api\/handshake/, '/api') || '/api'
        const chunks: Buffer[] = []
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
        }
        const bodyBuf = Buffer.concat(chunks)
        const method = req.method || 'GET'
        // 代理內部一律用原始 fetch，避免打到相對 URL 解析器
        const upstream = await baseFetch(
          `${HANDSHAKE_SERVER_URL}${upstreamPath}`,
          {
            method,
            headers: {
              'Content-Type': req.headers['content-type'] || 'application/json',
            },
            body:
              ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
              bodyBuf.length
                ? bodyBuf
                : undefined,
          }
        )
        const out = Buffer.from(await upstream.arrayBuffer())
        res.writeHead(upstream.status, {
          'Content-Type':
            upstream.headers.get('content-type') || 'application/json',
        })
        res.end(out)
      } catch (err) {
        res.writeHead(502)
        res.end(JSON.stringify({ error: String(err) }))
      }
    })
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      if (!addr || typeof addr === 'string') {
        reject(new Error('proxy address unavailable'))
        return
      }
      resolvePromise({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}/`,
      })
    })
  })
}

async function clickAdd(name: string) {
  const row = await screen.findByTestId(`contacts-assign-source-${name}`)
  fireEvent.click(within(row).getByRole('button', { name: '加入→' }))
}

suite('TI-2.1.3 / S-05 ContactsAssignDialog（真實交握＋真實元件）', () => {
  const namesToCleanup: string[] = []

  beforeAll(async () => {
    const ok = await checkHandshake()
    if (!ok) {
      throw new Error(
        `HANDSHAKE_SERVER_URL 已設但交握不可用: ${HANDSHAKE_SERVER_URL}`
      )
    }
    try {
      const started = await startProxy()
      proxyServer = started.server
      proxyBaseUrl = started.baseUrl
      installBrowserRelativeFetch(proxyBaseUrl)
    } catch (err) {
      throw new Error(`無法啟動轉發代理: ${err}`)
    }
  })

  afterAll(async () => {
    restoreFetch?.()
    restoreFetch = null
    await new Promise<void>((resolvePromise) => {
      if (!proxyServer) {
        resolvePromise()
        return
      }
      proxyServer.close(() => resolvePromise())
    })
    proxyServer = null
  })

  beforeEach(() => {
    useHandshakeStore.getState().reset()
    useMissionControl.getState().setCurrentUser(null)
  })

  afterEach(async () => {
    cleanup()
    for (const name of namesToCleanup.splice(0)) {
      try {
        await hs('DELETE', `/api/names/${encodeURIComponent(name)}`)
      } catch {
        // ignore
      }
    }
  })

  it('匯出的 canOperate 依角色判斷（AC-S05-8 基礎）', () => {
    expect(canOperate('viewer')).toBe(false)
    expect(canOperate('operator')).toBe(true)
    expect(canOperate('admin')).toBe(true)
  })

  it('AC-S05-1：按 [加入→] 後畫面與交握都有 beta', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    const idA = await createAndRegister(alpha)
    const idB = await createAndRegister(beta)
    seedStores([toModuleEntry(alpha, idA), toModuleEntry(beta, idB)])

    render(
      <ContactsAssignDialog open onClose={() => {}} initialOwner={alpha} />
    )
    await clickAdd(beta)

    await waitFor(
      () => {
        expect(screen.getByText(new RegExp(`已把 ${beta} 加入`))).toBeTruthy()
        expect(
          within(screen.getByTestId('contacts-assign-dropzone')).getByText(beta)
        ).toBeTruthy()
      },
      { timeout: 8000 }
    )

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    const contacts = (list.body.contacts as Array<{ name: string }>) || []
    expect(contacts.some((c) => c.name === beta)).toBe(true)
  })

  it('AC-S05-2：鍵盤 Enter 真的觸發加入', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    const idA = await createAndRegister(alpha)
    const idB = await createAndRegister(beta)
    seedStores([toModuleEntry(alpha, idA), toModuleEntry(beta, idB)])

    render(
      <ContactsAssignDialog open onClose={() => {}} initialOwner={alpha} />
    )
    const row = await screen.findByTestId(`contacts-assign-source-${beta}`)
    fireEvent.keyDown(row, { key: 'Enter', code: 'Enter', charCode: 13 })

    await waitFor(
      () => {
        expect(screen.getByText(new RegExp(`已把 ${beta} 加入`))).toBeTruthy()
      },
      { timeout: 8000 }
    )

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    const contacts = (list.body.contacts as Array<{ name: string }>) || []
    expect(contacts.some((c) => c.name === beta)).toBe(true)
  })

  it('AC-S05-3：重複加入提示已在小名單且不產生第二筆', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    const idA = await createAndRegister(alpha)
    const idB = await createAndRegister(beta)
    seedStores([toModuleEntry(alpha, idA), toModuleEntry(beta, idB)])

    render(
      <ContactsAssignDialog open onClose={() => {}} initialOwner={alpha} />
    )
    await clickAdd(beta)
    await waitFor(
      () => {
        expect(screen.getByText(new RegExp(`已把 ${beta}`))).toBeTruthy()
      },
      { timeout: 8000 }
    )

    await clickAdd(beta)
    await waitFor(() => {
      expect(screen.getByText(new RegExp(`${beta} 已在`))).toBeTruthy()
    })

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    const contacts = (list.body.contacts as Array<{ name: string }>) || []
    expect(contacts.filter((c) => c.name === beta)).toHaveLength(1)
  })

  it('AC-S05-4：確認移除後畫面與交握都沒有 beta，總名單仍在', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    const idA = await createAndRegister(alpha)
    const idB = await createAndRegister(beta)
    seedStores([toModuleEntry(alpha, idA), toModuleEntry(beta, idB)])

    render(
      <ContactsAssignDialog open onClose={() => {}} initialOwner={alpha} />
    )
    await clickAdd(beta)
    await waitFor(
      () => {
        expect(
          within(screen.getByTestId('contacts-assign-dropzone')).getByText(beta)
        ).toBeTruthy()
      },
      { timeout: 8000 }
    )

    const removeBtn = within(
      screen.getByTestId('contacts-assign-dropzone')
    ).getByRole('button', { name: '移除' })
    await waitFor(() => {
      expect(removeBtn).not.toBeDisabled()
    })
    fireEvent.click(removeBtn)
    const confirmBtn = await screen.findByRole('button', { name: '確定移除' })
    fireEvent.click(confirmBtn)

    await waitFor(
      () => {
        expect(
          screen.getByText(new RegExp(`已從 ${alpha} 的小清單移除 ${beta}`))
        ).toBeTruthy()
      },
      { timeout: 8000 }
    )
    expect(
      within(screen.getByTestId('contacts-assign-dropzone')).queryByText(beta)
    ).toBeNull()

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    const contacts = (list.body.contacts as Array<{ name: string }>) || []
    expect(contacts.some((c) => c.name === beta)).toBe(false)

    const mods = await hs('GET', '/api/modules')
    const entries = (mods.body.entries as Array<{ name: string }>) || []
    expect(entries.some((m) => m.name === beta)).toBe(true)
  })

  it('AC-S05-5：重新指定後有 delta 沒有 beta', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    const delta = unique('delta')
    namesToCleanup.push(alpha, beta, delta)
    const idA = await createAndRegister(alpha)
    const idB = await createAndRegister(beta)
    const idD = await createAndRegister(delta)
    seedStores([
      toModuleEntry(alpha, idA),
      toModuleEntry(beta, idB),
      toModuleEntry(delta, idD),
    ])

    render(
      <ContactsAssignDialog open onClose={() => {}} initialOwner={alpha} />
    )
    await clickAdd(beta)
    await waitFor(
      () => {
        expect(
          within(screen.getByTestId('contacts-assign-dropzone')).getByText(beta)
        ).toBeTruthy()
      },
      { timeout: 8000 }
    )

    const reassignBtn = within(
      screen.getByTestId('contacts-assign-dropzone')
    ).getByRole('button', { name: '重新指定' })
    await waitFor(() => {
      expect(reassignBtn).not.toBeDisabled()
    })
    fireEvent.click(reassignBtn)
    const pick5 = (await screen.findByLabelText('新名稱')) as HTMLSelectElement
    fireEvent.change(pick5, { target: { value: delta } })
    fireEvent.click(screen.getByRole('button', { name: '確定' }))

    await waitFor(
      () => {
        expect(
          screen.getByText(new RegExp(`已把 ${beta} 改指定為 ${delta}`))
        ).toBeTruthy()
      },
      { timeout: 8000 }
    )

    const drop = screen.getByTestId('contacts-assign-dropzone')
    expect(within(drop).getByText(delta)).toBeTruthy()
    expect(within(drop).queryByText(beta)).toBeNull()

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    const names = (
      (list.body.contacts as Array<{ name: string }>) || []
    ).map((c) => c.name)
    expect(names).toContain(delta)
    expect(names).not.toContain(beta)
  })

  it('AC-S05-6：新增失敗顯示舊名稱已移除與重試加入', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    const delta = unique('delta')
    namesToCleanup.push(alpha, beta, delta)
    const idA = await createAndRegister(alpha)
    const idB = await createAndRegister(beta)
    const idD = await createAndRegister(delta)
    seedStores([
      toModuleEntry(alpha, idA),
      toModuleEntry(beta, idB),
      toModuleEntry(delta, idD),
    ])

    render(
      <ContactsAssignDialog open onClose={() => {}} initialOwner={alpha} />
    )
    await clickAdd(beta)
    await waitFor(
      () => {
        expect(
          within(screen.getByTestId('contacts-assign-dropzone')).getByText(beta)
        ).toBeTruthy()
      },
      { timeout: 8000 }
    )

    const reassignBtn6 = within(
      screen.getByTestId('contacts-assign-dropzone')
    ).getByRole('button', { name: '重新指定' })
    await waitFor(() => {
      expect(reassignBtn6).not.toBeDisabled()
    })
    fireEvent.click(reassignBtn6)
    const pick6 = (await screen.findByLabelText('新名稱')) as HTMLSelectElement
    fireEvent.change(pick6, { target: { value: delta } })
    await hs('DELETE', `/api/names/${encodeURIComponent(delta)}`)
    const idx = namesToCleanup.indexOf(delta)
    if (idx >= 0) namesToCleanup.splice(idx, 1)

    fireEvent.click(screen.getByRole('button', { name: '確定' }))

    await waitFor(
      () => {
        expect(screen.getByText(/舊名稱已移除，新名稱還沒加入/)).toBeTruthy()
        expect(screen.getByRole('button', { name: '重試加入' })).toBeTruthy()
      },
      { timeout: 8000 }
    )
  })

  it('AC-S05-7：兩次讀取之間有真實心跳，小名單不變；關係圖無寫入路徑', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    const idA = await createAndRegister(alpha)
    const idB = await createAndRegister(beta)
    seedStores([toModuleEntry(alpha, idA), toModuleEntry(beta, idB)])

    render(
      <ContactsAssignDialog open onClose={() => {}} initialOwner={alpha} />
    )
    await clickAdd(beta)
    await waitFor(
      () => {
        expect(
          within(screen.getByTestId('contacts-assign-dropzone')).getByText(beta)
        ).toBeTruthy()
      },
      { timeout: 8000 }
    )

    const before = await hs('GET', '/api/contacts')
    const beforeJson = JSON.stringify(
      ((before.body.contacts as Array<{ owner?: string; name: string }>) || [])
        .map((c) => ({ owner: c.owner, name: c.name }))
        .sort((a, b) =>
          `${a.owner}:${a.name}`.localeCompare(`${b.owner}:${b.name}`)
        )
    )

    await hs('POST', '/api/heartbeat', {
      name: alpha,
      credential: `cred-${alpha}`,
      instance_id: idA,
    })
    await hs('POST', '/api/heartbeat', {
      name: beta,
      credential: `cred-${beta}`,
      instance_id: idB,
    })

    const graphSource = readFileSync(
      resolve(__dirname, '../graph-tab.tsx'),
      'utf8'
    )
    expect(graphSource).not.toMatch(/\baddContact\b/)
    expect(graphSource).not.toMatch(/\bremoveContact\b/)
    expect(graphSource).not.toMatch(/\/api\/contacts/)

    const after = await hs('GET', '/api/contacts')
    const afterJson = JSON.stringify(
      ((after.body.contacts as Array<{ owner?: string; name: string }>) || [])
        .map((c) => ({ owner: c.owner, name: c.name }))
        .sort((a, b) =>
          `${a.owner}:${a.name}`.localeCompare(`${b.owner}:${b.name}`)
        )
    )
    expect(afterJson).toBe(beforeJson)
  })

  it('AC-S05-8：viewer 時加入按鈕停用且不會寫入交握', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    const idA = await createAndRegister(alpha)
    const idB = await createAndRegister(beta)
    seedStores([toModuleEntry(alpha, idA), toModuleEntry(beta, idB)], 'viewer')

    render(
      <ContactsAssignDialog open onClose={() => {}} initialOwner={alpha} />
    )
    const row = await screen.findByTestId(`contacts-assign-source-${beta}`)
    const addBtn = within(row).getByRole('button', { name: '加入→' })
    expect(addBtn).toBeDisabled()

    fireEvent.click(addBtn)
    fireEvent.keyDown(row, { key: 'Enter', code: 'Enter' })
    await new Promise((r) => setTimeout(r, 500))

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    const contacts = (list.body.contacts as Array<{ name: string }>) || []
    expect(contacts.some((c) => c.name === beta)).toBe(false)
  })

  it('Panel 擋自己加自己：畫面提示且交握小名單不含自己', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    const idA = await createAndRegister(alpha)
    const idB = await createAndRegister(beta)
    seedStores([toModuleEntry(alpha, idA), toModuleEntry(beta, idB)])

    render(
      <ContactsAssignDialog open onClose={() => {}} initialOwner={alpha} />
    )
    await clickAdd(alpha)

    await waitFor(() => {
      expect(
        screen.getAllByText(/不能把自己加進自己的小名單/).length
      ).toBeGreaterThan(0)
    })

    const list = await hs(
      'GET',
      `/api/modules/${encodeURIComponent(alpha)}/contacts`
    )
    const contacts = (list.body.contacts as Array<{ name: string }>) || []
    expect(contacts.some((c) => c.name === alpha)).toBe(false)
  })

  it('B2：modules 參考更新不重設擁有者選擇與提示狀態', async () => {
    const alpha = unique('alpha')
    const beta = unique('beta')
    const delta = unique('delta')
    namesToCleanup.push(alpha, beta, delta)
    const idA = await createAndRegister(alpha)
    const idB = await createAndRegister(beta)
    const idD = await createAndRegister(delta)
    const mods = [
      toModuleEntry(alpha, idA),
      toModuleEntry(beta, idB),
      toModuleEntry(delta, idD),
    ]
    seedStores(mods)

    render(
      <ContactsAssignDialog open onClose={() => {}} initialOwner={alpha} />
    )
    await screen.findByTestId('contacts-assign-dialog')

    fireEvent.change(screen.getByLabelText('擁有者'), {
      target: { value: beta },
    })
    expect((screen.getByLabelText('擁有者') as HTMLSelectElement).value).toBe(
      beta
    )

    // owner=beta 時對 beta 按加入→ → 自己加自己提示
    await clickAdd(beta)
    await waitFor(() => {
      expect(
        screen.getAllByText(/不能把自己加進自己的小名單/).length
      ).toBeGreaterThan(0)
    })

    useHandshakeStore.getState().setModules(
      mods.map((m) => ({ ...m })),
      2
    )
    await new Promise((r) => setTimeout(r, 300))

    expect((screen.getByLabelText('擁有者') as HTMLSelectElement).value).toBe(
      beta
    )
    expect(
      screen.getAllByText(/不能把自己加進自己的小名單/).length
    ).toBeGreaterThan(0)
  })
})
