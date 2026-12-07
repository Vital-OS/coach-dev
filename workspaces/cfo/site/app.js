import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = 'https://flujtgatnpqhfgxfdzxx.supabase.co'
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_SF1nvfQ0BUHeEQURw3Fb8Q_6Y78lNVr'
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { storageKey: 'vos.supabase.session', flowType: 'pkce' },
})

const app = document.querySelector('#app')
const currency = new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' })
let currentUser = null
let entries = []
let editingEntry = null
let filter = 'all'
let flashTimer

const todayVienna = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Vienna', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date())
const monthLabel = () => new Intl.DateTimeFormat('de-AT', {
  timeZone: 'Europe/Vienna', month: 'long', year: 'numeric',
}).format(new Date())
const money = (value) => currency.format(Number(value || 0))
const dateLabel = (value) => {
  if (!value) return '—'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat('de-AT', { dateStyle: 'medium', timeZone: 'Europe/Vienna' })
    .format(new Date(Date.UTC(year, month - 1, day, 12)))
}
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char])
const setFlash = (message, isError = false) => {
  const node = document.querySelector('#flash')
  if (!node) return
  node.textContent = message
  node.classList.toggle('error', isError)
  clearTimeout(flashTimer)
  if (message) flashTimer = setTimeout(() => { node.textContent = '' }, 5000)
}
const coachAccess = async () => {
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error) throw error
  if (!user) throw new Error('Bitte mit deinem bestehenden Coach-Konto anmelden.')
  const { data: profile, error: profileError } = await supabase
    .from('profiles').select('role').eq('id', user.id).single()
  if (profileError) throw profileError
  if (profile.role !== 'coach') throw new Error('Dieses Konto hat keinen Coach-Zugriff.')
  currentUser = user
}

function renderLogin(message = '') {
  app.innerHTML = `
    <div class="login-wrap"><section class="login-card" aria-labelledby="login-title">
      <div class="brand"><div class="brand-mark" aria-hidden="true">€</div><div><p class="eyebrow">Vitaltrainer · Finance</p><strong>CFO Desk</strong></div></div>
      <h1 id="login-title">Finanzen im Blick.</h1>
      <p>Mit deinem bestehenden Coach-Konto anmelden. Das Board speichert Buchungen in deinem privaten Supabase-Projekt.</p>
      <form id="login-form">
        <label class="form-label">E-Mail-Adresse<input class="field" type="email" name="email" autocomplete="email" required /></label>
        <button class="btn primary" type="submit">Anmeldecode anfordern</button>
        <label class="form-label login-code" id="code-wrap" hidden>Code aus der E-Mail<input class="field" name="code" inputmode="numeric" autocomplete="one-time-code" /></label>
        <button class="btn login-code" id="verify-btn" type="button" hidden>Code bestätigen</button>
      </form>
      <p class="login-message ${message ? 'login-error' : ''}" id="login-message" role="status">${escapeHtml(message)}</p>
    </section></div>`

  const form = document.querySelector('#login-form')
  const messageNode = document.querySelector('#login-message')
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const email = new FormData(form).get('email').trim()
    const button = form.querySelector('[type=submit]')
    button.disabled = true
    messageNode.className = 'login-message'
    messageNode.textContent = 'Code wird angefordert …'
    try {
      const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } })
      if (error) throw error
      document.querySelector('#code-wrap').hidden = false
      document.querySelector('#verify-btn').hidden = false
      messageNode.textContent = 'Code angefordert. Bitte Posteingang prüfen und den Code hier eingeben.'
      document.querySelector('[name=code]').focus()
    } catch (error) {
      messageNode.className = 'login-message login-error'
      messageNode.textContent = error.message
    } finally { button.disabled = false }
  })
  document.querySelector('#verify-btn').addEventListener('click', async () => {
    const email = new FormData(form).get('email').trim()
    const token = new FormData(form).get('code').trim()
    const button = document.querySelector('#verify-btn')
    button.disabled = true
    messageNode.className = 'login-message'
    messageNode.textContent = 'Anmeldung wird geprüft …'
    try {
      const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
      if (error) throw error
      await render()
    } catch (error) {
      messageNode.className = 'login-message login-error'
      messageNode.textContent = error.message
    } finally { button.disabled = false }
  })
}

async function loadEntries() {
  const pageSize = 500
  const all = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase.from('cfo_entries')
      .select('id,entry_date,kind,title,counterparty,amount,currency,category,payment_source,status,reference,note,created_by,created_at,updated_at')
      .order('entry_date', { ascending: false }).order('created_at', { ascending: false })
      .range(from, from + pageSize - 1)
    if (error) throw error
    all.push(...data)
    if (data.length < pageSize) break
  }
  entries = all
}

function total(rows) { return rows.reduce((sum, row) => sum + Number(row.amount), 0) }
function renderRows() {
  const month = todayVienna().slice(0, 7)
  const visible = entries.filter((row) => {
    if (filter === 'open') return row.status === 'open'
    if (filter === 'month') return row.entry_date.startsWith(month)
    return true
  })
  const root = document.querySelector('#ledger')
  root.innerHTML = visible.length ? visible.map((row) => `
    <article class="ledger-row">
      <div>
        <p class="entry-title">${escapeHtml(row.title)}</p>
        <div class="entry-meta">
          <span>${dateLabel(row.entry_date)}</span>
          ${row.counterparty ? `<span>${escapeHtml(row.counterparty)}</span>` : ''}
          ${row.category ? `<span>${escapeHtml(row.category)}</span>` : ''}
          <span class="tag ${row.status === 'open' ? 'open' : ''}">${row.status === 'open' ? 'Offen' : 'Erledigt'}</span>
        </div>
      </div>
      <div class="entry-value">
        <strong class="${row.kind === 'income' ? 'income' : 'expense'}">${row.kind === 'income' ? '+' : '−'}${money(row.amount)}</strong>
        <div class="row-actions">
          <button class="btn ghost" type="button" data-edit="${row.id}" aria-label="${escapeHtml(row.title)} bearbeiten">Bearbeiten</button>
          ${row.status === 'open' ? `<button class="btn ghost" type="button" data-paid="${row.id}">${row.kind === 'income' ? 'Erhalten' : 'Bezahlt'}</button>` : ''}
        </div>
      </div>
    </article>`).join('') : `<div class="empty"><strong>${entries.length ? 'Keine Buchungen in dieser Auswahl.' : 'Noch keine Buchungen erfasst.'}</strong>${entries.length ? 'Filter ändern oder einen neuen Eintrag erfassen.' : 'Beginne mit einer tatsächlichen Einnahme, Ausgabe oder offenen Forderung.'}</div>`

  const currentMonthEntries = entries.filter((row) => row.entry_date.startsWith(month))
  const income = total(currentMonthEntries.filter((row) => row.kind === 'income' && row.status === 'paid'))
  const expense = total(currentMonthEntries.filter((row) => row.kind === 'expense' && row.status === 'paid'))
  const receivables = total(entries.filter((row) => row.kind === 'income' && row.status === 'open'))
  const payables = total(entries.filter((row) => row.kind === 'expense' && row.status === 'open'))
  document.querySelector('#stats').innerHTML = `
    <article class="stat"><span class="stat-label">Einnahmen · ${monthLabel()}</span><strong class="stat-value">${money(income)}</strong><span class="stat-note">Erfasste Zahlungseingänge</span></article>
    <article class="stat"><span class="stat-label">Ausgaben · ${monthLabel()}</span><strong class="stat-value">${money(expense)}</strong><span class="stat-note">Erfasste bezahlte Ausgaben</span></article>
    <article class="stat"><span class="stat-label">Offene Forderungen</span><strong class="stat-value">${money(receivables)}</strong><span class="stat-note">Noch nicht eingegangene Einnahmen</span></article>
    <article class="stat"><span class="stat-label">Offene Ausgaben</span><strong class="stat-value">${money(payables)}</strong><span class="stat-note">Noch nicht bezahlte Belege/Posten</span></article>`
  document.querySelector('#entry-count').textContent = `${entries.length} ${entries.length === 1 ? 'Eintrag' : 'Einträge'} in Supabase`
  document.querySelector('#last-updated').textContent = entries[0] ? `Letzte Buchung ${dateLabel(entries[0].entry_date)}` : 'Noch keine Buchungen'
}

function renderApp() {
  app.innerHTML = `
    <header class="topbar">
      <div class="brand"><div class="brand-mark" aria-hidden="true">€</div><div><p class="eyebrow">Vitaltrainer · Finance</p><h1>CFO Desk</h1></div></div>
      <div class="top-actions"><span class="user-label">${escapeHtml(currentUser?.email || '')}</span><button class="btn" id="signout" type="button">Abmelden</button></div>
    </header>
    <section class="hero"><div><p class="eyebrow">Finanzübersicht</p><h2>Zahlen, die du<br />wirklich kennst.</h2><p>Erfasse Zahlungseingänge, Ausgaben und offene Posten an einem Ort. Jede Kennzahl wird aus deinen gespeicherten Buchungen berechnet.</p></div><div class="hero-side">Datenstand<strong id="last-updated">Lade …</strong></div></section>
    <p class="notice"><strong>Manuelle Buchungsbasis.</strong> Stripe und PayPal werden hier noch nicht automatisch eingelesen. Trage tatsächliche Zahlungen und Belege ein; leere Daten werden nicht als Umsatz ausgegeben.</p>
    <p id="flash" class="flash" role="status" aria-live="polite"></p>
    <section id="stats" class="stats" aria-label="Finanzübersicht"></section>
    <div class="columns">
      <section class="panel" aria-labelledby="ledger-title"><div class="panel-head"><div><h3 id="ledger-title">Buchungen</h3><p class="panel-sub" id="entry-count">Lade Daten …</p></div><div class="filters"><select id="filter" aria-label="Buchungen filtern"><option value="all">Alle</option><option value="month">Dieser Monat</option><option value="open">Offen</option></select><button class="btn" id="export" type="button">CSV</button></div></div><div class="panel-body"><div id="ledger" class="ledger-list"></div></div></section>
      <section class="panel" aria-labelledby="entry-title"><div class="panel-head"><div><h3 id="entry-title">${editingEntry ? 'Buchung bearbeiten' : 'Eintrag erfassen'}</h3><p class="panel-sub">Quelle und Status bleiben nachvollziehbar.</p></div></div><div class="panel-body"><form id="entry-form"><div class="form-grid">
        <label class="form-label wide">Beschreibung<input class="field" name="title" maxlength="160" required placeholder="z. B. 10er Coaching-Block" /></label>
        <label class="form-label">Art<select class="field" name="kind"><option value="income">Einnahme</option><option value="expense">Ausgabe</option></select></label>
        <label class="form-label">Betrag · EUR<input class="field" name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" required placeholder="0,00" /></label>
        <label class="form-label">Datum<input class="field" name="entry_date" type="date" required /></label>
        <label class="form-label">Status<select class="field" name="status"><option value="paid">Bezahlt / erhalten</option><option value="open">Offen</option></select></label>
        <label class="form-label">Gegenpartei<input class="field" name="counterparty" maxlength="160" placeholder="Name oder Anbieter" /></label>
        <label class="form-label">Kategorie<input class="field" name="category" maxlength="100" placeholder="Coaching, Software …" /></label>
        <label class="form-label">Zahlungsquelle<select class="field" name="payment_source"><option value="manual">Manuell</option><option value="stripe">Stripe</option><option value="paypal">PayPal</option><option value="bank">Bank</option><option value="cash">Bar</option><option value="other">Sonstige</option></select></label>
        <label class="form-label">Beleg- / Zahlungsreferenz<input class="field" name="reference" maxlength="160" placeholder="Optional" /></label>
        <label class="form-label wide">Notiz<textarea class="field" name="note" maxlength="2000" placeholder="Optionaler Buchungskontext"></textarea></label>
      </div><div class="form-footer"><p>Keine Steuerberatung. Einträge bleiben nach der Erfassung im persönlichen Board.</p><div class="filters"><button id="cancel-edit" class="btn" type="button" hidden>Abbrechen</button><button class="btn primary" id="save-entry" type="submit">${editingEntry ? 'Änderungen speichern' : 'Eintrag speichern'}</button></div></div></form></div></section>
    </div>
    <p class="footnote">${entries.length ? `${entries.length} Buchungen` : 'Noch keine Finanzdaten'} · Synchronisiert über Supabase · Nur angemeldete Coach-Konten können diese Einträge lesen oder ändern.</p>`

  document.querySelector('#signout').addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut()
    if (error) setFlash(error.message, true)
    else renderLogin()
  })
  document.querySelector('#filter').addEventListener('change', (event) => { filter = event.target.value; renderRows() })
  document.querySelector('#export').addEventListener('click', exportCsv)
  document.querySelector('#ledger').addEventListener('click', handleLedgerAction)
  document.querySelector('#entry-form').addEventListener('submit', saveEntry)
  document.querySelector('#cancel-edit').addEventListener('click', () => { editingEntry = null; renderApp(); renderRows() })
  if (editingEntry) fillForm(editingEntry)
  else document.querySelector('[name=entry_date]').value = todayVienna()
  renderRows()
}

function fillForm(row) {
  const form = document.querySelector('#entry-form')
  for (const field of ['title', 'kind', 'entry_date', 'status', 'counterparty', 'category', 'payment_source', 'reference', 'note']) {
    form.elements[field].value = row[field] || (field === 'status' ? 'paid' : '')
  }
  form.elements.amount.value = row.amount
  document.querySelector('#cancel-edit').hidden = false
}

async function saveEntry(event) {
  event.preventDefault()
  const form = event.currentTarget
  const button = document.querySelector('#save-entry')
  const values = Object.fromEntries(new FormData(form).entries())
  const payload = {
    entry_date: values.entry_date,
    kind: values.kind,
    title: values.title.trim(),
    counterparty: values.counterparty.trim() || null,
    amount: Number(values.amount),
    currency: 'EUR',
    category: values.category.trim() || null,
    payment_source: values.payment_source,
    status: values.status,
    reference: values.reference.trim() || null,
    note: values.note.trim() || null,
    updated_at: new Date().toISOString(),
  }
  button.disabled = true
  try {
    if (editingEntry) {
      const { data, error } = await supabase.from('cfo_entries').update(payload)
        .eq('id', editingEntry.id).eq('updated_at', editingEntry.updated_at).select('id')
      if (error) throw error
      if (data.length !== 1) throw new Error('Diese Buchung wurde zwischenzeitlich geändert. Lade neu und prüfe den aktuellen Stand; nichts wurde überschrieben.')
      editingEntry = null
      setFlash('Änderung in Supabase gespeichert.')
    } else {
      const { error } = await supabase.from('cfo_entries').insert({ ...payload, created_by: currentUser.id })
      if (error) throw error
      setFlash('Buchung in Supabase gespeichert.')
    }
    await loadEntries()
    renderApp()
  } catch (error) { setFlash(error.message, true) }
  finally { button.disabled = false }
}

async function handleLedgerAction(event) {
  const edit = event.target.closest('[data-edit]')
  if (edit) {
    editingEntry = entries.find((row) => row.id === edit.dataset.edit)
    renderApp()
    document.querySelector('#entry-title').scrollIntoView({ behavior: 'smooth', block: 'center' })
    document.querySelector('[name=title]').focus()
    return
  }
  const paid = event.target.closest('[data-paid]')
  if (!paid) return
  const row = entries.find((entry) => entry.id === paid.dataset.paid)
  if (!row) return
  paid.disabled = true
  const { data, error } = await supabase.from('cfo_entries')
    .update({ status: 'paid', updated_at: new Date().toISOString() })
    .eq('id', row.id).eq('updated_at', row.updated_at).eq('status', 'open').select('id')
  if (error) setFlash(error.message, true)
  else if (data.length !== 1) setFlash('Der Eintrag wurde inzwischen geändert. Bitte neu laden.', true)
  else { setFlash(row.kind === 'income' ? 'Zahlung als eingegangen markiert.' : 'Ausgabe als bezahlt markiert.'); await loadEntries() }
  renderRows()
}

function exportCsv() {
  const rows = [['Datum', 'Art', 'Beschreibung', 'Gegenpartei', 'Betrag EUR', 'Kategorie', 'Quelle', 'Status', 'Referenz', 'Notiz']]
  for (const row of entries) rows.push([row.entry_date, row.kind, row.title, row.counterparty || '', row.amount, row.category || '', row.payment_source, row.status, row.reference || '', row.note || ''])
  const csv = rows.map((row) => row.map((cell) => {
    let value = String(cell)
    if (/^[=+@\-\t\r]/.test(value)) value = `'${value}`
    return `"${value.replaceAll('"', '""')}"`
  }).join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `cfo-buchungen-${todayVienna()}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

async function render() {
  const { data: { session }, error } = await supabase.auth.getSession()
  if (error) throw error
  if (!session) { currentUser = null; renderLogin(); return }
  app.innerHTML = '<div class="loading">Prüfe Berechtigung und lade Buchungen …</div>'
  await coachAccess()
  await loadEntries()
  renderApp()
}

function renderAccessError(error) {
  app.innerHTML = `<section class="login-wrap"><div class="login-card"><div class="brand"><div class="brand-mark" aria-hidden="true">€</div><div><p class="eyebrow">Vitaltrainer · Finance</p><strong>CFO Desk</strong></div></div><h1>Zugriff nicht möglich.</h1><p class="login-error">${escapeHtml(error.message)}</p><p>Verwende das Coach-Konto, das für diese Supabase-Praxis freigeschaltet ist.</p><div class="filters"><button class="btn" id="retry" type="button">Erneut versuchen</button><button class="btn" id="signout-error" type="button">Abmelden</button></div></div></section>`
  document.querySelector('#retry').addEventListener('click', () => render().catch(renderAccessError))
  document.querySelector('#signout-error').addEventListener('click', async () => {
    await supabase.auth.signOut()
    authUserId = null
    renderLogin()
  })
}

let authUserId = null
supabase.auth.onAuthStateChange((_event, session) => {
  const nextId = session?.user?.id || null
  if (nextId !== authUserId) {
    authUserId = nextId
    setTimeout(() => render().catch(renderAccessError), 0)
  }
})

render().catch(renderAccessError)
