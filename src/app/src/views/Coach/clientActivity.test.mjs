import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clientActivity,
  extractSessionActivityValues,
  extractSixpackActivityValues,
  extractWorkoutActivityValues,
  INACTIVE_AFTER_MS,
} from './clientActivity.js'

const now = Date.parse('2026-11-24T12:00:00Z')
test('activity switches at exactly 14 elapsed days', () => {
  assert.equal(clientActivity(now - INACTIVE_AFTER_MS + 1, now).status, 'active')
  assert.equal(clientActivity(now - INACTIVE_AFTER_MS, now).status, 'inactive')
  assert.equal(clientActivity(now - 90 * 86400000, now).status, 'inactive')
})
test('missing, invalid and future activity stays unknown', () => {
  for (const value of [null, undefined, '', 'invalid', 0, now + 1]) {
    assert.equal(clientActivity(value, now).status, 'unknown')
  }
})
test('Firestore timestamps and ISO dates produce the same status', () => {
  const time = now - 3 * 86400000
  assert.deepEqual(clientActivity({ toMillis: () => time }, now), clientActivity(new Date(time).toISOString(), now))
  assert.match(clientActivity(time, now).label, /vor 3 Tagen/)
})
test('combines traction, 6pack, session and workout timestamps using the newest valid entry', () => {
  const oldTraction = now - 20 * 86400000
  const twoHoursAgo = now - 2 * 3600000
  const values = [
    oldTraction,
    ...extractSixpackActivityValues({ updatedAt: twoHoursAgo, lastCompletedOn: '2026-11-24' }),
    ...extractSessionActivityValues({ date: '2026-11-20', sessionGate: { endedAt: '2026-11-20T18:00:00Z' } }),
    ...extractWorkoutActivityValues({ started_at: '2026-11-18T10:00:00Z' }),
  ]
  const res = clientActivity(values, now)
  assert.equal(res.status, 'active')
  assert.equal(res.label, 'Aktiv · zuletzt heute')
})
