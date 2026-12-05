import { describe, expect, it } from 'vitest'
import { internalHostHeaders } from './keygen-upstream'

describe('internalHostHeaders', () => {
  it('presents the public host over https when talking to keygen-web directly', () => {
    expect(internalHostHeaders('license.example.com')).toEqual({ Host: 'license.example.com', 'X-Forwarded-Proto': 'https' })
  })

  it('adds nothing for a deployment that uses the public URL', () => {
    expect(internalHostHeaders(undefined)).toEqual({})
    expect(internalHostHeaders('')).toEqual({})
  })
})
