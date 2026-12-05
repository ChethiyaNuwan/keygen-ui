import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import nodeFetch from 'node-fetch'
import { internalHostHeaders } from '@/lib/server/keygen-upstream'

// Server-side /me endpoint that reads the token from the httpOnly cookie
// and proxies the request to the Keygen API, so the token never touches the client.
//
// Uses node-fetch with the same internal-host headers as the API proxy
// (src/app/api/keygen/[...path]/route.ts): Node's built-in fetch does not let
// a Host header through, and without it keygen-web answers 403, which the
// auth context reads as "signed out" on every page load.
export async function GET() {
  const cookieStore = await cookies()
  const token = cookieStore.get('keygen_session')?.value

  if (!token) {
    return NextResponse.json(
      { error: 'Not authenticated' },
      { status: 401 }
    )
  }

  const apiUrl = process.env.NEXT_PUBLIC_KEYGEN_API_URL
  if (!apiUrl) {
    return NextResponse.json(
      { error: 'API not configured' },
      { status: 500 }
    )
  }

  try {
    const response = await nodeFetch(`${apiUrl}/me`, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/vnd.api+json',
        ...internalHostHeaders(),
      },
      redirect: 'manual',
    })

    const data = await response.text()
    return new NextResponse(data, {
      status: response.status,
      headers: { 'Content-Type': 'application/vnd.api+json' },
    })
  } catch {
    return NextResponse.json(
      { error: 'Failed to reach API' },
      { status: 502 }
    )
  }
}
