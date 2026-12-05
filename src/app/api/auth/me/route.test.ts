import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn()
vi.mock('node-fetch', () => ({ default: (...args: unknown[]) => fetchMock(...args) }))
const cookie = { value: 'session-token' as string | undefined }
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (cookie.value ? { value: cookie.value } : undefined) }),
}))

const env = { ...process.env }
beforeEach(() => {
  process.env.NEXT_PUBLIC_KEYGEN_API_URL = 'http://keygen-web:3000/v1'
  cookie.value = 'session-token'
  fetchMock.mockReset()
  fetchMock.mockResolvedValue({ status: 200, text: async () => '{"data":{"id":"u1"}}' })
  vi.resetModules()
})
afterEach(() => {
  process.env = { ...env }
})

describe('GET /api/auth/me', () => {
  it('reaches keygen-web as the public host over https when KEYGEN_INTERNAL_HOST is set', async () => {
    process.env.KEYGEN_INTERNAL_HOST = 'license.example.com'
    const { GET } = await import('./route')
    const res = await GET()
    expect(res.status).toBe(200)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('http://keygen-web:3000/v1/me')
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer session-token',
      Host: 'license.example.com',
      'X-Forwarded-Proto': 'https',
    })
    expect(init.redirect).toBe('manual')
  })

  it('sends no host override for a public Keygen URL', async () => {
    delete process.env.KEYGEN_INTERNAL_HOST
    const { GET } = await import('./route')
    await GET()
    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty('Host')
  })

  it('without a session cookie it answers 401 and never calls Keygen', async () => {
    cookie.value = undefined
    const { GET } = await import('./route')
    expect((await GET()).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
