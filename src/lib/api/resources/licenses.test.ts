import { afterEach, describe, expect, it, vi } from 'vitest'
import { KeygenClient } from '../client'
import { LicenseResource } from './licenses'

afterEach(() => vi.unstubAllGlobals())

const listUrl = async (filters: Parameters<LicenseResource['list']>[0]) => {
  const f = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [] }), headers: new Headers() })
  vi.stubGlobal('fetch', f)
  const client = new KeygenClient({ apiUrl: 'https://kg.test/v1', accountId: '', singleplayer: true, token: 't' })
  await new LicenseResource(client).list(filters)
  return decodeURIComponent(new URL(f.mock.calls[0][0]).search)
}

describe('LicenseResource.list filters', () => {
  it('sends owner, expiry window, expired and order the way Keygen reads them', async () => {
    const q = await listUrl({ owner: 'u1', expiresWithin: '30d', expired: false, order: 'asc', page: { size: 25, number: 1 } })
    expect(q).toContain('owner=u1')
    expect(q).toContain('expires[within]=30d')
    expect(q).toContain('expired=false')
    expect(q).toContain('order=asc')
  })

  it('leaves out filters that are not set', async () => {
    const q = await listUrl({ page: { size: 25, number: 1 } })
    expect(q).not.toMatch(/owner|expires|expired|order=/)
  })
})
