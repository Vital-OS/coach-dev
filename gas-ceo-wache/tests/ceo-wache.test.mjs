// Tests für gas-ceo-wache ohne Google-Dienste: Hilfsfunktionen und alle Läufe gegen nachgebaute Dienste.
// Ausführen: node --test 'gas-ceo-wache/tests/*.test.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dateien = readdirSync(dir).filter((n) => n.endsWith('.js'))

/** Neue Umgebung je Test: nachgebaute Google-Dienste, alle Skriptdateien geladen. */
function umgebung({ props = {}, jetzt = '2026-12-07T06:05:00Z', antworten = () => null } = {}) {
  const store = { ...props }
  const mails = []
  const anfragen = []
  const logs = []
  const ctx = {
    console: {
      log() { logs.push(Array.prototype.join.call(arguments, ' ')) },
      warn() {},
      error() {},
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in store ? store[k] : null),
        setProperty: (k, v) => { store[k] = String(v) },
        deleteProperty: (k) => { delete store[k] },
      }),
    },
    MailApp: { sendEmail: (m) => mails.push(m) },
    Utilities: {
      formatDate: (d, zone, fmt) => {
        const p = Object.fromEntries(
          new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
            .formatToParts(d).map((x) => [x.type, x.value]),
        )
        return fmt.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('EEE', p.weekday)
      },
      sleep() {},
      base64Encode: (s) => Buffer.from(s).toString('base64'),
    },
    UrlFetchApp: {
      fetch: (url, o) => {
        anfragen.push({ url, o })
        const a = antworten(url, o)
        if (a === null || a === undefined) throw new Error('unerwartete Anfrage: ' + url)
        const code = a.code || 200
        return { getResponseCode: () => code, getContentText: () => (typeof a.body === 'string' ? a.body : JSON.stringify(a.body)) }
      },
    },
    SpreadsheetApp: { openById: () => ({ getSheets: () => [{ getDataRange: () => ({ getValues: () => ctx.__sheet }) }] }) },
    ScriptApp: {
      WeekDay: { MONDAY: 'MONDAY', WEDNESDAY: 'WEDNESDAY', THURSDAY: 'THURSDAY', FRIDAY: 'FRIDAY' },
      __t: [],
      getProjectTriggers: () => ctx.ScriptApp.__t,
      deleteTrigger: (t) => { ctx.ScriptApp.__t = ctx.ScriptApp.__t.filter((x) => x !== t) },
      newTrigger: (fn) => {
        const t = { fn, getHandlerFunction: () => fn }
        const b = {
          timeBased: () => b, inTimezone: (z) => { t.zone = z; return b }, everyDays: () => { t.daily = true; return b },
          onWeekDay: (d) => { t.tag = d; return b }, atHour: (h) => { t.h = h; return b }, nearMinute: (m) => { t.m = m; return b },
          create: () => { ctx.ScriptApp.__t.push(t) },
        }
        return b
      },
    },
    Date: class extends Date {
      constructor(...a) { super(...(a.length ? a : [jetzt])) }
      static now() { return new Date(jetzt).getTime() }
    },
  }
  vm.createContext(ctx)
  for (const f of ['Config.js', ...dateien.filter((n) => n !== 'Config.js')]) vm.runInContext(readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f })
  return { ctx, store, mails, anfragen, logs }
}

test('alle Skriptdateien sind gültiges JavaScript', () => {
  for (const f of dateien) assert.doesNotThrow(() => new vm.Script(readFileSync(path.join(dir, f), 'utf8'), { filename: f }), f)
})

test('Manifest verlangt nur die nötigen Rechte (kein Gmail, kein Kalender, kein Drive)', () => {
  const m = JSON.parse(readFileSync(path.join(dir, 'appsscript.json'), 'utf8'))
  assert.ok(m.oauthScopes.every((s) => !/gmail|calendar|drive/.test(s)), m.oauthScopes.join())
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/spreadsheets.readonly'))
})

test('im Code stehen keine Schlüssel', () => {
  for (const f of dateien) {
    const t = readFileSync(path.join(dir, f), 'utf8')
    assert.ok(!/(sk|rk|pk)_(live|test)_[A-Za-z0-9]{8,}|github_pat_|ghp_[A-Za-z0-9]{8,}|lin_api_[A-Za-z0-9]{8,}/.test(t), f)
  }
})

test('Lib: Kalenderwoche, Euro, Kürzen, Maskieren', () => {
  const { ctx } = umgebung()
  assert.equal(ctx.kalenderwoche_('2026-12-07'), 50)
  assert.equal(ctx.kalenderwoche_('2027-01-01'), 53)
  assert.equal(ctx.euro_(1234.5), '1.234,50 €')
  assert.equal(ctx.kuerzen_('a'.repeat(20), 10), 'aaaaaaaaa…')
  assert.ok(!/abc123/.test(ctx.maskieren_('Bearer abc123def456 und sk_live_abc123def456')))
  assert.deepEqual({ ...ctx.summeJeWaehrung_([{ betrag: 10.1, waehrung: 'eur' }, { betrag: 0.2, waehrung: 'EUR' }, { betrag: 5, waehrung: 'USD' }]) }, { EUR: 10.3, USD: 5 })
  assert.equal(ctx.begrenzt_(['a', 'b', 'c'], 2).pop(), '… und 1 weitere')
})

const kanaele = [
  { id: 'ig1', name: 'daniel.nimm', displayName: 'Daniel', service: 'instagram', isDisconnected: false },
  { id: 'ig2', name: 'andere', service: 'instagram', isDisconnected: false },
  { id: 'li1', name: 'Daniel Nimmrichter', service: 'linkedin', isDisconnected: false },
  { id: 'x1', name: 'x', service: 'twitter', isDisconnected: false },
]

test('Journal: Kanäle werden nach Handle gewählt, Fallback nur bei genau einem Instagram-Kanal', () => {
  const { ctx } = umgebung()
  const g = ctx.journalKanaele_(kanaele, 'daniel.nimm', '')
  assert.deepEqual(g.instagram.map((k) => k.id), ['ig1'])
  assert.deepEqual(g.linkedin.map((k) => k.id), ['li1'])
  const g2 = ctx.journalKanaele_(kanaele.filter((k) => k.service !== 'instagram'), 'daniel.nimm', '')
  assert.equal(g2.instagram.length, 0)
  assert.ok(g2.hinweise.some((h) => /nicht gefunden/.test(h)))
  const g3 = ctx.journalKanaele_([kanaele[1]], 'daniel.nimm', '')
  assert.equal(g3.instagram.length, 1)
  assert.ok(g3.hinweise.length >= 1)
})

test('Journal: zählt nur gesendete Videos des Tages in Europe/Vienna', () => {
  const { ctx } = umgebung()
  const g = ctx.journalKanaele_(kanaele, 'daniel.nimm', '')
  const posts = [
    { channelId: 'ig1', status: 'sent', sentAt: '2026-12-06T18:10:00Z', assets: [{ type: 'video' }] },
    { channelId: 'li1', status: 'sent', sentAt: '2026-12-05T22:59:00Z', assets: [{ type: 'video' }] }, // 05.12. 23:59 Wien
    { channelId: 'li1', status: 'sent', sentAt: '2026-12-06T10:00:00Z', assets: [{ type: 'image' }] },
    { channelId: 'x1', status: 'sent', sentAt: '2026-12-06T10:00:00Z', assets: [{ type: 'video' }] },
  ]
  const r = ctx.journalAuswerten_(posts, g, '2026-12-06', true)
  assert.equal(r.instagram.video, 1)
  assert.equal(r.linkedin.video, 0)
  assert.equal(r.linkedin.ohneVideo, 1)
  assert.equal(r.videoRaus, true)
  const nurBild = ctx.journalAuswerten_([posts[2]], g, '2026-12-06', true)
  assert.equal(nurBild.videoRaus, false)
  assert.equal(ctx.journalAuswerten_([posts[2]], g, '2026-12-06', false).videoRaus, true)
  assert.match(ctx.journalKommentar_(nurBild, '2026-12-06'), /^Journal-Check 06\.12\.: kein Video in Buffer gefunden \(Instagram 0, LinkedIn 0\)\.$/)
})

test('Journal-Impuls: Frage nach dem Training, Format aus der Content-Routine, keine Mahnung', () => {
  const { ctx } = umgebung()
  const t = ctx.journalImpulsText_()
  assert.match(t, /letzte echte Frage aus dem Training/)
  assert.match(t, /60–90 Sekunden/)
  assert.match(t, /jüngeren Selbst/)
  assert.match(t, /24 Stunden/)
  assert.match(t, /10 Minuten/)
  assert.ok(!/gestern|vergessen|nicht gepostet|verpasst|Serie|Streak|warum/i.test(t))
})

test('Rechnungsliste: zählt nur Beträge und Stati', () => {
  const { ctx } = umgebung()
  const zeilen = [
    ['Nummer', 'Datum', 'Klient', 'Betrag', 'Status', 'Bezahlt am'],
    ['2026-001', '', 'A', 90, 'bezahlt', new Date('2026-12-03T12:00:00Z')],
    ['2026-002', '', 'B', '430,00', 'bezahlt', '01.12.2026'],
    ['2026-003', '', 'C', 90, 'offen', ''],
    ['2026-004', '', 'D', 50, 'storniert', ''],
  ]
  const s = ctx.rechnungsSummen_(zeilen, '2026-11-30', '2026-12-07')
  assert.deepEqual({ ...s }, { bezahlt: 2, summe: 520, offen: 1, offenSumme: 90 })
  assert.throws(() => ctx.rechnungsSummen_([['x'], ['y']], 'a', 'b'), /Spalten/)
})

const ALLE_PROPS = {
  DANIEL_EMAIL: 'Daniel@Example.org', JOURNAL_ISSUE: 'nimmsel23/vos#209', GITHUB_ISSUES_TOKEN: 'ghp_SCHREIBGEHEIM', BUFFER_API_KEY: 'BUFFERGEHEIM', GITHUB_TOKEN: 'ghp_GEHEIMGEHEIM',
  CALENDLY_TOKEN: 'CALGEHEIM', STRIPE_API_KEY: 'rk_live_GEHEIMGEHEIM', PAYPAL_CLIENT_ID: 'pid', PAYPAL_CLIENT_SECRET: 'psecret',
}

function antwortRouter(extra = {}) {
  return (url, o) => {
    const body = o && o.payload && typeof o.payload === 'string' && o.payload[0] === '{' ? JSON.parse(o.payload) : {}
    const q = body.query || ''
    if (extra.ueberschreiben) {
      const x = extra.ueberschreiben(url, o, body)
      if (x) return x
    }
    if (url.startsWith('https://api.buffer.com')) {
      if (/account\{organizations/.test(q)) return { body: { data: { account: { organizations: [{ id: 'org1', name: 'o' }] } } } }
      if (/channels\(/.test(q)) return { body: { data: { channels: kanaele } } }
      if (/posts\(/.test(q)) return { body: { data: { posts: { edges: (extra.posts || []).map((node) => ({ node })), pageInfo: { hasNextPage: false, endCursor: null } } } } }
    }
    if (o && o.method === 'post' && /^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/issues\/\d+\/comments$/.test(url)) {
      extra.kommentare?.push({ url, body: body.body, auth: o.headers && o.headers.Authorization })
      return { body: { id: 1 } }
    }
    if (url.startsWith('https://api.github.com/search/issues')) {
      const decoded = decodeURIComponent(url)
      const item = (n, pr) => ({ number: n, title: 'T' + n, repository_url: 'https://api.github.com/repos/nimmsel23/vos', html_url: 'https://github.com/nimmsel23/vos/issues/' + n, user: { login: 'u' }, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-05T10:00:00Z', ...(pr ? { pull_request: {} } : {}) })
      if (/label:"Interessent"/.test(decoded)) {
        return { body: { total_count: 2, items: [
          { ...item(21), title: 'Lead alt', created_at: '2026-11-01T10:00:00Z' },
          { ...item(22), title: 'Lead neu', created_at: '2026-12-06T10:00:00Z' },
        ] } }
      }
      return { body: { total_count: 1, items: [item(7, /is:pr/.test(decoded))] } }
    }
    if (url.startsWith('https://api.calendly.com/users/me')) return { body: { resource: { uri: 'https://api.calendly.com/users/U1' } } }
    if (url.startsWith('https://api.calendly.com/scheduled_events')) return { body: { collection: [{ name: 'Digitales Erstgespräch Advent', start_time: '2026-12-09T09:00:00Z', created_at: '2026-12-05T09:00:00Z' }], pagination: { next_page: null } } }
    if (url.startsWith('https://api.stripe.com/v1/charges')) return { body: { has_more: false, data: [
      { id: 'ch1', paid: true, status: 'succeeded', amount: 43000, amount_refunded: 0, currency: 'eur', customer: 'cus1' },
      { id: 'ch2', paid: true, status: 'succeeded', amount: 2500, amount_refunded: 500, currency: 'eur', customer: 'cus1' },
      { id: 'ch3', paid: false, status: 'failed', amount: 9900, currency: 'eur', customer: 'cus2' },
    ] } }
    if (url.startsWith('https://api.stripe.com/v1/customers')) return { body: { has_more: false, data: [{ id: 'cus9' }] } }
    if (url.includes('/v1/oauth2/token')) return { body: { access_token: 'ppt' } }
    if (url.includes('/v1/reporting/transactions')) return { body: { total_pages: 1, transaction_details: [
      { transaction_info: { transaction_status: 'S', transaction_event_code: 'T0006', transaction_amount: { value: '90.00', currency_code: 'EUR' }, transaction_id: 't1' }, payer_info: { email_address: 'x@y.at' } },
      { transaction_info: { transaction_status: 'S', transaction_event_code: 'T1107', transaction_amount: { value: '-90.00', currency_code: 'EUR' }, transaction_id: 't2' }, payer_info: {} },
      { transaction_info: { transaction_status: 'P', transaction_event_code: 'T0006', transaction_amount: { value: '10.00', currency_code: 'EUR' }, transaction_id: 't3' }, payer_info: {} },
    ] } }
    return null
  }
}

test('Testlauf (Standard): nichts wird verschickt oder geschrieben', () => {
  const kommentare = []
  const { ctx, mails, store, anfragen } = umgebung({ props: ALLE_PROPS, jetzt: '2026-12-06T18:30:00Z', antworten: antwortRouter({ kommentare, posts: [] }) })
  ctx.runJournalCheck()
  ctx.runMontagWochenkurs()
  ctx.runMittwochPipeline()
  ctx.runDonnerstagKursCheck()
  ctx.runFreitagWochenbilanz()
  assert.equal(mails.length, 0)
  assert.equal(kommentare.length, 0)
  assert.equal(store.journal_impuls_von, undefined)
  assert.ok(!Object.keys(store).some((k) => k.startsWith('gelaufen_')))
  assert.ok(anfragen.every((a) => !a.o || !a.o.method || String(a.o.method).toLowerCase() === 'get' || /stripe|paypal|calendly|buffer/.test(a.url)), 'GitHub nur lesend')
})

test('Scharf: Journal-Check ohne Video merkt Tag, kommentiert einmal, Impuls kommt am nächsten Morgen nur an Daniel', () => {
  const kommentare = []
  const props = { ...ALLE_PROPS, DRY_RUN: 'false' }
  const abend = umgebung({ props, jetzt: '2026-12-06T18:30:00Z', antworten: antwortRouter({ kommentare, posts: [] }) })
  abend.ctx.runJournalCheck()
  assert.equal(abend.store.journal_impuls_von, '2026-12-06')
  assert.equal(abend.mails.length, 0, 'keine tägliche Statusmail')
  assert.equal(kommentare.length, 1)
  assert.match(kommentare[0].body, /^Journal-Check 06\.12\.: kein Video/)
  assert.equal(kommentare[0].url, 'https://api.github.com/repos/nimmsel23/vos/issues/209/comments')
  assert.match(kommentare[0].auth, /^Bearer ghp_SCHREIBGEHEIM$/)
  abend.ctx.runJournalCheck() // zweiter Trigger am selben Tag
  assert.equal(kommentare.length, 1)

  const morgen = umgebung({ props: { ...abend.store }, jetzt: '2026-12-07T06:30:00Z', antworten: antwortRouter({ kommentare, posts: [] }) })
  morgen.ctx.runJournalImpuls()
  assert.equal(morgen.mails.length, 1)
  assert.equal(morgen.mails[0].to, 'daniel@example.org')
  assert.match(morgen.mails[0].subject, /^\[CEO-Wache\] Journal-Impuls$/)
  assert.equal(morgen.store.journal_impuls_von, undefined)
  morgen.ctx.runJournalImpuls()
  assert.equal(morgen.mails.length, 1, 'kein zweiter Impuls')
})

test('Scharf: Video gesendet, kein Impuls; Nachprüfung am Morgen fängt späte Videos', () => {
  const props = { ...ALLE_PROPS, DRY_RUN: 'false' }
  const video = { id: 'p1', channelId: 'ig1', status: 'sent', sentAt: '2026-12-06T17:00:00Z', assets: [{ type: 'video' }] }
  const a = umgebung({ props, jetzt: '2026-12-06T18:30:00Z', antworten: antwortRouter({ kommentare: [], posts: [video] }) })
  a.ctx.runJournalCheck()
  assert.equal(a.store.journal_impuls_von, undefined)

  const spaet = { ...video, sentAt: '2026-12-06T21:30:00Z' } // 22:30 Wien, nach dem Check
  const m = umgebung({ props: { ...props, journal_impuls_von: '2026-12-06' }, jetzt: '2026-12-07T06:30:00Z', antworten: antwortRouter({ posts: [spaet] }) })
  m.ctx.runJournalImpuls()
  assert.equal(m.mails.length, 0)
  assert.equal(m.store.journal_impuls_von, undefined)
})

test('Fehlender Buffer-Key: eine Fehlermail, danach Pause', () => {
  const props = { DANIEL_EMAIL: 'd@example.org', DRY_RUN: 'false' }
  const a = umgebung({ props, jetzt: '2026-12-06T18:30:00Z', antworten: antwortRouter() })
  a.ctx.runJournalCheck()
  assert.equal(a.mails.length, 1)
  assert.match(a.mails[0].body, /BUFFER_API_KEY fehlt/)
  const b = umgebung({ props: { ...a.store }, jetzt: '2026-12-07T18:30:00Z', antworten: antwortRouter() })
  b.ctx.runJournalCheck()
  assert.equal(b.mails.length, 0, 'innerhalb der Pause keine zweite Fehlermail')
  const c = umgebung({ props: { ...a.store }, jetzt: '2026-12-10T18:30:00Z', antworten: antwortRouter() })
  c.ctx.runJournalCheck()
  assert.equal(c.mails.length, 1)
})

test('Scharf: Digests gehen nur an Daniel, enthalten Daten, keine Schlüssel und keine Namen', () => {
  const props = { ...ALLE_PROPS, DRY_RUN: 'false', RECHNUNGSLISTE_SHEET_ID: 'sheet' }
  const e = umgebung({ props, jetzt: '2026-12-07T06:05:00Z', antworten: antwortRouter({ posts: [
    { id: 'p9', channelId: 'ig1', channelService: 'instagram', status: 'sent', sentAt: '2026-12-04T10:00:00Z', text: 'Journal', assets: [{ type: 'video' }] },
  ] }) })
  e.ctx.__sheet = [['Nummer', 'Klient', 'Betrag', 'Status', 'Bezahlt am'], ['2026-001', 'Geheimer Name', 90, 'bezahlt', new Date('2026-12-04T12:00:00Z')]]
  e.ctx.runMontagWochenkurs()
  e.ctx.runMittwochPipeline()
  e.ctx.runDonnerstagKursCheck()
  e.ctx.runFreitagWochenbilanz()
  assert.equal(e.mails.length, 4)
  assert.ok(e.mails.every((m) => m.to === 'daniel@example.org'))
  const alles = e.mails.map((m) => m.subject + '\n' + m.body).join('\n=====\n')
  assert.match(e.mails[0].subject, /Montag-Wochenkurs KW 50/)
  assert.match(e.mails[0].body, /Offen insgesamt: 2/)
  assert.match(e.mails[0].body, /nimmsel23\/vos#7/)
  assert.match(e.mails[1].body, /GITHUB Leads \(Label „Interessent“, nimmsel23, Vital-OS\)/)
  assert.match(e.mails[1].body, /Offen mit Label: 4, davon neu in 7 Tagen: 2/)
  assert.ok(e.mails[1].body.indexOf('#21 ') < e.mails[1].body.indexOf('#22 '), 'Leads neutral nach Alter sortiert')
  assert.match(e.mails[1].body, /Anstehend in den nächsten 14 Tagen: 1/)
  assert.match(e.mails[1].body, /Bezahlte Zahlungen: 2 von 1 Zahlenden, Summe 450,00 €/)
  assert.match(e.mails[1].body, /Eingegangene Zahlungen: 1 von 1 Zahlenden, Summe 90,00 €/)
  assert.match(e.mails[3].body, /1 Zahlende, 2 Zahlungen, 450,00 €/)
  assert.match(e.mails[3].body, /1 Rechnungen bezahlt, 90,00 €/)
  assert.match(e.mails[3].body, /Gesendet insgesamt: 1, davon mit Video: 1/)
  assert.ok(!/GEHEIM|Geheimer Name|x@y\.at/.test(alles))
  assert.ok(!/linear/i.test(alles), 'kein Linear in den Mails')
  assert.ok(e.anfragen.every((a) => !/linear/i.test(a.url)), 'kein Linear-Aufruf')
  assert.ok(e.mails.every((m) => m.body.includes('Nur an Dich')))
})

test('Digests: fehlende Quelle steht als „nicht eingerichtet“, nie als Zahl', () => {
  const e = umgebung({ props: { DANIEL_EMAIL: 'd@example.org', DRY_RUN: 'false' }, jetzt: '2026-12-07T06:05:00Z', antworten: antwortRouter() })
  e.ctx.runMittwochPipeline()
  const b = e.mails[0].body
  assert.match(b, /CALENDLY\n• nicht eingerichtet: CALENDLY_TOKEN fehlt/)
  assert.match(b, /STRIPE .*\n• nicht eingerichtet/)
  assert.match(b, /PAYPAL .*\n• nicht eingerichtet/)
  assert.ok(!/Summe \d/.test(b))
})

test('Digests: eine Quelle mit Fehler bricht den Rest nicht ab und verrät keinen Schlüssel', () => {
  const props = { ...ALLE_PROPS, DRY_RUN: 'false' }
  const e = umgebung({ props, jetzt: '2026-12-07T06:05:00Z', antworten: antwortRouter({ ueberschreiben: (url) => (url.startsWith('https://api.stripe.com') ? { code: 401, body: 'Invalid API Key provided: rk_live_GEHEIMGEHEIM' } : null) }) })
  e.ctx.runMittwochPipeline()
  const b = e.mails[0].body
  assert.match(b, /STRIPE .*\n• nicht lesbar: Stripe: HTTP 401/)
  assert.ok(!/GEHEIM/.test(b))
  assert.match(b, /Eingegangene Zahlungen: 1/)
})

test('Mail-Schutz: ungültige oder fehlende DANIEL_EMAIL verschickt nichts', () => {
  const e = umgebung({ props: { DRY_RUN: 'false' }, antworten: antwortRouter() })
  e.ctx.runMontagWochenkurs()
  assert.equal(e.mails.length, 0)
  const f = umgebung({ props: { DRY_RUN: 'false', DANIEL_EMAIL: 'kein-at' }, antworten: antwortRouter() })
  f.ctx.runMontagWochenkurs()
  assert.equal(f.mails.length, 0)
})

test('Trigger: vier Trigger in Europe/Vienna zu den richtigen Zeiten, kein Journal-Trigger, Entfernen räumt auf', () => {
  const e = umgebung({ props: { DANIEL_EMAIL: 'd@example.org' } })
  e.ctx.triggerEinrichten()
  const t = e.ctx.ScriptApp.__t
  const wann = Object.fromEntries(t.map((x) => [x.fn, `${x.tag || 'täglich'} ${x.h}:${String(x.m).padStart(2, '0')} ${x.zone}`]))
  assert.deepEqual(wann, {
    runMontagWochenkurs: 'MONDAY 7:05 Europe/Vienna',
    runMittwochPipeline: 'WEDNESDAY 9:00 Europe/Vienna',
    runDonnerstagKursCheck: 'THURSDAY 16:00 Europe/Vienna',
    runFreitagWochenbilanz: 'FRIDAY 7:05 Europe/Vienna',
  })
  e.ctx.triggerEinrichten() // idempotent
  assert.equal(e.ctx.ScriptApp.__t.length, 4)
  e.ctx.triggerEntfernen()
  assert.equal(e.ctx.ScriptApp.__t.length, 0)
})

test('Trigger: vorhandene Journal-Trigger werden von triggerEinrichten und triggerEntfernen gelöscht', () => {
  const alt = (fn) => ({ fn, getHandlerFunction: () => fn })
  const e = umgebung({ props: { DANIEL_EMAIL: 'd@example.org' } })
  e.ctx.ScriptApp.__t = [alt('runJournalCheck'), alt('runJournalImpuls'), alt('fremdeFunktion')]
  e.ctx.triggerEinrichten()
  const namen = e.ctx.ScriptApp.__t.map((x) => x.fn).sort()
  assert.deepEqual(namen, ['fremdeFunktion', 'runDonnerstagKursCheck', 'runFreitagWochenbilanz', 'runMittwochPipeline', 'runMontagWochenkurs'])

  e.ctx.ScriptApp.__t.push(alt('runJournalImpuls'))
  e.ctx.einrichtungPruefen()
  assert.match(e.logs.join('\n'), /Vorhandene Journal-Trigger noch aktiv: runJournalImpuls/)
  e.ctx.triggerEntfernen()
  assert.deepEqual(e.ctx.ScriptApp.__t.map((x) => x.fn), ['fremdeFunktion'])
})

test('einrichtungPruefen: GITHUB_TOKEN_VITAL_OS fehlt nur, wenn Vital-OS in GITHUB_OWNERS steht', () => {
  const fehlt = umgebung({ props: { DANIEL_EMAIL: 'd@example.org', GITHUB_TOKEN: 'ghp_x', GITHUB_OWNERS: 'nimmsel23,Vital-OS' } })
  fehlt.ctx.einrichtungPruefen()
  assert.match(fehlt.logs.join('\n'), /GitHub Vital-OS \(optional\): nicht eingerichtet GITHUB_TOKEN_VITAL_OS/)

  const da = umgebung({ props: { DANIEL_EMAIL: 'd@example.org', GITHUB_TOKEN_VITAL_OS: 'ghp_y', GITHUB_OWNERS: 'nimmsel23,Vital-OS' } })
  da.ctx.einrichtungPruefen()
  assert.match(da.logs.join('\n'), /GitHub Vital-OS \(optional\): ok/)

  const ohne = umgebung({ props: { DANIEL_EMAIL: 'd@example.org', GITHUB_OWNERS: 'nimmsel23' } })
  ohne.ctx.einrichtungPruefen()
  assert.equal(ohne.logs.some((l) => /GITHUB_TOKEN_VITAL_OS/.test(l)), false)
})

test('testlaufAlle weigert sich bei DRY_RUN=false', () => {
  const e = umgebung({ props: { DANIEL_EMAIL: 'd@example.org', DRY_RUN: 'false' } })
  assert.throws(() => e.ctx.testlaufAlle(), /DRY_RUN/)
})

test('Journal-Kommentar: ohne JOURNAL_ISSUE oder bei ungültigem Wert wird nichts geschrieben', () => {
  for (const ziel of [undefined, '', 'ELD-209', 'nimmsel23/vos']) {
    const kommentare = []
    const props = { ...ALLE_PROPS, DRY_RUN: 'false' }
    if (ziel === undefined) delete props.JOURNAL_ISSUE
    else props.JOURNAL_ISSUE = ziel
    const e = umgebung({ props, jetzt: '2026-12-06T18:30:00Z', antworten: antwortRouter({ kommentare, posts: [] }) })
    e.ctx.runJournalCheck()
    assert.equal(kommentare.length, 0, String(ziel))
    assert.equal(e.store.journal_impuls_von, '2026-12-06')
  }
  const aus = umgebung({ props: { ...ALLE_PROPS, DRY_RUN: 'false', JOURNAL_KOMMENTAR: 'false' }, jetzt: '2026-12-06T18:30:00Z', antworten: antwortRouter({ kommentare: [], posts: [] }) })
  aus.ctx.runJournalCheck()
  assert.ok(aus.anfragen.every((a) => !/\/comments$/.test(a.url)))
})

test('Journal-Kommentar: GitHub-Fehler maskiert den Token und stoppt den Impuls nicht', () => {
  const props = { ...ALLE_PROPS, DRY_RUN: 'false' }
  const e = umgebung({ props, jetzt: '2026-12-06T18:30:00Z', antworten: antwortRouter({ posts: [], ueberschreiben: (url, o) => (o && o.method === 'post' && /comments$/.test(url) ? { code: 403, body: 'Bad credentials ghp_SCHREIBGEHEIM' } : null) }) })
  e.ctx.runJournalCheck()
  assert.equal(e.store.journal_impuls_von, '2026-12-06')
  assert.ok(!/GEHEIM/.test(e.mails.map((m) => m.body).join('\n') + e.logs.join('\n')))
  assert.equal(e.store.journal_kommentar, undefined, 'bei Fehler nicht als geschrieben gemerkt')
})

test('Keine Linear-Reste in den Skriptdateien', () => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    assert.ok(!/linear/i.test(readFileSync(path.join(dir, f), 'utf8')), f)
  }
})
