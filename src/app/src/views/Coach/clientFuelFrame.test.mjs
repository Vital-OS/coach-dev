import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  FRAME_FIELDS,
  pickAnswers,
  hasAnswers,
  changedKeys,
  toMillis,
  snapshotMs,
  buildTimeline,
} from './clientFuelFrame.js'

const answers = (over = {}) => ({
  whereNow: 'a',
  howGotHere: 'b',
  howFeel: 'c',
  whatWorking: 'd',
  whatNotWorking: 'e',
  ...over,
})

test('Fragen und pickAnswers: 5 Felder, getrimmt, Metafelder fallen weg', () => {
  assert.equal(FRAME_FIELDS.length, 5)
  const out = pickAnswers({ whereNow: ' x ', updated_at: 1, fremd: 'y' })
  assert.equal(out.whereNow, 'x')
  assert.equal(out.howFeel, '')
  assert.equal(Object.keys(out).length, 5)
})

test('hasAnswers und changedKeys', () => {
  assert.equal(hasAnswers(null), false)
  assert.equal(hasAnswers({ howFeel: ' ' }), false)
  assert.equal(hasAnswers({ howFeel: 'gut' }), true)
  assert.deepEqual(changedKeys(answers(), answers({ howFeel: 'neu' })), ['howFeel'])
})

test('toMillis und snapshotMs: Client-Zeit hat Vorrang', () => {
  assert.equal(toMillis({ seconds: 2 }), 2000)
  assert.equal(toMillis('kein Datum'), null)
  assert.equal(
    snapshotMs({ created_at_iso: '2026-12-27T00:00:00Z', created_at: { seconds: 1 } }),
    Date.parse('2026-12-27T00:00:00Z'),
  )
  assert.equal(snapshotMs({ created_at: { seconds: 3 } }), 3000)
})

test('buildTimeline: neueste zuerst, geänderte Antworten gegenüber dem Vorgänger', () => {
  const list = [
    { id: 'alt', answers: answers(), created_at_iso: '2026-11-01T00:00:00Z' },
    { id: 'neu', answers: answers({ howFeel: 'x', whatWorking: 'y' }), created_at_iso: '2026-12-01T00:00:00Z' },
  ]
  const [neu, alt] = buildTimeline(list)
  assert.equal(neu.id, 'neu')
  assert.deepEqual(neu.changed, ['howFeel', 'whatWorking'])
  assert.equal(alt.changed, null)
})
