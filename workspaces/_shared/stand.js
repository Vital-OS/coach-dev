/** Workspace stand: job, CRM file, Linear issue. Reads Supabase with the coach session.
 * The publishable key matches src/lib/supabase/config.js. It is public; RLS decides access.
 * This file is served from /workspaces and cannot import /src. */
const supabaseConfig = {
  url: 'https://flujtgatnpqhfgxfdzxx.supabase.co',
  publishableKey: 'sb_publishable_SF1nvfQ0BUHeEQURw3Fb8Q_6Y78lNVr',
}

const ROLES = ['coo', 'cmo', 'cso', 'cpo', 'cto', 'cfo']
const SESSION_KEY = 'vos.supabase.session'

function session() {
  try {
    const raw = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')
    if (!raw?.access_token) return null
    if (raw.expires_at && raw.expires_at * 1000 < Date.now()) return null
    return raw
  } catch {
    return null
  }
}

async function rest(path, token) {
  const res = await fetch(`${supabaseConfig.url}/rest/v1/${path}`, {
    headers: {
      apikey: supabaseConfig.publishableKey,
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Supabase ${res.status}`)
  return res.json()
}

export function jobFromRow(row) {
  return {
    id: row.id,
    workspaceId: row.role,
    status: row.status,
    title: row.title || '',
    revision: row.revision || 0,
    preview: row.preview || '',
    updatedAt: row.updated_at,
    createdAt: row.updated_at,
    error: null,
    events: [],
    context: {},
  }
}

export async function readSupabaseRuns(role) {
  const current = session()
  if (!current || !ROLES.includes(role)) return null
  const rows = await rest(
    `csuite_runs?role=eq.${role}&select=id,role,status,title,revision,preview,updated_at&order=updated_at.desc`,
    current.access_token,
  )
  return rows.map(jobFromRow)
}

export async function loadStand(role) {
  const current = session()
  const stand = { role, source: 'none', signedIn: Boolean(current), runs: [], issues: [], clients: [] }
  if (current) {
    const [runs, issues, clients, notes] = await Promise.all([
      rest(`csuite_runs?role=eq.${role}&select=id,role,status,title,revision,preview,updated_at&order=updated_at.desc`, current.access_token),
      rest(`workspace_issues?role=eq.${role}&select=identifier,title,url,state,updated_at&order=updated_at.desc`, current.access_token),
      rest('crm_clients?select=id,full_name,status&order=updated_at.desc&limit=12', current.access_token),
      role === 'coo'
        ? rest('crm_notes?kind=eq.session&select=body,occurred_at,client_id&order=occurred_at.desc&limit=1', current.access_token)
        : Promise.resolve([]),
    ])
    stand.runs = runs.map(jobFromRow)
    stand.issues = issues
    stand.clients = clients
    const latest = notes[0]
    stand.session = latest
      ? { body: latest.body, name: clients.find((row) => row.id === latest.client_id)?.full_name || '' }
      : null
    stand.source = 'supabase'
  }
  try {
    const res = await fetch(`/api/csuite/runs?workspaceId=${encodeURIComponent(role)}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data?.runs)) {
        stand.runs = data.runs
        stand.source = 'coach'
      }
    }
  } catch {
    /* The laptop queue is optional. Supabase keeps the last published stand. */
  }
  return stand
}

function text(parent, value) {
  parent.append(document.createTextNode(value))
  return parent
}

function render(root, stand) {
  root.replaceChildren()
  const title = document.createElement('strong')
  text(title, `Stand · ${stand.role.toUpperCase()}`)
  root.append(title)
  const source = document.createElement('p')
  const sourceLabel = stand.source === 'coach'
    ? 'Aufträge aus der laufenden Coach-Runtime. Akte und Issues aus Supabase.'
    : stand.signedIn
      ? 'Auftrag, Akte und Issue aus Supabase. Die Runtime auf dem Laptop ist nicht verbunden.'
      : 'Supabase-Anmeldung fehlt. Dieselbe Anmeldung wie bei den Klientenakten.'
  text(source, sourceLabel)
  root.append(source)
  if (!stand.signedIn) {
    const link = document.createElement('a')
    link.href = '/coach/crm.html'
    text(link, 'Klientenakten öffnen')
    root.append(link)
    return
  }
  const jobs = document.createElement('p')
  text(jobs, stand.runs.length ? `Aufträge: ${stand.runs.map((row) => row.title || row.status).slice(0, 3).join(' · ')}` : 'Keine Aufträge in diesem Stand.')
  root.append(jobs)
  const files = document.createElement('p')
  text(files, stand.clients.length
    ? `Akten: ${stand.clients.map((row) => `${row.full_name || 'Ohne Namen'} (${row.status || 'offen'})`).join(' · ')}`
    : 'Keine Akten in Supabase.')
  root.append(files)
  if (stand.session?.body) {
    const spoken = document.createElement('p')
    const who = stand.session.name ? `${stand.session.name}: ` : ''
    text(spoken, `Letzte Session. ${who}${String(stand.session.body).slice(0, 180)}`)
    root.append(spoken)
  }
  const issues = document.createElement('div')
  if (!stand.issues.length) text(issues, 'Keine Linear-Issues mit dieser Rolle im Text.')
  else {
    text(issues, 'Issues: ')
    stand.issues.slice(0, 6).forEach((issue, index) => {
      if (index) text(issues, ' · ')
      const link = document.createElement('a')
      link.href = issue.url
      link.target = '_blank'
      link.rel = 'noreferrer'
      text(link, `${issue.identifier} ${issue.title}`)
      issues.append(link)
    })
  }
  root.append(issues)
}

export function mountWorkspaceStand(role) {
  if (!ROLES.includes(role) || document.getElementById('workspace-stand')) return
  const style = document.createElement('style')
  style.textContent = '#workspace-stand{position:fixed;top:0;left:0;right:0;z-index:40;padding:14px 32px;border-bottom:1px solid #2c3c54;background:#101a2a;color:#e2e8f0;font:14px/1.45 Inter,ui-sans-serif,system-ui,sans-serif}#workspace-stand p{margin:6px 0;color:#a5b4ca}#workspace-stand a{color:#93c5fd}@media(max-width:680px){#workspace-stand{padding:12px 16px}}'
  document.head.append(style)
  const root = document.createElement('section')
  root.id = 'workspace-stand'
  root.setAttribute('aria-label', 'Arbeitsstand')
  document.body.prepend(root)
  let aligned = false
  const fit = () => {
    const height = `${root.offsetHeight}px`
    document.body.style.paddingTop = height
    document.documentElement.style.scrollPaddingTop = height
  }
  const paint = async () => {
    try {
      render(root, await loadStand(role))
    } catch (error) {
      root.replaceChildren()
      text(root, error.message || 'Stand nicht lesbar.')
    }
    fit()
    if (!aligned) {
      aligned = true
      const active = document.activeElement
      if (active && active !== document.body) active.scrollIntoView({ block: 'nearest' })
      const barBottom = root.getBoundingClientRect().bottom
      const covered = [...document.body.querySelectorAll('h1,h2,h3,button,textarea,input')]
        .filter((el) => !root.contains(el))
        .map((el) => el.getBoundingClientRect())
        .find((box) => box.top < barBottom - 4 && box.bottom > barBottom)
      if (covered) window.scrollBy(0, covered.top - barBottom - 8)
    }
  }
  paint()
  const timer = setInterval(() => { if (!document.hidden) paint() }, 20000)
  window.addEventListener('pagehide', () => clearInterval(timer), { once: true })
}
