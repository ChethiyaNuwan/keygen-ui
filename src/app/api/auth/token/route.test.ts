import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const fetchMock = vi.fn()
vi.mock('node-fetch', () => ({ default: (...args: unknown[]) => fetchMock(...args) }))
const jar: Record<string, string | undefined> = {}
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (jar[name] ? { value: jar[name] } : undefined) }),
}))

const cookieSet = (res: Response, name: string) =>
  res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))

beforeEach(() => {
  for (const k of Object.keys(jar)) delete jar[k]
  fetchMock.mockReset()
  fetchMock.mockResolvedValue({ status: 204 })
  process.env.NEXT_PUBLIC_KEYGEN_API_URL = 'http://keygen-web:3000/v1'
  process.env.KEYGEN_INTERNAL_HOST = 'license.example.com'
  process.env.NEXT_PUBLIC_KEYGEN_SINGLEPLAYER = 'true'
  delete process.env.NEXT_PUBLIC_KEYGEN_ACCOUNT_ID
  vi.resetModules()
})

describe('GET /api/auth/token', () => {
  it('says a session exists and gives its token id, never the token', async () => {
    jar.keygen_session = 'admin-abc'
    jar.keygen_session_id = 'tok-1'
    const { GET } = await import('./route')
    const body = await (await GET()).json()
    expect(body).toEqual({ hasToken: true, tokenId: 'tok-1' })
    expect(JSON.stringify(body)).not.toContain('admin-abc')
  })

  it('gives no id without a session', async () => {
    jar.keygen_session_id = 'tok-1'
    const { GET } = await import('./route')
    expect(await (await GET()).json()).toEqual({ hasToken: false, tokenId: null })
  })
})

describe('POST /api/auth/token', () => {
  it('keeps the token and its id in 7-day httpOnly cookies', async () => {
    const { POST } = await import('./route')
    const res = await POST(new NextRequest('http://ui.test/api/auth/token', { method: 'POST', body: JSON.stringify({ token: 'admin-abc', tokenId: 'tok-1' }) }))
    expect(cookieSet(res, 'keygen_session')).toMatch(/^keygen_session=admin-abc;.*Max-Age=604800.*HttpOnly/i)
    expect(cookieSet(res, 'keygen_session_id')).toMatch(/^keygen_session_id=tok-1;.*HttpOnly/i)
  })
})

describe('DELETE /api/auth/token (sign out)', () => {
  it('revokes the session token at Keygen, then clears both cookies', async () => {
    jar.keygen_session = 'admin-abc'
    jar.keygen_session_id = 'tok-1'
    const { DELETE } = await import('./route')
    const res = await DELETE()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('http://keygen-web:3000/v1/tokens/tok-1')
    expect(init).toMatchObject({ method: 'DELETE', headers: { Authorization: 'Bearer admin-abc', Host: 'license.example.com', 'X-Forwarded-Proto': 'https' } })
    expect(cookieSet(res, 'keygen_session')).toMatch(/Max-Age=0/)
    expect(cookieSet(res, 'keygen_session_id')).toMatch(/Max-Age=0/)
  })

  it('revokes under the account in multiplayer mode', async () => {
    process.env.NEXT_PUBLIC_KEYGEN_SINGLEPLAYER = 'false'
    process.env.NEXT_PUBLIC_KEYGEN_ACCOUNT_ID = 'acct-1'
    jar.keygen_session = 'admin-abc'
    jar.keygen_session_id = 'tok-1'
    const { DELETE } = await import('./route')
    await DELETE()
    expect(fetchMock.mock.calls[0][0]).toBe('http://keygen-web:3000/v1/accounts/acct-1/tokens/tok-1')
  })

  it('still signs out when Keygen cannot be reached', async () => {
    jar.keygen_session = 'admin-abc'
    jar.keygen_session_id = 'tok-1'
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'))
    const { DELETE } = await import('./route')
    const res = await DELETE()
    expect(res.status).toBe(200)
    expect(cookieSet(res, 'keygen_session')).toMatch(/Max-Age=0/)
  })

  it('a session from before token ids were kept is just cleared', async () => {
    jar.keygen_session = 'admin-abc'
    const { DELETE } = await import('./route')
    await DELETE()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
