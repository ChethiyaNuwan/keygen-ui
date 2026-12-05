import { describe, expect, it } from 'vitest'
import type { Token } from '@/lib/types/keygen'
import { otherSessionTokens } from './sessions'

const tok = (id: string, name?: string) =>
  ({ id, type: 'tokens', attributes: { kind: 'admin-token', name, created: '' } }) as unknown as Token

describe('otherSessionTokens', () => {
  const tokens = [tok('me', 'Keygen UI Session'), tok('old', 'Keygen UI Session'), tok('ci', 'CI deploy'), tok('anon')]

  it('picks dashboard sessions except this one, leaving other tokens alone', () => {
    expect(otherSessionTokens(tokens, 'me').map((t) => t.id)).toEqual(['old'])
  })

  it('picks nothing when this session is unknown', () => {
    expect(otherSessionTokens(tokens, null)).toEqual([])
  })
})
