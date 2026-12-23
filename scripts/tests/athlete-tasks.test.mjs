import test from 'node:test'
import assert from 'node:assert/strict'
import { openTasks } from '../../src/app/athleteData.js'

test('only a confirmed client reply closes the matching coach assignment', () => {
  const task = { senderRole: 'coach', id: 'one', body: 'Aufgabe · Gehen' }
  const reply = { senderRole: 'client', body: 'Erledigt · one · Gehen' }
  assert.deepEqual(openTasks([task, { ...task, senderRole: 'client' }, { ...reply, pending: true }]), [task])
  const repeat = { ...task, id: 'two' }
  assert.deepEqual(openTasks([repeat, reply, task]), [repeat])
})
