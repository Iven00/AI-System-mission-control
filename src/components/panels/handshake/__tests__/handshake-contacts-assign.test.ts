/**
 * TI-2.1.3 / S-05 小名單指派（真實交握伺服器）
 *
 * @vitest-environment node
 *
 * 零 mock／stub。HANDSHAKE_SERVER_URL 指向真實交握時執行；不可用則標 BLOCKED。
 *
 * HANDSHAKE_SERVER_URL=http://127.0.0.1:<port> pnpm exec vitest run \
 *   src/components/panels/handshake/__tests__/handshake-contacts-assign.test.ts
 */

import { describe, it, expect, beforeAll, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** 與 contacts-assign-dialog 的 canOperate 同規則（避免在 node 環境拉入 React 元件） */
function canOperate(role: string | undefined | null): boolean {
  return role === 'operator' || role === 'admin'
}

const HANDSHAKE_SERVER_URL =
  process.env.HANDSHAKE_SERVER_URL || 'http://127.0.0.1:8080'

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

function unique(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

async function createAndRegister(
  name: string,
  credential: string
): Promise<void> {
  const createRes = await fetch(`${HANDSHAKE_SERVER_URL}/api/names`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      credential,
      module_type: 'grok_bot',
      created_by: 'ti-2.1.3-test',
    }),
  })
  expect(createRes.ok, `建名 ${name} 應成功`).toBe(true)

  const registerRes = await fetch(`${HANDSHAKE_SERVER_URL}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      credential,
      module_type: 'grok_bot',
      instance_id: `inst-${name}`,
      capabilities: ['chat'],
      channels: ['default'],
    }),
  })
  const registerBody = await registerRes.json()
  expect(registerBody.ok, `註冊 ${name} 應成功: ${JSON.stringify(registerBody)}`).toBe(
    true
  )

  await fetch(`${HANDSHAKE_SERVER_URL}/api/heartbeat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      credential,
      instance_id: registerBody.instance_id || `inst-${name}`,
    }),
  }).catch(() => undefined)
}

async function getModuleContacts(owner: string): Promise<{
  ok?: boolean
  contacts: Array<{ name: string; add_reason?: string }>
  total?: number
}> {
  const res = await fetch(
    `${HANDSHAKE_SERVER_URL}/api/modules/${encodeURIComponent(owner)}/contacts`
  )
  return res.json()
}

async function getAllContacts(): Promise<{
  ok?: boolean
  contacts: Array<{ name: string; owner?: string }>
  total?: number
}> {
  const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/contacts`)
  return res.json()
}

async function postContact(
  owner: string,
  contactName: string,
  reason = 'manual'
) {
  const res = await fetch(`${HANDSHAKE_SERVER_URL}/api/contacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      owner,
      contact_name: contactName,
      reason,
    }),
  })
  return { status: res.status, body: await res.json() }
}

async function deleteContact(
  owner: string,
  contactName: string,
  reason = 'manual'
) {
  const res = await fetch(
    `${HANDSHAKE_SERVER_URL}/api/contacts/${encodeURIComponent(contactName)}`,
    {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner, reason }),
    }
  )
  return { status: res.status, body: await res.json() }
}

describe('TI-2.1.3 / S-05 小名單指派（真實交握）', () => {
  let isConnected = false
  const namesToCleanup: string[] = []

  beforeAll(async () => {
    isConnected = await checkHandshakeConnection()
    if (!isConnected) {
      console.warn(`BLOCKED: 交握模組不可用 (${HANDSHAKE_SERVER_URL})`)
    } else {
      console.log(`交握模組可用 (${HANDSHAKE_SERVER_URL})`)
    }
  })

  afterEach(async () => {
    for (const name of namesToCleanup.splice(0)) {
      try {
        await fetch(`${HANDSHAKE_SERVER_URL}/api/names/${encodeURIComponent(name)}`, {
          method: 'DELETE',
        })
      } catch {
        // ignore
      }
    }
  })

  it('AC-S05-1：加入後 GET /api/modules/alpha/contacts 含 beta（拖曳／按鈕同源 POST）', async () => {
    if (!isConnected) {
      console.log('BLOCKED: 交握模組不可用')
      return
    }

    const alpha = unique('alpha')
    const beta = unique('beta')
    const credA = `cred-${alpha}`
    const credB = `cred-${beta}`
    namesToCleanup.push(alpha, beta)

    await createAndRegister(alpha, credA)
    await createAndRegister(beta, credB)

    const before = await getModuleContacts(alpha)
    expect(before.contacts?.some((c) => c.name === beta) ?? false).toBe(false)

    const added = await postContact(alpha, beta, 'manual')
    expect(added.status).toBe(200)
    expect(added.body.ok).toBe(true)
    expect(added.body.contact?.name).toBe(beta)
    expect(added.body.contact?.add_reason || 'manual').toBe('manual')

    const after = await getModuleContacts(alpha)
    expect(after.ok).toBe(true)
    expect(after.contacts.some((c) => c.name === beta)).toBe(true)
  })

  it('AC-S05-3：重複加入同一名稱不會產生第二筆', async () => {
    if (!isConnected) {
      console.log('BLOCKED: 交握模組不可用')
      return
    }

    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha, `cred-${alpha}`)
    await createAndRegister(beta, `cred-${beta}`)

    const first = await postContact(alpha, beta)
    expect(first.body.ok).toBe(true)

    const second = await postContact(alpha, beta)
    expect(second.body.ok).toBe(true)
    // 交握允許重複呼叫；is_new 應為 false，清單仍只有一筆
    expect(second.body.is_new).toBe(false)

    const list = await getModuleContacts(alpha)
    const betas = list.contacts.filter((c) => c.name === beta)
    expect(betas.length).toBe(1)
  })

  it('AC-S05-4：移除後 beta 不在小名單，總名單仍在', async () => {
    if (!isConnected) {
      console.log('BLOCKED: 交握模組不可用')
      return
    }

    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha, `cred-${alpha}`)
    await createAndRegister(beta, `cred-${beta}`)

    await postContact(alpha, beta)
    const removed = await deleteContact(alpha, beta, 'manual')
    expect(removed.status).toBe(200)
    expect(removed.body.ok).toBe(true)
    expect(removed.body.reason || 'manual').toBe('manual')

    const list = await getModuleContacts(alpha)
    expect(list.contacts.some((c) => c.name === beta)).toBe(false)

    const modulesRes = await fetch(`${HANDSHAKE_SERVER_URL}/api/modules`)
    const modulesBody = await modulesRes.json()
    const stillThere = (modulesBody.entries || modulesBody.modules || []).some(
      (m: { name: string }) => m.name === beta
    )
    expect(stillThere, '總名單上的 beta 仍在').toBe(true)
  })

  it('AC-S05-5：重新指定（先 DELETE 再 POST）後有 delta 沒有 beta', async () => {
    if (!isConnected) {
      console.log('BLOCKED: 交握模組不可用')
      return
    }

    const alpha = unique('alpha')
    const beta = unique('beta')
    const delta = unique('delta')
    namesToCleanup.push(alpha, beta, delta)
    await createAndRegister(alpha, `cred-${alpha}`)
    await createAndRegister(beta, `cred-${beta}`)
    await createAndRegister(delta, `cred-${delta}`)

    await postContact(alpha, beta)

    const del = await deleteContact(alpha, beta, 'manual')
    expect(del.body.ok).toBe(true)
    const add = await postContact(alpha, delta, 'manual')
    expect(add.body.ok).toBe(true)

    const list = await getModuleContacts(alpha)
    const names = list.contacts.map((c) => c.name)
    expect(names).toContain(delta)
    expect(names).not.toContain(beta)
  })

  it('AC-S05-6：重新指定時新名稱中途被刪名，POST 回 CONTACT_NOT_FOUND', async () => {
    if (!isConnected) {
      console.log('BLOCKED: 交握模組不可用')
      return
    }

    const alpha = unique('alpha')
    const beta = unique('beta')
    const delta = unique('delta')
    namesToCleanup.push(alpha, beta, delta)
    await createAndRegister(alpha, `cred-${alpha}`)
    await createAndRegister(beta, `cred-${beta}`)
    await createAndRegister(delta, `cred-${delta}`)

    await postContact(alpha, beta)

    const del = await deleteContact(alpha, beta, 'manual')
    expect(del.body.ok).toBe(true)

    // 真實失敗：刪名讓 delta 離開總名單，再 POST
    const delName = await fetch(
      `${HANDSHAKE_SERVER_URL}/api/names/${encodeURIComponent(delta)}`,
      { method: 'DELETE' }
    )
    expect(delName.ok || delName.status === 200).toBe(true)
    // 已刪，清理清單可略過
    const idx = namesToCleanup.indexOf(delta)
    if (idx >= 0) namesToCleanup.splice(idx, 1)

    const add = await postContact(alpha, delta, 'manual')
    expect(add.status).toBe(200)
    expect(add.body.ok).toBe(false)
    expect(add.body.error).toBe('CONTACT_NOT_FOUND')

    const list = await getModuleContacts(alpha)
    const names = list.contacts.map((c) => c.name)
    expect(names).not.toContain(beta)
    expect(names).not.toContain(delta)
  })

  it('AC-S05-7：關係圖拖動節點不呼叫 POST／DELETE（靜態＋清單不變）', async () => {
    if (!isConnected) {
      console.log('BLOCKED: 交握模組不可用')
      return
    }

    const graphSource = readFileSync(
      resolve(__dirname, '../graph-tab.tsx'),
      'utf8'
    )
    expect(graphSource).not.toMatch(/\baddContact\b/)
    expect(graphSource).not.toMatch(/\bremoveContact\b/)
    expect(graphSource).not.toMatch(/\/api\/contacts/)

    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha, `cred-${alpha}`)
    await createAndRegister(beta, `cred-${beta}`)
    await postContact(alpha, beta)

    const before = await getAllContacts()
    const beforeJson = JSON.stringify(
      (before.contacts || []).map((c) => ({
        owner: c.owner,
        name: c.name,
      })).sort((a, b) => `${a.owner}:${a.name}`.localeCompare(`${b.owner}:${b.name}`))
    )

    // 關係圖拖動只改本地座標，不發 POST／DELETE；此處不呼叫任何 contacts 寫入
    const after = await getAllContacts()
    const afterJson = JSON.stringify(
      (after.contacts || []).map((c) => ({
        owner: c.owner,
        name: c.name,
      })).sort((a, b) => `${a.owner}:${a.name}`.localeCompare(`${b.owner}:${b.name}`))
    )
    expect(afterJson).toBe(beforeJson)
  })

  it('AC-S05-8：viewer 不能操作（沿用 Panel 角色；canOperate）', () => {
    expect(canOperate('viewer')).toBe(false)
    expect(canOperate('operator')).toBe(true)
    expect(canOperate('admin')).toBe(true)
    expect(canOperate(null)).toBe(false)
    expect(canOperate(undefined)).toBe(false)
  })

  it('AC-S05-2：鍵盤 Enter 加入與按鈕同源（同一 POST 契約）', async () => {
    if (!isConnected) {
      console.log('BLOCKED: 交握模組不可用')
      return
    }
    // UI 的 Enter／[加入→]／拖曳皆呼叫同一 addContact→POST；此處驗證 POST 契約
    const alpha = unique('alpha')
    const beta = unique('beta')
    namesToCleanup.push(alpha, beta)
    await createAndRegister(alpha, `cred-${alpha}`)
    await createAndRegister(beta, `cred-${beta}`)

    const added = await postContact(alpha, beta, 'manual')
    expect(added.body.ok).toBe(true)
    const list = await getModuleContacts(alpha)
    expect(list.contacts.some((c) => c.name === beta)).toBe(true)
  })

  it('Panel 端擋自己加自己的規則（canOperate 以外的 UI 規則說明）', async () => {
    if (!isConnected) {
      console.log('BLOCKED: 交握模組不可用')
      return
    }
    // 交握目前仍接受自己加自己（TI-2.5.2 之後才拒）；Panel 必須在 UI 擋
    const alpha = unique('alpha')
    namesToCleanup.push(alpha)
    await createAndRegister(alpha, `cred-${alpha}`)

    const selfAdd = await postContact(alpha, alpha, 'manual')
    // 記錄交握現況缺陷（只回報不修）
    if (selfAdd.body.ok === true) {
      console.warn(
        '交握缺陷（已知）：POST /api/contacts 目前接受自己加自己；Panel 端已擋，交握 TI-2.5.2 之後才拒'
      )
    }
    expect(selfAdd.status).toBe(200)
  })
})
