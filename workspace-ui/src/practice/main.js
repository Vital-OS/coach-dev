import { supabase, signInWithEmail, verifyEmailCode, signOut } from '../lib/supabase/client.js'
import { requireCoach, listClients, listDocuments, listPlans, addNote, saveDocument } from '../lib/supabase/practice.js'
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
    h('a', { href: './hub.html' }, 'Arbeitsplatz'),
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
