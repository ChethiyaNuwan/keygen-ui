/**
 * Headers every server-side request to Keygen needs when the dashboard talks
 * to `keygen-web` directly over the compose network (KEYGEN_INTERNAL_HOST
 * set). Rails' host authorization blocks a request whose Host is the bare
 * service name ("Blocked hosts: keygen-web:3000", answered with 403), and
 * force_ssl redirects plain HTTP; presenting the public host over "https"
 * is what a real request through the public domain looks like.
 *
 * Every server route that calls Keygen must use this - the session check
 * (/api/auth/me) once did not, so each page load got a 403 and signed the
 * user out, while the API proxy worked.
 */
export function internalHostHeaders(
  internalHost: string | undefined = process.env.KEYGEN_INTERNAL_HOST,
): Record<string, string> {
  if (!internalHost) return {}
  return { Host: internalHost, 'X-Forwarded-Proto': 'https' }
}
