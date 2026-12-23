import { auth } from '../../firebase.js'
import { WORKSPACE_API_ORIGIN } from '../../views/Coach/workspaceApi.js'

export async function backupRecipe(value) {
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error('Coach-Anmeldung erforderlich.')
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  const response = await fetch(`${local ? window.location.origin : WORKSPACE_API_ORIGIN}/api/clients/recipe-catalog`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipe: value.recipes[0], model: value.model }),
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Globales Rezept-Backup nicht bestätigt. Gericht bleibt im JSON-Entwurf.')
  const result = await response.json()
  if (typeof result.id !== 'string') throw new Error('Ungültige Katalogbestätigung.')
  return result
}
