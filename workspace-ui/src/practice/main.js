import { supabase, signInWithEmail, verifyEmailCode, signOut } from '../lib/supabase/client.js'
import {
  requireCoach,
  listClients,
  listDocuments,
  listPlans,
  addNote,
  importLegacyNote,
  legacyNoteBody,
  legacyNotePath,
  saveDocument,
} from '../lib/supabase/practice.js'
import { firePanel } from './the-fire.js'

const app = document.getElementById('app')
let generation = 0
const h = (tag, props = {}, ...children) => {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else node.setAttribute(key, value)
  }
  node.append(...children.flat().filter((x) => x !== null && x !== undefined))
  return node
}
const message = () => h('p', { role: 'status', 'aria-live': 'polite' })
const field = (label, control) => h('label', {}, label, control)
function action(label, task, status) {
  const button = h(
    'button',
    {
      type: 'button',
      onclick: async () => {
        button.disabled = true
        status.textContent = ''
        try {
          await task()
        } catch (error) {
          status.textContent = error.message
        } finally {
          button.disabled = false
        }
      },
    },
    label,
  )
  return button
}
const localCoachHost = () => ['localhost', '127.0.0.1', '::1'].includes(location.hostname)
async function localCoachApi(slug, suffix, { method = 'GET', body } = {}) {
  const base = new URL('../api/', location.href)
  const url = new URL(`client/${encodeURIComponent(slug)}/${suffix}`, base)
  if (method === 'GET') url.searchParams.set('_read', crypto.randomUUID())
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  const value = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(value.detail || `Lokaler Coach-Server: HTTP ${response.status}`)
  return value
}
function login() {
  const status = message()
  const email = h('input', { type: 'email', autocomplete: 'email', required: '', 'aria-label': 'E-Mail' })
  const token = h('input', { autocomplete: 'one-time-code', inputmode: 'numeric', 'aria-label': 'Anmeldecode' })
  const send = action(
    'Anmeldelink / Code anfordern',
    async () => {
      if (!email.reportValidity()) return
      await signInWithEmail(email.value.trim())
      status.textContent = 'E-Mail angefordert. Link öffnen oder Code eingeben.'
    },
    status,
  )
  app.replaceChildren(
    h('h1', {}, 'Coach · Praxis'),
    h('p', {}, 'Mit deinem Coach-Konto anmelden.'),
    field('E-Mail', email),
    send,
    field('Code aus der E-Mail', token),
    action('Code bestätigen', () => verifyEmailCode(email.value.trim(), token.value.trim()), status),
    status,
  )
}
function documentEditor(document) {
  const status = message()
  const body = h('textarea', { 'aria-label': document.path, rows: '12' })
  body.value = document.body
  let current = document
  const button = action(
    'Änderung speichern',
    async () => {
      current = await saveDocument(current, body.value)
      status.textContent = 'In Supabase gespeichert.'
    },
    status,
  )
  return h('details', {}, h('summary', {}, document.path), body, button, status)
}
async function render() {
  const run = ++generation
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession()
  if (run !== generation) return
  if (error) throw error
  if (!session) {
    login()
    return
  }
  app.replaceChildren(h('p', {}, 'Praxis wird geladen …'))
  await requireCoach()
  const clients = await listClients()
  if (run !== generation) return
  const selected = decodeURIComponent(location.hash.replace(/^#\/?/, ''))
  const client = clients.find((row) => row.slug === selected)
  const status = message()
  const header = h('header', { class: 'top' }, h('h1', {}, 'Coach · Praxis'), action('Abmelden', signOut, status))
  app.replaceChildren(
    header,
    status,
    h('a', { href: './coach-centre.html' }, 'Arbeitsplatz'),
    h('p', {}, 'Notizen und Pläne sind unabhängig vom Laptop erreichbar.'),
  )
  const list = h(
    'nav',
    { 'aria-label': 'Klienten', class: 'row' },
    clients.map((row) => h('a', { href: `#/${encodeURIComponent(row.slug)}` }, row.name)),
  )
  app.append(list)
  try {
    app.append(await firePanel(h, action, message, render))
  } catch (error) {
    app.append(h('p', { role: 'alert' }, `THE FIRE 4×4 nicht verfügbar: ${error.message}`))
  }
  if (run !== generation) return
  if (!clients.length) {
    app.append(h('p', {}, 'Noch keine Klienten-Workspaces vorhanden.'))
    return
  }
  if (!client) {
    app.append(h('p', {}, 'Klient auswählen.'))
    return
  }
  const [documents, plans] = await Promise.all([listDocuments(client.slug), listPlans(client.slug)])
  if (run !== generation) return
  app.append(h('h2', {}, client.name), h('p', {}, client.status || ''))
  const body = h('textarea', {
    rows: '6',
    'aria-label': 'Neue Coaching-Notiz',
    placeholder: 'Nach der Session festhalten …',
  })
  const noteStatus = message()
  app.append(
    h(
      'section',
      { class: 'card' },
      h('h2', {}, 'Neue Notiz'),
      body,
      action(
        'Notiz speichern',
        async () => {
          await addNote(client.slug, body.value)
          body.value = ''
          await render()
        },
        noteStatus,
      ),
      noteStatus,
    ),
  )
  app.append(h('h2', {}, 'Dokumente'), ...documents.map(documentEditor))

  if (localCoachHost()) {
    const copilotStatus = message()
    const rawInput = h('textarea', {
      rows: '5',
      'aria-label': 'Rohnotiz zum Gespräch',
      placeholder: 'Deine Gesprächsnotizen oder Stichworte …',
    })
    const draftInput = h('textarea', {
      rows: '12',
      'aria-label': 'Entwurf der Gesprächsnotiz',
      placeholder: 'Der Coach-Agent erstellt hier einen bearbeitbaren Entwurf.',
    })
    const engine = h('select', { 'aria-label': 'KI-CLI' })
    const engineStatus = message()
    const chatQuery = h('input', {
      type: 'search',
      'aria-label': 'WhatsApp-Chat suchen',
      placeholder: 'Nur bei manueller Chat-Auswahl: Name oder Nummer',
    })
    const chatChoice = h('select', { 'aria-label': 'WACLI-Direktchat', disabled: '' })
    const chatStatus = message()
    let selectedChatQuery = ''
    let legacyNotes = null

    try {
      const { engines, default: defaultEngine } = await localCoachApi(client.slug, 'copilot/engines')
      for (const item of engines || []) {
        const label = `${item.label}${item.available ? '' : ' (nicht verfügbar)'}`
        engine.append(h('option', { value: item.id }, label))
      }
      engine.value = defaultEngine || 'vibe'
      if (!engines?.some((item) => item.id === engine.value && item.available)) {
        engineStatus.textContent =
          'Vibe CLI ist nicht angemeldet/verfügbar. Wähle eine installierte CLI; es gibt keinen stillen Fallback.'
      }
    } catch (error) {
      engine.append(h('option', { value: 'vibe' }, 'Vibe'))
      engineStatus.textContent = error.message
    }

    async function loadLegacyNotes() {
      if (legacyNotes === null) {
        const data = await localCoachApi(client.slug, 'coaching-notes?limit=1000')
        legacyNotes = Array.isArray(data.notes) ? data.notes : []
      }
      return legacyNotes
    }

    async function getLatestNoteDate() {
      const coachingNotes = documents
        .filter((document) => document.kind === 'coaching_note')
        .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
      if (coachingNotes[0]?.updated_at) return coachingNotes[0].updated_at
      const notes = await loadLegacyNotes()
      const latest = [...notes].sort((a, b) =>
        String(b.updated_at || b.date).localeCompare(String(a.updated_at || a.date)),
      )[0]
      return latest?.updated_at || (latest?.date ? `${latest.date}T00:00:00Z` : undefined)
    }

    async function prepareDraft(chatId = null, query = undefined) {
      const after = await getLatestNoteDate()
      const result = await localCoachApi(client.slug, 'copilot/draft', {
        method: 'POST',
        body: { rawNote: rawInput.value, engine: engine.value || 'vibe', chatId, chatQuery: query, after },
      })
      draftInput.value = result.draft || ''
      copilotStatus.textContent = result.messageCount
        ? `Entwurf mit ${result.messageCount} WACLI-Nachrichten · ${result.engine}. Chattext wurde nicht als Notiz gespeichert.`
        : `Entwurf mit ${result.engine}.`
    }

    async function searchChats() {
      chatStatus.textContent = ''
      const query = chatQuery.value.trim()
      const suffix = `copilot/chats${query ? `?query=${encodeURIComponent(query)}` : ''}`
      const result = await localCoachApi(client.slug, suffix)
      selectedChatQuery = query
      chatChoice.replaceChildren(
        ...(result.chats || []).map((item) => h('option', { value: item.id }, item.label || item.id)),
      )
      chatChoice.disabled = !(result.chats || []).length
      if (result.selectedChatId && !query) {
        chatChoice.value = result.selectedChatId
        chatStatus.textContent = 'Chat eindeutig über die Klienten-Telefonnummer zugeordnet.'
        await prepareDraft(result.selectedChatId)
      } else if (result.chats?.length) {
        chatStatus.textContent = 'Chat bitte prüfen und auswählen. Die Suche hat den Chat nicht automatisch zugeordnet.'
      } else {
        chatStatus.textContent = 'Kein passender Direktchat gefunden. Name oder Nummer manuell suchen.'
      }
    }

    const migrationStatus = message()
    const migrateNotesButton = action(
      'Lokale Betreuungsnotizen übernehmen',
      async () => {
        const notes = await loadLegacyNotes()
        const existing = await listDocuments(client.slug)
        const byPath = new Map(existing.map((document) => [document.path, document]))
        const imports = []
        const conflicts = []
        for (const item of notes) {
          const date = String(item.date || '')
          const oldBody = String(item.note || '').trim()
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !oldBody) continue
          const target = legacyNotePath(date)
          const wanted = legacyNoteBody(date, oldBody)
          const present = byPath.get(target)
          if (!present) imports.push({ date, body: oldBody })
          else if (present.body !== wanted) conflicts.push(date)
        }
        if (!imports.length) {
          migrationStatus.textContent = conflicts.length
            ? `${conflicts.length} lokale Notiz(en) haben einen gleich datierten Supabase-Eintrag mit anderem Inhalt; nichts überschrieben.`
            : 'Keine fehlenden lokalen Notizen gefunden.'
          return
        }
        if (
          !confirm(
            `${imports.length} lokale Notiz(en) für ${client.name} nach Supabase übernehmen? Quelldateien bleiben unverändert.`,
          )
        )
          return
        let copied = 0
        for (const item of imports) {
          await importLegacyNote(client.slug, item.date, item.body)
          copied += 1
        }
        migrationStatus.textContent = `${copied} Notiz(en) übernommen${conflicts.length ? `; ${conflicts.length} Konflikt(e) übersprungen` : ''}.`
        await render()
      },
      migrationStatus,
    )

    app.append(
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Gespräch dokumentieren'),
        h(
          'p',
          {},
          'Der Chat wird am Coach-Laptop gelesen und an die ausgewählte CLI zur Analyse übergeben. Gespeichert wird nur dein bearbeiteter Notizentwurf. Vibe läuft mit temporärem Sitzungsverlauf; andere CLIs können eigene Verlaufsregeln haben.',
        ),
        h('label', {}, 'KI-CLI', engine),
        engineStatus,
        h('label', {}, 'Rohnotiz', rawInput),
        h('label', {}, 'Manuelle Chat-Suche', chatQuery),
        action('WACLI-Chat laden & automatisch entwerfen', searchChats, copilotStatus),
        h('label', {}, 'WACLI-Direktchat', chatChoice),
        action(
          'Ausgewählten Chat entwerfen',
          async () => {
            if (!chatChoice.value) throw new Error('Zuerst einen Chat suchen und auswählen.')
            await prepareDraft(chatChoice.value, selectedChatQuery || undefined)
          },
          copilotStatus,
        ),
        action('Nur Rohnotiz entwerfen', () => prepareDraft(), copilotStatus),
        chatStatus,
        h('label', {}, 'Bearbeitbarer Entwurf', draftInput),
        action(
          'Gesprächsnotiz in Supabase speichern',
          async () => {
            if (!draftInput.value.trim()) throw new Error('Erst einen Entwurf erstellen.')
            await addNote(client.slug, draftInput.value.trim())
            await render()
          },
          copilotStatus,
        ),
        copilotStatus,
      ),
      h(
        'section',
        { class: 'card' },
        h('h2', {}, 'Altbestand'),
        h(
          'p',
          {},
          'Übernimmt fehlende, datierte Klientennotizen aus dem lokalen Workspace. Gleiche Einträge werden übersprungen; abweichende Einträge werden nie überschrieben.',
        ),
        migrateNotesButton,
        migrationStatus,
      ),
    )
  } else {
    app.append(h('p', {}, 'WACLI-Copilot und Altbestand-Import sind nur im lokalen Coach-Workspace verfügbar.'))
  }
  app.append(h('h2', {}, 'Trainingspläne'))
  for (const plan of plans) {
    const download = () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(plan.plan, null, 2)], { type: 'application/json' }))
      const link = h('a', { href: url, download: `${client.slug}-${plan.plan_key.replaceAll('/', '-')}.json` })
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
    const status = message()
    app.append(
      h(
        'details',
        {},
        h('summary', {}, plan.plan?.name || plan.plan_key),
        h('pre', {}, JSON.stringify(plan.plan, null, 2)),
        action('Plan herunterladen', download, status),
        status,
      ),
    )
  }
}
function refresh() {
  render().catch((error) =>
    app.replaceChildren(
      h('h1', {}, 'Coach · Praxis'),
      h('p', { role: 'alert' }, error.message),
      action('Erneut laden', refresh, message()),
      action('Abmelden', signOut, message()),
    ),
  )
}
// Defer SDK callbacks: never await another auth request inside its auth lock.
let authUser
supabase.auth.onAuthStateChange((_event, session) => {
  const next = session?.user?.id || null
  // Token refresh must not replace an unsaved document editor.
  if (next !== authUser) {
    authUser = next
    setTimeout(refresh, 0)
  }
})
window.addEventListener('hashchange', refresh)
refresh()
