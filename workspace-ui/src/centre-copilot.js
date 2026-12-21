// Dieselbe Spalte wie in der Zentrale, hier neben dem Coach Centre.
const ENDPOINT = 'https://ideapad.tail7a15d6.ts.net:8443/api/copilot/chat'
const DEBUG = '[vos-copilot]'

function debug(...args) {
  try {
    console.info(DEBUG, ...args)
  } catch {
    /* ignore */
  }
}

export function excerptFromHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 6000)
}

export function excerptFromRoot(root) {
  if (!root) return ''
  const clone = root.cloneNode(true)
  const live = [...root.querySelectorAll('textarea, input')].filter((field) => !field.closest('[hidden]'))
  clone.querySelectorAll('[hidden]').forEach((node) => node.remove())
  const copied = clone.querySelectorAll('textarea, input')
  live.forEach((field, index) => {
    const target = copied[index]
    if (!target || field.type === 'password' || field.type === 'hidden') return
    target.textContent = field.value || ''
  })
  return excerptFromHtml(clone.innerHTML)
}

export function turnsForRequest(turns) {
  return turns
    .filter((row) => row && row.kind !== 'status' && typeof row.text === 'string')
    .slice(-6)
    .map((row) => ({ role: row.role, text: row.text }))
}

function readJson(store, key, fallback) {
  try {
    const raw = store.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function writeJson(store, key, value) {
  try {
    store.setItem(key, JSON.stringify(value))
  } catch {
    /* privater Modus */
  }
}

export async function askCentre(body, fetchImpl = fetch) {
  debug('request', {
    endpoint: ENDPOINT,
    page: 'centre',
    questionChars: (body.question || '').length,
    contextChars: (body.context || '').length,
    history: (body.history || []).length,
  })
  const started = performance.now()
  let response
  try {
    response = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, page: 'centre', engine: 'vibe' }),
    })
  } catch (error) {
    debug('network-error', {
      ms: Math.round(performance.now() - started),
      name: error && error.name,
      message: error && error.message,
    })
    throw new Error(
      'Der Copilot im Tailnet ist nicht erreichbar. Tailscale muss laufen, und coach-api einmal neu starten.',
      { cause: error },
    )
  }
  const value = await response.json().catch(() => ({}))
  debug('response', {
    ms: Math.round(performance.now() - started),
    status: response.status,
    ok: response.ok,
    hasAnswer: Boolean(value && value.answer),
    detail: typeof value.detail === 'string' ? value.detail.slice(0, 180) : value.detail,
  })
  if (response.status === 404) {
    throw new Error('Der laufende Coach-Dienst kennt den Sidechat noch nicht. Einmal coach-api neu starten.')
  }
  if (!response.ok) {
    const detail = typeof value.detail === 'string' ? value.detail : ''
    throw new Error(detail || 'Der Copilot hat nicht geantwortet.')
  }
  if (!value.answer) throw new Error('Der Copilot hat keine Antwort geliefert.')
  return value.answer
}

export function mountCentreCopilot(host, source, { ask = askCentre, store = sessionStorage } = {}) {
  const aside = document.createElement('aside')
  aside.className = 'copilot'
  aside.setAttribute('aria-label', 'Copilot')
  const rail = document.createElement('button')
  rail.type = 'button'
  rail.className = 'copilot-rail'
  rail.textContent = 'Copilot'
  const head = document.createElement('div')
  head.className = 'copilot-head'
  const title = document.createElement('strong')
  title.textContent = 'Copilot'
  const where = document.createElement('span')
  where.textContent = 'Centre'
  const close = document.createElement('button')
  close.type = 'button'
  close.textContent = 'Einklappen'
  close.setAttribute('aria-label', 'Copilot einklappen')
  head.append(title, where, close)
  const log = document.createElement('div')
  log.className = 'copilot-log'
  log.setAttribute('role', 'log')
  log.setAttribute('aria-live', 'polite')
  const form = document.createElement('form')
  form.className = 'copilot-form'
  const field = document.createElement('textarea')
  field.rows = 2
  field.maxLength = 2000
  field.required = true
  field.setAttribute('aria-label', 'Frage an den Copilot')
  field.placeholder = 'Frage zum Coach Centre'
  const send = document.createElement('button')
  send.type = 'submit'
  send.textContent = 'Senden'
  form.append(field, send)
  aside.append(rail, head, log, form)
  host.append(aside)

  const threadKey = 'vos-copilot:centre'
  let turns = readJson(store, threadKey, [])
    .filter((row) => row && typeof row.text === 'string')
    .slice(-40)
  const savedOpen = readJson(store, 'vos-copilot-open', null)
  let open = savedOpen == null ? window.innerWidth >= 900 : savedOpen !== false
  let pending = false
  debug('mount', { page: 'centre', open, turns: turns.length, endpoint: ENDPOINT })

  function paint() {
    aside.classList.toggle('is-shut', !open)
    rail.setAttribute('aria-expanded', open ? 'true' : 'false')
    log.replaceChildren()
    if (!turns.length) {
      const empty = document.createElement('p')
      empty.className = 'copilot-msg status'
      empty.textContent = 'Frag etwas zum Coach Centre. Antwort vom Laptop. Führung liegt hier im Lagezelt, ohne Google-Login.'
      log.append(empty)
    }
    for (const row of turns) {
      const item = document.createElement('p')
      item.className = 'copilot-msg ' + (row.kind === 'status' ? 'status' : row.role)
      item.textContent = row.text
      log.append(item)
    }
    aside.classList.toggle('is-writing', pending)
    if (pending) {
      const wait = document.createElement('p')
      wait.className = 'copilot-msg status writing'
      wait.setAttribute('aria-busy', 'true')
      const spin = document.createElement('span')
      spin.className = 'copilot-spinner'
      spin.setAttribute('aria-hidden', 'true')
      const label = document.createElement('span')
      label.textContent = 'Copilot schreibt …'
      wait.append(spin, label)
      log.append(wait)
    }
    log.scrollTop = log.scrollHeight
  }

  function setOpen(next) {
    open = next
    writeJson(store, 'vos-copilot-open', open)
    paint()
    if (open) field.focus()
  }

  rail.onclick = () => setOpen(true)
  close.onclick = () => setOpen(false)
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      form.requestSubmit()
    }
  })
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const question = field.value.trim()
    if (!question || pending) return
    const history = turnsForRequest(turns)
    turns.push({ role: 'user', text: question })
    field.value = ''
    pending = true
    send.disabled = true
    paint()
    try {
      const answer = await ask({
        question,
        context: excerptFromRoot(source).slice(0, 6000),
        history,
      })
      turns.push({ role: 'assistant', text: String(answer) })
    } catch (error) {
      turns.push({ role: 'assistant', kind: 'status', text: error.message || 'Der Copilot hat nicht geantwortet.' })
    } finally {
      pending = false
      send.disabled = false
      turns = turns.slice(-40)
      writeJson(store, threadKey, turns)
      paint()
    }
  })
  paint()
  return () => aside.remove()
}
