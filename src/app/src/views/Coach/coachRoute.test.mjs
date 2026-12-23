import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCoachHash, parseCoachHash } from './coachRoute.js'

const UID = 'WM4bgRvDGxXD7SJHo8yWqaKFRQo2'

test('leerer Hash öffnet das Dashboard (Default)', () => {
  assert.deepEqual(parseCoachHash(''), { sub: 'dashboard', client: '', detail: 'overview', date: '' })
  assert.deepEqual(parseCoachHash('#/unbekannt'), parseCoachHash(''))
})

test('Push-Einstellungen sind eine eigene Route', () => {
  assert.equal(parseCoachHash('#/push').sub, 'push')
  assert.equal(buildCoachHash({ sub: 'push' }), '#/push')
  assert.deepEqual(parseCoachHash(buildCoachHash({ sub: 'push' })), {
    sub: 'push',
    client: '',
    detail: 'overview',
    date: '',
  })
})

test('Sub-Tabs', () => {
  assert.equal(parseCoachHash('#/dashboard').sub, 'dashboard')
  assert.equal(parseCoachHash('#/catalog').sub, 'catalog')
  assert.equal(parseCoachHash('#/clients').sub, 'clients')
  assert.equal(parseCoachHash('#/clients').client, '')
})

test('Klient mit Detail-Tab und Datum', () => {
  assert.deepEqual(parseCoachHash(`#/clients/${UID}/insights?date=2026-10-15`), {
    sub: 'clients',
    client: UID,
    detail: 'insights',
    date: '2026-10-15',
  })
  assert.equal(parseCoachHash(`#/clients/${UID}`).detail, 'overview')
  assert.equal(parseCoachHash(`#/clients/${UID}/overview`).detail, 'overview')
  assert.equal(parseCoachHash(`#/clients/${UID}/quatsch`).detail, 'overview')
  assert.equal(parseCoachHash(`#/clients/${UID}?date=kein-datum`).date, '')
})

test('älterer Push-Link #/coach?client=… wird übersetzt', () => {
  assert.deepEqual(parseCoachHash(`#/coach?client=${UID}&date=2026-10-15`), {
    sub: 'clients',
    client: UID,
    detail: 'workouts',
    date: '2026-10-15',
  })
})

test('build und parse sind zueinander invers', () => {
  const routes = [
    { sub: 'inquiries', client: '', detail: 'overview', date: '' },
    { sub: 'catalog', client: '', detail: 'overview', date: '' },
    { sub: 'clients', client: '', detail: 'overview', date: '' },
    { sub: 'dashboard', client: '', detail: 'overview', date: '' },
    { sub: 'clients', client: UID, detail: 'overview', date: '' },
    { sub: 'clients', client: UID, detail: 'habits', date: '2026-10-15' },
    { sub: 'clients', client: 'uid mit/Sonderzeichen', detail: 'plan', date: '' },
  ]
  for (const route of routes) assert.deepEqual(parseCoachHash(buildCoachHash(route)), route)
})

test('Standard-Detail und Nicht-Klienten-Tabs bleiben kurz', () => {
  assert.equal(buildCoachHash({ sub: 'clients', client: UID }), `#/clients/${UID}`)
  assert.equal(buildCoachHash({ sub: 'catalog', client: UID, date: '2026-10-15' }), '#/catalog')
  assert.equal(buildCoachHash({ sub: 'nix' }), '#/dashboard')
  assert.equal(buildCoachHash({ sub: 'clients', client: UID, detail: 'overview' }), `#/clients/${UID}`)
})

test('Nachrichten sind pro Klient direkt verlinkbar', () => {
  const route = { sub: 'clients', client: UID, detail: 'messages', date: '' }
  assert.equal(buildCoachHash(route), `#/clients/${UID}/messages`)
  assert.deepEqual(parseCoachHash(buildCoachHash(route)), route)
})

test('nutrition draft deep link keeps selected client and area on reload', () => {
  const route = { sub: 'clients', client: UID, detail: 'nutrition', date: '' }
  assert.deepEqual(parseCoachHash(buildCoachHash(route)), route)
})
