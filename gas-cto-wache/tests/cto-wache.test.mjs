// Tests für gas-cto-wache ohne Google-Dienste.
// Ausführen: node --test 'gas-cto-wache/tests/*.test.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dateien = readdirSync(dir).filter((n) => n.endsWith('.js'))

function umgebung({ props = {}, jetzt = '2026-12-07T15:00:00Z', antworten = () => null, threads = [] } = {}) {
  const store = { ...props }
  const mails = []
  const anfragen = []
  const logs = []
  const labelAenderungen = []
  const loeschungen = []
  const ctx = {
    console: {
      log() { logs.push(Array.prototype.join.call(arguments, ' ')) },
      warn() { logs.push(Array.prototype.join.call(arguments, ' ')) },
      error() { logs.push(Array.prototype.join.call(arguments, ' ')) },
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
          new Intl.DateTimeFormat('en-GB', {
            timeZone: zone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
          }).formatToParts(d).map((x) => [x.type, x.value]),
        )
        return fmt.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute)
      },
      sleep() {},
    },
    UrlFetchApp: {
      fetch: (url, o) => {
        anfragen.push({ url, o })
        const a = antworten(url, o)
        if (a === null || a === undefined) throw new Error('unerwartete Anfrage: ' + url)
        const code = a.code || 200
        const body = typeof a.body === 'string' ? a.body : JSON.stringify(a.body)
        return { getResponseCode: () => code, getContentText: () => body }
      },
    },
    GmailApp: {
      search: (_q, start, max) => {
        const von = start || 0
        const bis = max ? von + max : undefined
        return threads.slice(von, bis).map((t) => thread_(t, labelAenderungen, loeschungen))
      },
    },
    ScriptApp: {
      WeekDay: {
        MONDAY: 'MONDAY', TUESDAY: 'TUESDAY', WEDNESDAY: 'WEDNESDAY', THURSDAY: 'THURSDAY', FRIDAY: 'FRIDAY',
      },
      __t: [],
      getProjectTriggers: () => ctx.ScriptApp.__t,
      deleteTrigger: (t) => { ctx.ScriptApp.__t = ctx.ScriptApp.__t.filter((x) => x !== t) },
      newTrigger: (fn) => {
        const trig = { fn, getHandlerFunction: () => fn }
        const b = {
          timeBased: () => b,
          inTimezone: (z) => { trig.zone = z; return b },
          onWeekDay: (d) => { trig.tag = d; return b },
          atHour: (h) => { trig.h = h; return b },
          nearMinute: (m) => { trig.m = m; return b },
          create: () => { ctx.ScriptApp.__t.push(trig) },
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
  for (const f of ['Config.js', ...dateien.filter((n) => n !== 'Config.js')]) {
    vm.runInContext(readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f })
  }
  return { ctx, store, mails, anfragen, logs, labelAenderungen, loeschungen }
}

function thread_(t, labelAenderungen, loeschungen) {
  return {
    getId: () => t.id,
    addLabel: (l) => labelAenderungen.push(l),
    moveToTrash: () => loeschungen.push(t.id),
    getMessages: () => (t.messages || []).map((m) => ({
      getFrom: () => m.von || '',
      getTo: () => m.an || '',
      getCc: () => m.cc || '',
      getSubject: () => m.betreff || '',
      getPlainBody: () => m.text || '',
      getDate: () => new Date(m.datum),
    })),
  }
}

test('alle Skriptdateien sind gültiges JavaScript', () => {
  for (const f of dateien) assert.doesNotThrow(() => new vm.Script(readFileSync(path.join(dir, f), 'utf8'), { filename: f }), f)
})

test('Manifest: Europe/Vienna, Gmail nur lesen', () => {
  const m = JSON.parse(readFileSync(path.join(dir, 'appsscript.json'), 'utf8'))
  assert.equal(m.timeZone, 'Europe/Vienna')
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/gmail.readonly'))
  assert.ok(!m.oauthScopes.some((s) => /gmail\.modify|gmail\.compose|drive|calendar|spreadsheet/.test(s)))
})

test('im Code stehen keine Schlüssel', () => {
  for (const f of dateien) {
    const t = readFileSync(path.join(dir, f), 'utf8')
    assert.ok(!/(sk|rk|pk)_(live|test)_[A-Za-z0-9]{8,}|github_pat_|ghp_[A-Za-z0-9]{8,}|lin_api_[A-Za-z0-9]{8,}/.test(t), f)
  }
})

test('clasp-deploy: Konto nimmsel23, Script-ID eingetragen', () => {
  const j = JSON.parse(readFileSync(path.join(dir, 'clasp-deploy.json'), 'utf8'))
  assert.equal(j.account, 'nimmsel23')
  assert.match(j.scriptId, /^[A-Za-z0-9_-]{20,}$/)
  assert.notEqual(j.scriptId, 'HIER_DIE_SCRIPT_ID_EINTRAGEN')
})

test('Überschrift, Pfad und Sammler', () => {
  const { ctx } = umgebung()
  assert.equal(ctx.ersteUeberschrift_('---\ntitel: x\n---\n\n# Entscheidung Firestore\n\nText'), 'Entscheidung Firestore')
  assert.equal(ctx.ersteUeberschrift_('kein Titel\n'), '')
  assert.equal(ctx.istEntscheidungsPfad_('org/DECISIONS/2026-12-07-foo.md'), true)
  assert.equal(ctx.istEntscheidungsPfad_('cto/how-to/deploy.md'), true)
  assert.equal(ctx.istEntscheidungsPfad_('cto/bild.png'), false)
  assert.equal(ctx.istEntscheidungsPfad_('docs/cto/nein.md'), false)
  assert.equal(ctx.dateiGeaendert_('removed'), false)
  assert.equal(ctx.dateiGeaendert_('renamed'), true)

  const seit = '2026-11-30T00:00:00Z'
  const roh = [
    {
      sha: 'aaa1111bbbb',
      commitUrl: 'https://github.com/nimmsel23/vos/commit/aaa1111bbbb',
      datum: '2026-12-06T10:00:00Z',
      dateien: [
        { pfad: 'org/DECISIONS/wahl.md', status: 'modified' },
        { pfad: 'org/DECISIONS/alt.md', status: 'removed' },
        { pfad: 'README.md', status: 'modified' },
      ],
      texte: { 'org/DECISIONS/wahl.md': '# Wochenwahl\n' },
    },
    {
      sha: 'ccc2222dddd',
      datum: '2026-12-01T10:00:00Z',
      dateien: [{ pfad: 'org/DECISIONS/wahl.md', status: 'added' }],
      texte: { 'org/DECISIONS/wahl.md': '# Ältere Fassung\n' },
    },
    {
      sha: 'old0000',
      datum: '2026-10-01T10:00:00Z',
      dateien: [{ pfad: 'cto/verfallen.md', status: 'added' }],
      texte: { 'cto/verfallen.md': '# Zu alt\n' },
    },
  ]
  const liste = ctx.entscheidungenSammeln_(roh, { seit, repo: 'nimmsel23/vos', max: 15 })
  assert.equal(liste.length, 1)
  assert.equal(liste[0].titel, 'Wochenwahl')
  assert.equal(liste[0].shaKurz, 'aaa1111')
  assert.equal(liste[0].url, 'https://github.com/nimmsel23/vos/blob/aaa1111bbbb/org/DECISIONS/wahl.md')
})

test('Wochenliste deckelt auf 15 Punkte, Dateien vor Issues', () => {
  const { ctx } = umgebung()
  const dateien = []
  for (let i = 0; i < 12; i++) dateien.push({ titel: 'D' + i, pfad: 'cto/d' + i + '.md', shaKurz: 'abc', url: 'https://example/' + i })
  const issues = []
  for (let i = 0; i < 8; i++) issues.push({ nummer: i, title: 'Issue ' + i, url: 'https://github.com/nimmsel23/vos/issues/' + i })
  const aus = ctx.wochenAuswahl_(dateien, issues, 15)
  assert.equal(aus.dateien.length, 12)
  assert.equal(aus.issues.length, 3)
  assert.equal(aus.rest, 5)
  const text = ctx.wochenText_(aus, 'nimmsel23/vos', 'main')
  assert.match(text, /Entscheidungs- und How-to-Dateien/)
  assert.match(text, /Label „owner-gate“/)
  assert.match(text, /5 weitere/)
})

function mail(teil) {
  return {
    von: '',
    an: 'nimmsel23@gmail.com',
    cc: '',
    bcc: '',
    delivered: '',
    betreff: '',
    text: '',
    datum: '2026-12-07T07:00:00Z',
    link: 'https://mail.google.com/mail/u/0/#all/thread1',
    ...teil,
  }
}

test('Signale: echte Störungen rein, Erfolg und Preview raus, Dedupe je Repo', () => {
  const { ctx } = umgebung()
  const seit = '2026-12-06T08:00:00Z'
  const liste = [
    mail({
      von: 'notifications@github.com',
      betreff: '[nimmsel23/vos] Run failed: Check (main)',
      text: 'Branch: main',
      datum: '2026-12-07T06:00:00Z',
      link: 'https://mail.google.com/mail/u/0/#all/alt',
    }),
    mail({
      von: 'notifications@github.com',
      betreff: '[nimmsel23/vos] Run failed: Check (main)',
      text: 'Branch: main',
      datum: '2026-12-07T07:30:00Z',
      link: 'https://mail.google.com/mail/u/0/#all/neu',
    }),
    mail({
      von: 'notifications@github.com',
      betreff: '[nimmsel23/coach-dev] Run failed: Check (codex/foo)',
      text: 'Branch: codex/foo',
    }),
    mail({
      von: 'notifications@github.com',
      betreff: '[nimmsel23/vos] Run succeeded: Check (main)',
    }),
    mail({
      von: 'notifications@github.com',
      betreff: '[Vital-OS/coach-dev] Run failed: CI (pull/145/merge)',
    }),
    mail({
      von: 'notifications@vercel.com',
      betreff: 'Failed production deployment of coach',
      text: 'Environment: Production',
      link: 'https://mail.google.com/mail/u/0/#all/vercel',
    }),
    mail({
      von: 'notifications@vercel.com',
      betreff: 'Failed preview deployment of coach',
      text: 'Preview',
    }),
    mail({
      von: 'notifications@vercel.com',
      betreff: 'Deployment ready: coach',
      text: 'Production',
    }),
    mail({
      von: 'firebase-noreply@google.com',
      an: 'nimmsel23@gmail.com',
      betreff: '[Firebase] Alert: Fehler in Cloud Function',
      text: 'Project: fitness-aos',
    }),
    mail({
      von: 'notifications@github.com',
      betreff: '[nimmsel23/vos] Dependabot alert: lodash',
    }),
    mail({
      von: 'billing@github.com',
      betreff: 'Payment failed for your GitHub account',
      text: 'payment failed',
    }),
    mail({
      von: 'billing@github.com',
      betreff: 'Payment failed reminder',
      text: 'payment failed',
      datum: '2026-12-07T09:00:00Z',
    }),
    mail({
      von: 'wer@example.com',
      an: 'nimmsel23+ceo@gmail.com',
      betreff: '[CEO] Wochenstart',
      link: 'https://mail.google.com/mail/u/0/#all/ceo',
    }),
    mail({
      von: 'wer@example.com',
      an: 'nimmsel23+ceo@gmail.com',
      betreff: '[CEO-DISPATCH] Pipeline',
    }),
    mail({
      von: 'wer@example.com',
      an: 'andere@example.com',
      betreff: '[CEO] nicht für dieses Postfach',
    }),
    mail({
      von: 'news@example.com',
      betreff: 'Wochenrückblick',
      text: 'alles gut',
    }),
    mail({
      von: 'notifications@github.com',
      betreff: '[nimmsel23/vos] Run failed: Check (master)',
      datum: '2026-12-05T07:00:00Z',
    }),
  ]
  const aus = ctx.signaleFiltern_(liste, seit, 15)
  const arten = aus.gezeigt.map((t) => t.art).sort()
  assert.equal(JSON.stringify(arten), JSON.stringify(['billing', 'ceo', 'ceo', 'cloud', 'github-actions', 'security', 'vercel']))
  const gh = aus.gezeigt.find((t) => t.art === 'github-actions')
  assert.equal(gh.link, 'https://mail.google.com/mail/u/0/#all/neu')
  assert.match(gh.zeile, /nimmsel23\/vos/)
  assert.match(gh.zeile, /main/)
  const billing = aus.gezeigt.filter((t) => t.schluessel === 'billing:github')
  assert.equal(billing.length, 1)
  assert.match(ctx.signaleText_(aus, '06.12.2026 09:00'), /mail\.google\.com/)
  assert.equal(aus.rest, 0)
})

test('Suchanfrage: Standard enthält CEO und Run failed, override bleibt', () => {
  const { ctx } = umgebung()
  const q = ctx.signalSuchquery_('', '2026/12/06')
  assert.match(q, /nimmsel23\+ceo@gmail.com/)
  assert.match(q, /\[CEO-DISPATCH\]/)
  assert.match(q, /Run failed/)
  assert.match(q, /subject:main/)
  assert.match(q, /-subject:preview/)
  assert.match(q, /after:2026\/12\/06/)
  assert.equal(ctx.signalSuchquery_('subject:eigen after:2020/01/01', '2026/12/06'), 'subject:eigen after:2020/01/01')
})

function githubAntworten(extra) {
  const sha = 'abc1234def5678'
  return (url) => {
    if (extra && extra(url)) return extra(url)
    if (url.includes('/commits?') && url.includes('path=org%2FDECISIONS')) {
      return { body: [{ sha, html_url: 'https://github.com/nimmsel23/vos/commit/' + sha, commit: { committer: { date: '2026-12-06T10:00:00Z' } } }] }
    }
    if (url.includes('/commits?') && url.includes('path=cto')) return { body: [] }
    if (url.includes('/commits/' + sha)) {
      return {
        body: {
          sha,
          html_url: 'https://github.com/nimmsel23/vos/commit/' + sha,
          commit: { committer: { date: '2026-12-06T10:00:00Z' } },
          files: [
            { filename: 'org/DECISIONS/wahl.md', status: 'added' },
            { filename: 'org/DECISIONS/weg.md', status: 'removed' },
            { filename: 'sonst/nein.md', status: 'modified' },
          ],
        },
      }
    }
    if (url.includes('/contents/')) return { body: '# Wahl der Woche\n\nText' }
    if (url.includes('/repos/nimmsel23/vos') && !url.includes('/commits') && !url.includes('/contents') && !url.includes('/issues?')) {
      return { body: { private: true, default_branch: 'main' } }
    }
    if (url.includes('/issues?') && url.includes('labels=owner-gate')) {
      return { body: [
        { number: 9, title: 'Hosting', html_url: 'https://github.com/nimmsel23/vos/issues/9' },
        { number: 10, title: 'ist ein PR', html_url: 'x', pull_request: {} },
      ] }
    }
    return null
  }
}

test('Wochenliste mailt nur Daniel, nur bei Treffern, ohne Schlüssel im Text', () => {
  const leer = umgebung({
    props: { DANIEL_EMAIL: 'Daniel@Example.org', GITHUB_TOKEN: 'ghp_GEHEIMGEHEIM', DRY_RUN: 'false' },
    antworten: (url) => (url.includes('/commits?') || url.includes('/issues?') ? { body: [] } : null),
  })
  leer.ctx.wochenlisteTechnik()
  assert.equal(leer.mails.length, 0)

  const voll = umgebung({
    props: { DANIEL_EMAIL: 'Daniel@Example.org', GITHUB_TOKEN: 'ghp_GEHEIMGEHEIM', DRY_RUN: 'false' },
    antworten: githubAntworten(),
  })
  voll.ctx.wochenlisteTechnik()
  assert.equal(voll.mails.length, 1)
  assert.equal(voll.mails[0].to, 'daniel@example.org')
  assert.equal(voll.mails[0].subject, '[CTO] Technik-Entscheidungen der Woche')
  assert.match(voll.mails[0].body, /Wahl der Woche/)
  assert.match(voll.mails[0].body, /#9 Hosting/)
  assert.doesNotMatch(voll.mails[0].body, /#10/)
  assert.match(voll.mails[0].body, /Label „owner-gate“ in nimmsel23\/vos/)
  assert.match(voll.mails[0].body, /abc1234/)
  assert.ok(!/GEHEIM/.test(voll.mails[0].body))
  assert.equal(voll.labelAenderungen.length, 0)

  const nurIssues = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org', GITHUB_TOKEN: 'ghp_GEHEIMGEHEIM', DRY_RUN: 'false' },
    antworten: (url) => {
      if (url.includes('/commits?')) return { body: [] }
      if (url.includes('/issues?')) return { body: [{ number: 4, title: 'Offen', html_url: 'https://github.com/nimmsel23/vos/issues/4' }] }
      return null
    },
  })
  nurIssues.ctx.wochenlisteTechnik()
  assert.equal(nurIssues.mails.length, 1)
  assert.match(nurIssues.mails[0].body, /#4 Offen/)
  assert.match(nurIssues.mails[0].body, /Keine neue oder geänderte Entscheidungsdatei/)

  const issuesKaputt = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org', GITHUB_TOKEN: 'ghp_GEHEIMGEHEIM', DRY_RUN: 'false' },
    antworten: (url) => (url.includes('/issues?') ? { code: 403, body: 'nein' } : githubAntworten()(url)),
  })
  issuesKaputt.ctx.wochenlisteTechnik()
  assert.equal(issuesKaputt.mails.length, 1)
  assert.match(issuesKaputt.mails[0].body, /Wahl der Woche/)
  assert.doesNotMatch(issuesKaputt.mails[0].body, /owner-gate/)
})

test('Tages-Signale: eine Digest-Mail, Gmail-Link, kein Label, Zeitstempel nur scharf', () => {
  const threads = [{
    id: 'thr9',
    messages: [
      { von: 'notifications@github.com', an: 'nimmsel23@gmail.com', betreff: '[nimmsel23/vos] Run failed: Check (main)', text: 'Branch: main', datum: '2026-12-07T07:00:00Z' },
      { von: 'notifications@github.com', an: 'nimmsel23@gmail.com', betreff: '[nimmsel23/vos] Run succeeded: Check (main)', text: '', datum: '2026-12-07T07:05:00Z' },
      { von: 'bot@example.com', an: 'nimmsel23+ceo@gmail.com', betreff: '[CEO-DISPATCH] Montag', text: 'kurz', datum: '2026-12-07T06:00:00Z' },
    ],
  }]
  const scharf = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org', DRY_RUN: 'false' },
    threads,
  })
  scharf.ctx.tagesSignale()
  assert.equal(scharf.mails.length, 1)
  assert.equal(scharf.mails[0].to, 'daniel@example.org')
  assert.equal(scharf.mails[0].subject, '[CTO] Signale')
  assert.match(scharf.mails[0].body, /#all\/thr9/)
  assert.match(scharf.mails[0].body, /CEO-Postfach/)
  assert.match(scharf.mails[0].body, /Run failed/)
  assert.ok(!/Run succeeded/.test(scharf.mails[0].body))
  assert.ok(scharf.store.SIGNALE_ZULETZT)
  assert.equal(scharf.labelAenderungen.length, 0)
  assert.equal(scharf.loeschungen.length, 0)

  const probe = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org' },
    threads,
  })
  probe.ctx.tagesSignale()
  assert.equal(probe.mails.length, 0)
  assert.equal(probe.store.SIGNALE_ZULETZT, undefined)
  assert.ok(probe.logs.some((z) => /nicht verschickt/.test(z)))
})

test('Ohne Treffer keine Signal-Mail, Stempel wird trotzdem gesetzt', () => {
  const env = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org', DRY_RUN: 'false' },
    threads: [{ id: 't', messages: [{ von: 'a@b.c', an: 'x', betreff: 'Hallo', text: '', datum: '2026-12-07T07:00:00Z' }] }],
  })
  env.ctx.tagesSignale()
  assert.equal(env.mails.length, 0)
  assert.ok(env.store.SIGNALE_ZULETZT)
})

test('Signal-Suche blättert und lässt den Stempel stehen, wenn das Fenster nicht zu Ende gelesen ist', () => {
  const threads = []
  for (let i = 0; i < 4; i++) {
    threads.push({
      id: 'n' + i,
      messages: [{
        von: 'notifications@github.com',
        an: 'nimmsel23@gmail.com',
        betreff: '[nimmsel23/vos] Run failed: Check (codex/pr-' + i + ')',
        text: '',
        datum: '2026-12-07T0' + (8 - i) + ':00:00Z',
      }],
    })
  }
  threads.push({
    id: 'echt',
    messages: [{
      von: 'notifications@github.com',
      an: 'nimmsel23@gmail.com',
      betreff: '[nimmsel23/vos] Run failed: Check (main)',
      text: 'Branch: main',
      datum: '2026-12-07T04:00:00Z',
    }],
  })
  const env = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org', DRY_RUN: 'false' },
    threads,
  })
  env.ctx.CTO_WACHE.MAX_THREADS = 2
  env.ctx.CTO_WACHE.MAX_SUCHSEITEN = 1
  env.ctx.tagesSignale()
  assert.equal(env.mails.length, 0)
  assert.equal(env.store.SIGNALE_ZULETZT, undefined)

  const weiter = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org', DRY_RUN: 'false' },
    threads,
  })
  weiter.ctx.CTO_WACHE.MAX_THREADS = 2
  weiter.ctx.CTO_WACHE.MAX_SUCHSEITEN = 5
  weiter.ctx.tagesSignale()
  assert.equal(weiter.mails.length, 1)
  assert.match(weiter.mails[0].body, /#all\/echt/)
  assert.ok(weiter.store.SIGNALE_ZULETZT)
})

test('Alte Mail im selben Thread beendet die Suche nicht', () => {
  const env = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org', DRY_RUN: 'false' },
    threads: [
      {
        id: 'alt',
        messages: [
          { von: 'notifications@github.com', an: 'nimmsel23@gmail.com', betreff: '[nimmsel23/vos] Run failed: Check (codex/alt)', text: '', datum: '2026-12-01T10:00:00Z' },
          { von: 'notifications@github.com', an: 'nimmsel23@gmail.com', betreff: '[nimmsel23/vos] Run failed: Check (codex/alt)', text: '', datum: '2026-12-07T10:00:00Z' },
        ],
      },
      {
        id: 'spaet',
        messages: [
          { von: 'notifications@github.com', an: 'nimmsel23@gmail.com', betreff: '[nimmsel23/vos] Run failed: Check (main)', text: 'Branch: main', datum: '2026-12-07T08:00:00Z' },
        ],
      },
    ],
  })
  env.ctx.CTO_WACHE.MAX_THREADS = 1
  env.ctx.CTO_WACHE.MAX_SUCHSEITEN = 4
  env.ctx.tagesSignaleLauf_()
  assert.equal(env.mails.length, 1)
  assert.match(env.mails[0].body, /#all\/spaet/)
  assert.ok(env.store.SIGNALE_ZULETZT)
  assert.equal(env.store.SIGNALE_CURSOR, undefined)
})

test('Abgeschnittener Lauf liest beim nächsten Mal älter weiter und nicht noch einmal von vorn', () => {
  const threads = [
    { id: 'neu', messages: [{ von: 'notifications@github.com', an: 'nimmsel23@gmail.com', betreff: '[nimmsel23/vos] Run failed: Check (main)', text: 'Branch: main', datum: '2026-12-07T10:00:00Z' }] },
    { id: 'alt', messages: [{ von: 'notifications@github.com', an: 'nimmsel23@gmail.com', betreff: '[Vital-OS/coach-dev] Run failed: Check (master)', text: 'Branch: master', datum: '2026-12-07T06:00:00Z' }] },
  ]
  const env = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org', DRY_RUN: 'false' },
    threads,
  })
  env.ctx.CTO_WACHE.MAX_THREADS = 1
  env.ctx.CTO_WACHE.MAX_SUCHSEITEN = 1
  env.ctx.tagesSignaleLauf_()
  assert.equal(env.mails.length, 1)
  assert.match(env.mails[0].body, /#all\/neu/)
  assert.ok(!/spaet|#all\/alt/.test(env.mails[0].body))
  assert.equal(env.store.SIGNALE_ZULETZT, undefined)
  assert.ok(env.store.SIGNALE_CURSOR)
  assert.ok(env.store.SIGNALE_ZIEL)

  env.ctx.CTO_WACHE.MAX_SUCHSEITEN = 4
  env.ctx.tagesSignaleLauf_()
  assert.equal(env.mails.length, 2)
  assert.match(env.mails[1].body, /#all\/alt/)
  assert.ok(!/#all\/neu/.test(env.mails[1].body))
  assert.ok(env.store.SIGNALE_ZULETZT)
  assert.equal(env.store.SIGNALE_CURSOR, undefined)
})

test('Commits ohne Markdown verdrängen keine Entscheidungsdatei', () => {
  const liste = []
  for (let i = 0; i < 40; i++) {
    const sha = 'js' + String(i).padStart(4, '0')
    const stunde = String(23 - Math.floor(i / 4)).padStart(2, '0')
    liste.push({
      sha,
      html_url: 'https://github.com/nimmsel23/vos/commit/' + sha,
      commit: { committer: { date: '2026-12-06T' + stunde + ':00:00Z' } },
      files: [{ filename: 'cto/src/datei' + i + '.js', status: 'modified' }],
    })
  }
  const md = {
    sha: 'md0001aaa',
    html_url: 'https://github.com/nimmsel23/vos/commit/md0001aaa',
    commit: { committer: { date: '2026-12-01T10:00:00Z' } },
    files: [{ filename: 'cto/how-to/entscheidung.md', status: 'added' }],
  }
  liste.push(md)
  const env = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org', GITHUB_TOKEN: 'ghp_GEHEIMGEHEIM', DRY_RUN: 'false' },
    antworten: (url) => {
      if (url.includes('/commits?') && url.includes('path=cto') && !url.includes('page=2')) return { body: liste.map(({ files, ...c }) => c) }
      if (url.includes('/commits?')) return { body: [] }
      const treffer = liste.find((c) => url.includes('/commits/' + c.sha))
      if (treffer) return { body: treffer }
      if (url.includes('/contents/')) return { body: '# Entscheidung unter cto\n' }
      return null
    },
  })
  env.ctx.wochenlisteTechnik()
  assert.equal(env.mails.length, 1)
  assert.match(env.mails[0].body, /Entscheidung unter cto/)
  assert.match(env.mails[0].body, /cto\/how-to\/entscheidung\.md/)
})

test('Trigger: Mo 16:00 und Werktag 08:30, fremde Handler bleiben, zweiter Lauf doppelt nicht', () => {
  const { ctx } = umgebung({ props: { DANIEL_EMAIL: 'daniel@example.org' } })
  ctx.ScriptApp.__t.push({ fn: 'fremd', getHandlerFunction: () => 'fremd' })
  ctx.triggerEinrichten()
  ctx.triggerEinrichten()
  const liste = ctx.ScriptApp.getProjectTriggers()
  assert.ok(liste.some((t) => t.fn === 'fremd'))
  const eigene = liste.filter((t) => t.fn !== 'fremd')
  assert.equal(eigene.length, 6)
  const woche = eigene.find((t) => t.fn === 'wochenlisteTechnik')
  assert.equal(woche.tag, 'MONDAY')
  assert.equal(woche.h, 16)
  assert.equal(woche.m, 0)
  assert.equal(woche.zone, 'Europe/Vienna')
  const tage = eigene.filter((t) => t.fn === 'tagesSignale')
  assert.deepEqual(tage.map((t) => t.tag), ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'])
  assert.ok(tage.every((t) => t.h === 8 && t.m === 30 && t.zone === 'Europe/Vienna'))
})

test('einrichtungPruefen schreibt nur ins Log und prüft die APIs', () => {
  const env = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org', GITHUB_TOKEN: 'ghp_GEHEIMGEHEIM' },
    antworten: (url) => {
      if (url === 'https://api.github.com/repos/nimmsel23/vos') return { body: { private: true, default_branch: 'main' } }
      if (url.includes('/issues?')) return { body: [{ number: 1, title: 'x', html_url: 'y' }] }
      return null
    },
  })
  env.ctx.einrichtungPruefen()
  assert.equal(env.mails.length, 0)
  assert.ok(env.logs.some((z) => /GitHub: erreichbar/.test(z)))
  assert.ok(env.logs.some((z) => /Owner-Issues \(owner-gate\): 1 offen/.test(z)))
  assert.ok(!env.logs.some((z) => /linear/i.test(z)))
  assert.ok(env.logs.some((z) => /Gmail: erreichbar/.test(z)))
  assert.ok(!env.logs.some((z) => /GEHEIM|geheim-id/.test(z)))
})

test('API-Fehler maskiert den Schlüssel und mailt höchstens mit Pause', () => {
  const env = umgebung({
    props: { DANIEL_EMAIL: 'daniel@example.org', GITHUB_TOKEN: 'ghp_GEHEIMGEHEIM', DRY_RUN: 'false' },
    antworten: () => ({ code: 401, body: 'bad token ghp_GEHEIMGEHEIM' }),
  })
  env.ctx.wochenlisteTechnik()
  env.ctx.wochenlisteTechnik()
  assert.equal(env.mails.length, 1)
  assert.match(env.mails[0].subject, /Lauf fehlgeschlagen/)
  assert.ok(!/GEHEIM/.test(env.mails[0].body))
  assert.equal(env.mails[0].to, 'daniel@example.org')
})
