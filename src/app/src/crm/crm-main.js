// Klientenschmiede-CRM: eigenstaendige Seite auf Supabase (Migration 0003).
// Ohne Framework; Daten werden nie per innerHTML eingesetzt (nur textContent / value).
// Zugriff regelt RLS: nur profiles.role = 'coach' sieht crm_*-Daten.
import {
  signInWithEmail,
  verifyEmailCode,
  signOut,
  getCurrentUser,
  onAuthChange,
  consumeAuthRedirect,
} from '../lib/supabase/client.js'
import {
  requireCoach,
  listCrmClients,
  getCrmClient,
  createCrmClient,
  updateCrmClient,
  saveAnamnesis,
  addCrmNote,
  deleteCrmNote,
  CLIENT_STATUS,
  NOTE_KINDS,
} from '../lib/supabase/crm.js'

const app = document.getElementById('app')
const state = {
  coach: undefined,
  coachError: '',
  filter: '',
  email: '',
  codeSent: false,
  captureId: '',
  captureSaved: null,
}
let renderToken = 0

function h(tag, props, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'class') el.className = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)))
  }
  return el
}

function field(label, control) {
  return h('div', {}, h('label', {}, label), control)
}

function fmt(ts) {
  return ts ? new Date(ts).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' }) : ''
}

function note(el, text, cls) {
  el.textContent = text
  el.className = cls
}

async function guarded(statusEl, fn) {
  try {
    note(statusEl, '', '')
    return await fn()
  } catch (e) {
    if (/jwt expired/i.test(e.message || '')) {
      // kein Token-Refresh im Client (siehe supabase/README.md): neu anmelden
      note(statusEl, 'Sitzung abgelaufen, bitte neu anmelden.', 'err')
      signOut().catch(() => {})
      return undefined
    }
    note(statusEl, e.message || String(e), 'err')
    return undefined
  }
}

function route() {
  const hash = location.hash.replace(/^#\/?/, '')
  if (hash === 'heute' || (hash === '' && /\/heute\/?$/.test(location.pathname))) return { name: 'heute' }
  if (hash === 'new') return { name: 'new' }
  if (hash.startsWith('c/')) return { name: 'detail', id: decodeURIComponent(hash.slice(2)) }
  return { name: 'list' }
}

function sessionIssueUrl(name, body) {
  const url = new URL('https://linear.app/new')
  url.searchParams.set('team', 'ELD')
  url.searchParams.set('title', `Session · ${name}`.slice(0, 120))
  url.searchParams.set('description', body.slice(0, 1500))
  return url.href
}

function mount(...nodes) {
  app.replaceChildren(...nodes)
}

function topbar() {
  const user = getCurrentUser()
  return h(
    'header',
    { class: 'top' },
    h('h1', {}, h('a', { href: '#/', style: 'text-decoration:none;color:inherit' }, 'Klientenschmiede CRM')),
    user
      ? h(
          'div',
          { class: 'row' },
          h('span', { class: 'mut' }, user.email),
          h(
            'button',
            {
              onclick: async () => {
                await signOut().catch(() => {})
                state.coach = undefined
                render()
              },
            },
            'Logout',
          ),
        )
      : null,
  )
}

function loginView() {
  const status = h('div', {})
  const email = h('input', {
    type: 'email',
    placeholder: 'coach@example.com',
    autocomplete: 'email',
    value: state.email,
  })
  const code = h('input', { inputmode: 'numeric', placeholder: '6-stelliger Code', autocomplete: 'one-time-code' })
  const sendBtn = h('button', { class: 'primary' }, state.codeSent ? 'Code erneut senden' : 'Code senden')
  const verifyBtn = h('button', { class: 'primary' }, 'Anmelden')

  sendBtn.addEventListener('click', () =>
    guarded(status, async () => {
      state.email = email.value.trim()
      await signInWithEmail(state.email)
      state.codeSent = true
      render()
    }),
  )
  verifyBtn.addEventListener('click', () =>
    guarded(status, async () => {
      await verifyEmailCode(state.email || email.value.trim(), code.value.trim())
      state.coach = undefined
    }),
  )

  mount(
    topbar(),
    h(
      'div',
      { class: 'card' },
      h('h2', {}, 'Anmeldung per E-Mail'),
      h(
        'p',
        { class: 'mut' },
        'Cloud-CRM auf vos-coach.web.app. Code hier eingeben; falls die Mail einen Link hat, oeffnet er dasselbe CRM (nicht den Laptop). Absender oft noreply@mail.app.supabase.io — Spam prüfen.',
      ),
      field('E-Mail', email),
      state.codeSent ? field('Code aus der E-Mail', code) : null,
      h('div', { class: 'row', style: 'margin-top:12px' }, sendBtn, state.codeSent ? verifyBtn : null),
      status,
    ),
  )
}

function noCoachView() {
  const missingRole = state.coach === false
  mount(
    topbar(),
    h(
      'div',
      { class: 'card' },
      h('h2', {}, missingRole ? 'Keine CRM-Freigabe' : 'Berechtigung nicht pruefbar'),
      h('p', {}, state.coachError || 'Dieses Konto hat nicht die Rolle coach.'),
      missingRole
        ? h('p', { class: 'mut' }, 'Die Rolle wird einmalig serverseitig gesetzt (siehe supabase/README.md).')
        : null,
      h(
        'button',
        {
          onclick: () => {
            state.coach = undefined
            render()
          },
        },
        'Erneut pruefen',
      ),
    ),
  )
}

async function listView(token) {
  const status = h('div', {})
  const tbody = h('tbody', {}, h('tr', {}, h('td', { colspan: 4, class: 'mut' }, 'Lade …')))
  const select = h(
    'select',
    {
      onchange: (e) => {
        state.filter = e.target.value
        render()
      },
    },
    h('option', { value: '' }, 'Alle Status'),
    CLIENT_STATUS.map((s) => h('option', { value: s, selected: s === state.filter }, s)),
  )
  mount(
    topbar(),
    h(
      'div',
      { class: 'card' },
      h(
        'div',
        { class: 'row' },
        select,
        h(
          'button',
          {
            class: 'primary',
            onclick: () => {
              location.hash = '#/new'
            },
          },
          'Neue Akte',
        ),
      ),
      status,
      h(
        'table',
        {},
        h(
          'thead',
          {},
          h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Status'), h('th', {}, 'E-Mail'), h('th', {}, 'Geaendert')),
        ),
        tbody,
      ),
    ),
  )
  const rows = await guarded(status, () => listCrmClients({ status: state.filter || undefined }))
  if (token !== renderToken || !rows) return
  if (!rows.length) {
    tbody.replaceChildren(
      h(
        'tr',
        {},
        h(
          'td',
          { colspan: 4, class: 'mut' },
          'Keine Akten. Eine neue Akte liegt in Supabase. Lokale Klientenordner werden nicht eingelesen.',
        ),
      ),
    )
    return
  }
  tbody.replaceChildren(
    ...rows.map((c) =>
      h(
        'tr',
        {
          class: 'link',
          onclick: () => {
            location.hash = `#/c/${encodeURIComponent(c.id)}`
          },
        },
        h('td', {}, c.full_name),
        h('td', {}, h('span', { class: 'badge' }, c.status)),
        h('td', { class: 'mut' }, c.email || ''),
        h('td', { class: 'mut' }, fmt(c.updated_at)),
      ),
    ),
  )
}

function clientForm(c, onSave, saveLabel) {
  const status = h('div', {})
  const name = h('input', { value: c.full_name || '', required: true })
  const email = h('input', { type: 'email', value: c.email || '' })
  const phone = h('input', { value: c.phone || '' })
  const source = h('input', { value: c.source || '', placeholder: 'fire, empfehlung, 1:1 …' })
  const st = h(
    'select',
    {},
    CLIENT_STATUS.map((s) => h('option', { value: s, selected: s === (c.status || 'lead') }, s)),
  )
  const btn = h('button', { class: 'primary' }, saveLabel)
  btn.addEventListener('click', () =>
    guarded(status, async () => {
      await onSave({
        full_name: name.value.trim(),
        email: email.value.trim() || null,
        phone: phone.value.trim() || null,
        source: source.value.trim() || null,
        status: st.value,
      })
      note(status, 'Gespeichert.', 'ok')
    }),
  )
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, 'Stammdaten'),
    h(
      'div',
      { class: 'grid' },
      field('Name', name),
      field('Status', st),
      field('E-Mail', email),
      field('Telefon', phone),
      field('Quelle', source),
    ),
    h('div', { class: 'row', style: 'margin-top:12px' }, btn),
    status,
  )
}

function newView() {
  mount(
    topbar(),
    clientForm(
      {},
      async (fields) => {
        const created = await createCrmClient(fields)
        location.hash = `#/c/${encodeURIComponent(created.id)}`
      },
      'Akte anlegen',
    ),
    h('p', {}, h('a', { href: '#/' }, 'Zurueck zur Liste')),
  )
}

async function heuteView(token) {
  const status = h('div', {})
  mount(topbar(), h('p', { class: 'mut' }, 'Lade Akten …'), status)
  const clients = await guarded(status, () => listCrmClients())
  if (token !== renderToken || !clients) return
  const open = clients.filter((c) => c.status !== 'archived')
  const selected = open.find((c) => c.id === state.captureId) || null
  const body = h('textarea', { class: 'session', placeholder: 'Wie war es heute mit diesem Klienten?' })
  const save = h('button', { class: 'primary', disabled: !selected }, 'In die Akte legen')
  save.addEventListener('click', () =>
    guarded(status, async () => {
      const text = body.value.trim()
      if (!selected) throw new Error('Zuerst eine Akte wählen.')
      if (!text) throw new Error('Der Satz fehlt.')
      await addCrmNote(selected.id, { kind: 'session', body: text })
      state.captureSaved = { name: selected.full_name, body: text }
      body.value = ''
      render()
    }),
  )
  const saved = state.captureSaved
  mount(
    topbar(),
    h('h2', {}, 'Nach der Session'),
    h('p', { class: 'mut' }, 'Ein Satz landet in der Akte. Ein Issue entsteht erst, wenn du es öffnest.'),
    open.length
      ? h(
          'div',
          { class: 'choice' },
          open.map((c) =>
            h(
              'button',
              {
                class: c.id === state.captureId ? 'primary' : '',
                onclick: () => {
                  state.captureId = c.id
                  state.captureSaved = null
                  render()
                },
              },
              `${c.full_name} · ${c.status}`,
            ),
          ),
        )
      : h('p', {}, 'Keine Akten. ', h('a', { href: '#/new' }, 'Akte anlegen'), '.'),
    selected
      ? h(
          'div',
          { class: 'card' },
          field('Was heute war', body),
          h('div', { class: 'row', style: 'margin-top:12px' }, save),
          status,
        )
      : status,
    saved
      ? h(
          'p',
          { class: 'ok' },
          'Liegt in der Akte. ',
          h(
            'a',
            { href: sessionIssueUrl(saved.name, saved.body), target: '_blank', rel: 'noreferrer' },
            'Als Linear-Issue öffnen',
          ),
        )
      : null,
    h('p', {}, h('a', { href: '#/' }, 'Alle Akten')),
  )
}

async function detailView(id, token) {
  const status = h('div', {})
  mount(topbar(), h('p', { class: 'mut' }, 'Lade …'), status)
  const c = await guarded(status, () => getCrmClient(id))
  if (token !== renderToken) return
  if (!c) {
    if (c === null) note(status, 'Akte nicht gefunden.', 'err')
    return
  }

  const a = c.anamnesis || {}
  const aStatus = h('div', {})
  const goals = h('textarea', {}, a.goals || '')
  const restrictions = h('textarea', {}, a.restrictions || '')
  const medical = h('textarea', {}, a.medical || '')
  const data = h('textarea', { style: 'font-family:monospace' }, JSON.stringify(a.data || {}, null, 2))
  const aBtn = h('button', { class: 'primary' }, 'Anamnese speichern')
  aBtn.addEventListener('click', () =>
    guarded(aStatus, async () => {
      let parsed
      try {
        parsed = JSON.parse(data.value || '{}')
      } catch {
        throw new Error('Zusatzdaten sind kein gueltiges JSON')
      }
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Zusatzdaten muessen ein JSON-Objekt sein')
      }
      await saveAnamnesis(c.id, {
        goals: goals.value.trim() || null,
        restrictions: restrictions.value.trim() || null,
        medical: medical.value.trim() || null,
        data: parsed,
      })
      note(aStatus, 'Gespeichert.', 'ok')
    }),
  )

  const nStatus = h('div', {})
  const kind = h(
    'select',
    {},
    NOTE_KINDS.map((k) => h('option', { value: k }, k)),
  )
  const body = h('textarea', { placeholder: 'Notiz, Einheit, Meilenstein …' })
  const nBtn = h('button', { class: 'primary' }, 'Eintrag hinzufuegen')
  nBtn.addEventListener('click', () =>
    guarded(nStatus, async () => {
      await addCrmNote(c.id, { kind: kind.value, body: body.value })
      render()
    }),
  )

  const notes = (c.notes || []).map((n) =>
    h(
      'div',
      { class: 'card' },
      h(
        'div',
        { class: 'row' },
        h('span', { class: 'badge' }, n.kind),
        h('span', { class: 'mut' }, fmt(n.occurred_at)),
        h(
          'button',
          {
            class: 'danger',
            onclick: () => {
              if (confirm('Eintrag loeschen?'))
                guarded(nStatus, async () => {
                  await deleteCrmNote(n.id)
                  render()
                })
            },
          },
          'Loeschen',
        ),
      ),
      h('p', { style: 'white-space:pre-wrap;margin:8px 0 0' }, n.body),
    ),
  )

  mount(
    topbar(),
    h('p', {}, h('a', { href: '#/' }, 'Zurueck zur Liste')),
    clientForm(
      c,
      async (fields) => {
        await updateCrmClient(c.id, fields)
      },
      'Speichern',
    ),
    h(
      'div',
      { class: 'card' },
      h('h2', {}, 'Anamnese (Gesundheitsdaten)'),
      field('Ziele', goals),
      field('Einschraenkungen', restrictions),
      field('Medizinisches', medical),
      field('Zusatzdaten (JSON)', data),
      h('div', { class: 'row', style: 'margin-top:12px' }, aBtn),
      aStatus,
    ),
    h(
      'div',
      { class: 'card' },
      h('h2', {}, 'Neuer Verlaufseintrag'),
      field('Art', kind),
      field('Text', body),
      h('div', { class: 'row', style: 'margin-top:12px' }, nBtn),
      nStatus,
    ),
    h('h2', {}, `Verlauf (${notes.length})`),
    ...(notes.length ? notes : [h('p', { class: 'mut' }, 'Noch keine Eintraege.')]),
  )
}

async function render() {
  const token = ++renderToken
  if (!getCurrentUser()) return loginView()
  if (state.coach === undefined) {
    mount(topbar(), h('p', { class: 'mut' }, 'Pruefe Berechtigung …'))
    try {
      await requireCoach()
      state.coach = true
      state.coachError = ''
    } catch (e) {
      // false = Rolle fehlt, null = Pruefung selbst fehlgeschlagen (Netz, abgelaufene Sitzung)
      state.coach = e.code === 'no_coach' ? false : null
      state.coachError = /jwt expired/i.test(e.message || '')
        ? 'Sitzung abgelaufen, bitte abmelden und neu anmelden.'
        : e.message || String(e)
    }
    if (token !== renderToken) return
  }
  if (state.coach !== true) return noCoachView()
  const r = route()
  if (r.name === 'heute') return heuteView(token)
  if (r.name === 'new') return newView()
  if (r.name === 'detail') return detailView(r.id, token)
  return listView(token)
}

window.addEventListener('hashchange', render)
onAuthChange(() => {
  state.coach = undefined
  render()
})
consumeAuthRedirect()
  .catch((e) => {
    console.warn('auth redirect', e)
  })
  .finally(() => {
    render()
  })
