import { WORKSPACE_API_ORIGIN } from './workspaceApi.js'

const PROBE_TIMEOUT_MS = 4000

// Antwortet nur, wenn coach-api den Tailnet-Login eingeschaltet hat und diese Anfrage aus dem Tailnet
// des Owners kommt. Alles andere (kein Tailnet, Funktion aus, Netzfehler) heißt: Knopf nicht zeigen.
export async function tailnetLoginAvailable({ origin = WORKSPACE_API_ORIGIN, fetcher = fetch, signal } = {}) {
  try {
    const response = await fetcher(`${origin}/api/tailnet-login/status`, {
      cache: 'no-store',
      signal: signal ?? AbortSignal.timeout(PROBE_TIMEOUT_MS),
    })
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return false
    return (await response.json())?.available === true
  } catch {
    return false
  }
}

export async function fetchTailnetCustomToken({ origin = WORKSPACE_API_ORIGIN, fetcher = fetch } = {}) {
  const response = await fetcher(`${origin}/api/tailnet-login/token`, {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS * 2),
  })
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Tailnet-Anmeldung nicht verfügbar.')
  }
  const { token } = await response.json()
  if (typeof token !== 'string' || !token) throw new Error('Tailnet-Anmeldung lieferte kein Token.')
  return token
}
