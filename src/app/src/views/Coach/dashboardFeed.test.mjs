import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDashboardFeed } from './dashboardFeed.js'

const NOW = Date.parse('2026-12-12T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const UID_A = 'uidA'
const UID_B = 'uidB'

test('Feed vereint Nachrichten, Anfragen und Inaktive, sortiert nach Zeit', () => {
  const feed = buildDashboardFeed({
    unreadClients: [{ uid: UID_A, unread: 2, name: 'Anna' }],
    inquiries: [
      { id: 'i1', source: 'booking', name: 'Bob', createdAt: NOW - 1000 },
      { id: 'i2', source: 'website', name: 'Clara', createdAt: NOW - 5000 },
      { id: 'i3', source: 'website', name: 'Erledigt', handled: true, createdAt: NOW - 100 },
    ],
    activityByUid: { [UID_B]: { status: 'inactive', label: 'Inaktiv' } },
    profiles: { [UID_B]: { displayName: 'Ben' } },
    now: NOW,
  })
  assert.deepEqual(feed.counts, { fresh: 3, inactive: 1, total: 4 })
  // Nachricht (at = now) sortiert vor Buchung (NOW-1000) und Anfrage (NOW-5000)
  assert.equal(feed.items[0].type, 'message')
  assert.equal(feed.items[1].type, 'booking')
  assert.equal(feed.items[1].href, '#/inquiries')
  assert.equal(feed.items[2].type, 'inquiry')
  assert.equal(feed.sections.inactive[0].type, 'inactive')
  assert.equal(feed.sections.inactive[0].name, 'Ben')
  assert.ok(feed.sections.inactive[0].href.includes('/overview'))
  // erledigte Anfragen tauchen nicht auf
  assert.ok(!feed.items.some((i) => i.id === 'i3'))
})

test('Timestamps als Firestore-like { seconds } und ISO-String', () => {
  const feed = buildDashboardFeed({
    inquiries: [
      { id: 'a', createdAt: { seconds: Math.floor((NOW - 2000) / 1000) } },
      { id: 'b', createdAt: new Date(NOW - 1000).toISOString() },
    ],
    now: NOW,
  })
  assert.equal(feed.items[0].id, 'b')
  assert.equal(feed.items[1].id, 'a')
})

test('leere Eingaben liefern leeren Feed', () => {
  const feed = buildDashboardFeed({ now: NOW })
  assert.deepEqual(feed.counts, { fresh: 0, inactive: 0, total: 0 })
  assert.deepEqual(feed.items, [])
})

test('aktive Klienten (letzte 14 Tage) erscheinen in sections.active statt inactive', () => {
  const feed = buildDashboardFeed({
    activityByUid: {
      [UID_A]: {
        status: 'active',
        label: 'Aktiv · zuletzt heute',
        activities: [{ source: 'sixpack', label: '6Pack', detail: 'Tag 2', at: NOW - 1000, when: 'heute' }],
      },
      [UID_B]: { status: 'inactive', label: 'Inaktiv' },
    },
    profiles: { [UID_A]: { displayName: 'Matthias Mayer' } },
    now: NOW,
  })
  assert.equal(feed.sections.active.length, 1)
  assert.equal(feed.sections.active[0].uid, UID_A)
  assert.equal(feed.sections.active[0].name, 'Matthias Mayer')
  assert.equal(feed.sections.active[0].activities[0].detail, 'Tag 2')
  assert.equal(feed.sections.inactive.length, 1)
  assert.equal(feed.sections.inactive[0].uid, UID_B)
})
