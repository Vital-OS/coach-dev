// C-Suite-Auftrag aus der Cloud-Oberfläche: Browser des Owners → coach-api über das Tailnet.
// Das Tailnet ist die Anmeldung, es gibt keinen Token. Der Laptop führt den Lauf aus; hier
// wird nur gestartet und der Entwurf angezeigt. Freigabe und Ablage bleiben lokal.
export const API = 'https://ideapad.tail7a15d6.ts.net:8443'
export const ROLES = [
  ['coo', 'COO · Delivery'],
  ['cmo', 'CMO · Content'],
  ['cso', 'CSO · Sales'],
  ['cpo', 'CPO · Angebot'],
  ['cto', 'CTO · Werkstatt'],
  ['cfo', 'CFO · Finanzen'],
]
const FINISHED = new Set(['pending_approval', 'approved', 'completed', 'failed'])
const STATUS = {
  queued: 'In der Warteschlange …',
  running: 'Läuft auf dem Laptop …',
  pending_approval: 'Entwurf fertig, wartet auf Freigabe (lokal).',
  approved: 'Freigegeben.',
  completed: 'Abgeschlossen.',
  failed: 'Fehlgeschlagen.',
}

export class RunError extends Error {}

async function fail(response) {
  let detail = ''
  try {
    detail = (await response.json()).detail || ''
  } catch {
    // Antwort ohne JSON
  }
  throw new RunError(detail || `coach-api antwortet mit ${response.status}.`)
}

async function call(fetchImpl, url, options) {
  let response
  try {
    response = await fetchImpl(url, options)
  } catch {
    throw new RunError('coach-api nicht erreichbar. Tailscale auf diesem Gerät und Laptop prüfen.')
  }
  if (!response.ok) await fail(response)
  return response.json()
}

export async function loadEngines({ fetchImpl = fetch, api = API } = {}) {
  const data = await call(fetchImpl, `${api}/api/csuite/engines`)
  return (data.engines || []).filter((engine) => engine.available).map((engine) => engine.id)
}

export function startRun({ fetchImpl = fetch, api = API, workspaceId, engine, message }) {
  if (!message || !message.trim()) throw new RunError('Bitte einen Auftrag eingeben.')
  return call(fetchImpl, `${api}/api/csuite/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ workspaceId, engine, message: message.trim() }),
  })
}

export async function waitRun(
  id,
  {
    fetchImpl = fetch,
    api = API,
    sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
    onUpdate = () => {},
    intervalMs = 3000,
    timeoutMs = 300000,
  } = {},
) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const run = await call(fetchImpl, `${api}/api/csuite/runs/${encodeURIComponent(id)}`)
    onUpdate(run)
    if (FINISHED.has(run.status)) return run
    if (Date.now() >= deadline) throw new RunError('Der Lauf dauert zu lange. Status später lokal prüfen.')
    await sleep(intervalMs)
  }
}

export function statusText(run) {
  if (run.status === 'failed') return `${STATUS.failed} ${run.error || ''}`.trim()
  return STATUS[run.status] || run.status
}

// DOM-Anbindung des Formulars in coach-centre.html. Nur Textknoten, nie innerHTML.
export async function mount(root, deps = {}) {
  const role = root.querySelector('[data-csuite-role]')
  const engine = root.querySelector('[data-csuite-engine]')
  const message = root.querySelector('[data-csuite-message]')
  const button = root.querySelector('[data-csuite-start]')
  const status = root.querySelector('[data-csuite-status]')
  const result = root.querySelector('[data-csuite-result]')
  for (const [id, label] of ROLES) role.append(new Option(label, id))
  const say = (text) => {
    status.textContent = text
  }
  button.disabled = true
  try {
    const engines = await loadEngines(deps)
    for (const id of engines) engine.append(new Option(id, id))
    if (!engines.length) throw new RunError('Auf dem Laptop ist keine Engine verfügbar.')
    button.disabled = false
  } catch (error) {
    say(error.message)
    return
  }
  button.addEventListener('click', async () => {
    button.disabled = true
    result.textContent = ''
    try {
      say('Wird gestartet …')
      const started = await startRun({ ...deps, workspaceId: role.value, engine: engine.value, message: message.value })
      const run = await waitRun(started.id, { ...deps, onUpdate: (item) => say(statusText(item)) })
      result.textContent = run.preview || ''
      say(statusText(run))
    } catch (error) {
      say(error.message)
    } finally {
      button.disabled = false
    }
  })
}
