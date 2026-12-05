'use client'

import { useState, useEffect, useCallback } from 'react'
import { getKeygenApi } from '@/lib/api'
import { Token } from '@/lib/types/keygen'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { KeyRound, MoreVertical, RefreshCcw, Trash2, Copy, ShieldAlert, LogOut } from 'lucide-react'
import { toast } from 'sonner'
import { handleLoadError, handleCrudError } from '@/lib/utils/error-handling'
import { formatDateTime } from '@/lib/utils/format'
import { ConfirmDialog } from '@/components/shared/confirm-dialog'
import { TableSkeleton } from '@/components/shared/table-skeleton'
import { EmptyState } from '@/components/shared/empty-state'
import { otherSessionTokens } from '@/lib/auth/sessions'
import { useAuth } from '@/lib/auth/context'

export function TokenManagement() {
  const api = getKeygenApi()
  const { logout } = useAuth()
  const [tokens, setTokens] = useState<Token[]>([])
  const [loading, setLoading] = useState(true)
  const [newSecret, setNewSecret] = useState<string | null>(null)
  const [regenerating, setRegenerating] = useState<string | null>(null)
  const [revokeConfirmOpen, setRevokeConfirmOpen] = useState(false)
  const [pendingToken, setPendingToken] = useState<Token | null>(null)
  const [revoking, setRevoking] = useState(false)
  // This browser's session token, so it is marked and kept
  const [currentTokenId, setCurrentTokenId] = useState<string | null>(null)
  const [signOutOthersOpen, setSignOutOthersOpen] = useState(false)
  const [signingOutOthers, setSigningOutOthers] = useState(false)

  const loadTokens = useCallback(async () => {
    try {
      setLoading(true)
      const response = await api.tokens.list({ limit: 100 })
      setTokens(response.data || [])
    } catch (error: unknown) {
      handleLoadError(error, 'tokens')
    } finally {
      setLoading(false)
    }
  }, [api.tokens])

  useEffect(() => {
    loadTokens()
  }, [loadTokens])

  useEffect(() => {
    fetch('/api/auth/token')
      .then((r) => r.json())
      .then((body: { tokenId?: string | null }) => setCurrentTokenId(body.tokenId ?? null))
      .catch(() => {}) // without it, sign-out-others stays off
  }, [])

  const otherSessions = otherSessionTokens(tokens, currentTokenId)

  // Pages through every token, not just the 100 shown: an account that
  // signed in before session tokens expired can have hundreds.
  const signOutOtherSessions = async () => {
    setSigningOutOthers(true)
    try {
      const all: Token[] = []
      for (let page = 1; ; page++) {
        const res = await api.tokens.list({ page: { size: 100, number: page } })
        all.push(...(res.data || []))
        if (!res.data || res.data.length < 100) break
      }
      const targets = otherSessionTokens(all, currentTokenId)
      const results = await Promise.allSettled(targets.map((t) => api.tokens.revoke(t.id)))
      const failed = results.filter((r) => r.status === 'rejected').length
      if (failed === 0) toast.success(`Signed out ${targets.length} other session${targets.length === 1 ? '' : 's'}`)
      else toast.error(`${failed} of ${targets.length} sessions could not be signed out`)
      setSignOutOthersOpen(false)
      await loadTokens()
    } catch (error: unknown) {
      handleCrudError(error, 'delete', 'Token', { customMessage: 'Failed to sign out other sessions' })
    } finally {
      setSigningOutOthers(false)
    }
  }

  const handleRegenerate = async (token: Token) => {
    try {
      setRegenerating(token.id)
      const response = await api.tokens.regenerate(token.id)
      const secret = response.data?.attributes.token
      if (secret) {
        setNewSecret(secret)
        toast.success('Token regenerated — copy the new secret now')
      }
      await loadTokens()
    } catch (error: unknown) {
      handleCrudError(error, 'update', 'Token', { customMessage: 'Failed to regenerate token' })
    } finally {
      setRegenerating(null)
    }
  }

  const handleRevokeClick = (token: Token) => {
    setPendingToken(token)
    setRevokeConfirmOpen(true)
  }

  const confirmRevoke = async () => {
    if (!pendingToken) return
    try {
      setRevoking(true)
      await api.tokens.revoke(pendingToken.id)
      if (pendingToken.id === currentTokenId) {
        logout() // this browser's token is gone
        return
      }
      toast.success('Token revoked')
      setRevokeConfirmOpen(false)
      setPendingToken(null)
      await loadTokens()
    } catch (error: unknown) {
      handleCrudError(error, 'delete', 'Token', { customMessage: 'Failed to revoke token' })
    } finally {
      setRevoking(false)
    }
  }

  const copySecret = async () => {
    if (!newSecret) return
    await navigator.clipboard.writeText(newSecret)
    toast.success('Copied to clipboard')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-5 w-5" />
          API Tokens
        </CardTitle>
        <CardDescription>
          Account-wide tokens. Revoking one immediately stops anything still using it; regenerating
          issues a new secret and invalidates the old one. Each dashboard sign-in has its own
          &ldquo;Keygen UI Session&rdquo; token.
        </CardDescription>
        {otherSessions.length > 0 && (
          <div>
            <Button variant="outline" size="sm" onClick={() => setSignOutOthersOpen(true)}>
              <LogOut className="mr-1 h-3.5 w-3.5" />
              Sign out other sessions ({otherSessions.length}{tokens.length >= 100 ? '+' : ''})
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {newSecret && (
          <Alert>
            <ShieldAlert className="h-4 w-4" />
            <AlertTitle>Copy this token now</AlertTitle>
            <AlertDescription>
              <div className="space-y-2">
                <p className="text-xs">It will not be shown again.</p>
                <div className="flex items-center gap-2">
                  <code className="bg-muted min-w-0 flex-1 truncate rounded px-2 py-1 font-mono text-xs">
                    {newSecret}
                  </code>
                  <Button size="sm" variant="outline" onClick={copySecret}>
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </AlertDescription>
          </Alert>
        )}

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Kind</TableHead>
              <TableHead>Created</TableHead>
              <TableHead>Expires</TableHead>
              <TableHead className="w-[70px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableSkeleton rows={5} columns={5} />
            ) : tokens.length === 0 ? (
              <EmptyState
                icon={KeyRound}
                colSpan={5}
                title="No tokens found"
                description="Create a token to authenticate API requests"
              />
            ) : (
              tokens.map((token) => (
                <TableRow key={token.id}>
                  <TableCell>
                    {token.attributes.name || <span className="text-muted-foreground italic">Unnamed</span>}
                    {token.id === currentTokenId && (
                      <Badge variant="secondary" className="ml-2">This session</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{token.attributes.kind}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{formatDateTime(token.attributes.created)}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDateTime(token.attributes.expiry, 'Never')}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Actions</DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => handleRegenerate(token)}
                          // A new secret would not reach this browser's cookie
                          disabled={regenerating === token.id || token.id === currentTokenId}
                        >
                          <RefreshCcw className="mr-2 h-4 w-4" />
                          {regenerating === token.id ? 'Regenerating...' : 'Regenerate'}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive" onClick={() => handleRevokeClick(token)}>
                          <Trash2 className="mr-2 h-4 w-4" />
                          Revoke
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>

      <ConfirmDialog
        open={revokeConfirmOpen}
        onOpenChange={setRevokeConfirmOpen}
        title="Revoke this token?"
        description={
          pendingToken?.id === currentTokenId
            ? 'This is the session you are signed in with: revoking it signs you out here.'
            : pendingToken
              ? `Anything using "${pendingToken.attributes.name || 'this token'}" will stop working immediately. This cannot be undone.`
              : ''
        }
        confirmLabel="Revoke"
        destructive
        loading={revoking}
        onConfirm={confirmRevoke}
      />

      <ConfirmDialog
        open={signOutOthersOpen}
        onOpenChange={setSignOutOthersOpen}
        title="Sign out other sessions?"
        description="Revokes every dashboard sign-in token except this one: other browsers are signed out at their next request. API tokens you created are not touched."
        confirmLabel="Sign out others"
        destructive
        loading={signingOutOthers}
        onConfirm={signOutOtherSessions}
      />
    </Card>
  )
}
