import { SESSION_TOKEN_NAME } from '@/lib/api/client'
import type { Token } from '@/lib/types/keygen'

/** A token a dashboard sign-in created. */
export const isSessionToken = (token: Token) => token.attributes.name === SESSION_TOKEN_NAME

/**
 * Dashboard sign-in tokens other than the current one: other browsers, and
 * old sign-ins (before session tokens expired, these never did).
 * With no known current id, returns none rather than risk signing this
 * browser out.
 */
export function otherSessionTokens(tokens: Token[], currentId: string | null | undefined): Token[] {
  if (!currentId) return []
  return tokens.filter((t) => isSessionToken(t) && t.id !== currentId)
}
