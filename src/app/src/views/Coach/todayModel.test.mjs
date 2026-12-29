import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTodayView, daysBetween, targetHref } from './todayModel.js'

const TODAY = '2026-12-29'

test('daysBetween arbeitet ohne UTC-Zeitverschiebung auf reinen ISO-Daten', () => {
  assert.equal(daysBetween('2026-12-29', '2026-12-31'), 2)
  assert.equal(daysBetween('2026-12-29', '2026-12-27'), -2)
})

test('heutige Sessions werden geöffnet zuerst und dann nach Uhrzeit sortiert', () => {
  const view = buildTodayView({
    today: TODAY,
    manualItems: [
      { id: '3', kind: 'session', title: 'Spät', dueDate: TODAY, dueTime: '18:00', status: 'done' },
      { id: '2', kind: 'session', title: 'Mittag', dueDate: TODAY, dueTime: '12:00', status: 'open' },
      { id: '1', kind: 'session', title: 'Ohne Zeit', dueDate: TODAY, status: 'open' },
      { id: '4', kind: 'session', title: 'Abgesagt', dueDate: TODAY, dueTime: '08:00', status: 'cancelled' },
      { id: '5', kind: 'session', title: 'Morgen', dueDate: '2026-12-30', dueTime: '09:00' },
    ],
  })
  assert.deepEqual(
    view.sessions.map((s) => s.title),
    ['Mittag', 'Ohne Zeit', 'Spät'],
  )
  assert.equal(view.counts.sessions, 2)
})

test('Als Nächstes priorisiert überfällig, heute, Anfrage und kürzt auf drei', () => {
  const view = buildTodayView({
    today: TODAY,
    manualItems: [
      { id: 'later', kind: 'task', title: 'Später', dueDate: '2026-12-30' },
      { id: 'today', kind: 'task', title: 'Heute', dueDate: TODAY },
      { id: 'over', kind: 'task', title: 'Überfällig', dueDate: '2026-12-27' },
    ],
    inquiries: [{ id: 'in1', name: 'Neu', message: 'Frage', status: 'new', createdAt: 10 }],
  })
  assert.deepEqual(
    view.nextActions.map((item) => item.title),
    ['Überfällig', 'Heute', 'Frage'],
  )
  assert.equal(view.nextActions[0].reason, '2 Tage überfällig')
  assert.equal(view.nextActions[0].overdueDays, 2)
  assert.equal(view.nextActions[1].overdueDays, 0)
})

test('Anfragen sind nicht in manuellen Items und erledigte Anfragen werden ausgeblendet', () => {
  const view = buildTodayView({
    today: TODAY,
    manualItems: [{ id: 'm1', kind: 'task', title: 'Manuell', dueDate: TODAY }],
    inquiries: [
      { id: 'n1', name: 'Neu', status: 'new' },
      { id: 'h1', name: 'Erledigt', status: 'handled' },
      { id: 'c1', name: 'Abgesagt', status: 'cancelled' },
    ],
  })
  assert.equal(view.followups.filter((item) => item.origin === 'inquiry').length, 1)
  assert.equal(view.followups.length, 2)
})

test('Fehlende Profile und Links werden ohne erfundene Namen behandelt', () => {
  const view = buildTodayView({
    today: TODAY,
    manualItems: [
      { id: 'u1', kind: 'task', title: 'Ohne Profil', clientUid: 'uid-1', dueDate: TODAY },
      { id: 'u2', kind: 'task', title: 'Ohne Klient', dueDate: TODAY },
    ],
    profilesByUid: {},
  })
  assert.equal(view.nextActions.find((item) => item.title === 'Ohne Profil')?.clientName, 'Klient nicht zugeordnet')
  assert.equal(view.nextActions.find((item) => item.title === 'Ohne Klient')?.clientName, 'Ohne Klientenbezug')
  assert.equal(
    targetHref({ type: 'client', clientUid: 'uid 1', date: '2026-12-29' }),
    '#/clients/uid%201/workouts?date=2026-12-29',
  )
})
