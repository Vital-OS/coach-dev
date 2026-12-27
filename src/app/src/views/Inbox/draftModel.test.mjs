import assert from 'node:assert/strict'
import test from 'node:test'
import { applyForm, exerciseOf, isDirty, parseDraft, stringifyDraft, toForm } from './draftModel.js'

const wrapped = `name: inbox_dips
exercises:
  - exercise_id: dips
    display_name: Dips
    category: Kraft
    primary_muscles: [chest, triceps]
    coaching_notes: [A, B]
    source_selection: {wger: 12}
`

test('toForm: Listen werden CSV bzw. Zeilen', () => {
  const f = toForm(parseDraft(wrapped))
  assert.equal(f.primary_muscles, 'chest, triceps')
  assert.equal(f.coaching_notes, 'A\nB')
  assert.equal(f.description, '')
})

test('applyForm ändert nur geänderte Felder und lässt Quellen unberührt', () => {
  const doc = parseDraft(wrapped)
  const f = { ...toForm(doc), primary_muscles: 'chest, triceps, front_delts', coaching_notes: 'A\n\nC' }
  const out = parseDraft(stringifyDraft(applyForm(doc, f)))
  const ex = exerciseOf(out)
  assert.deepEqual(ex.primary_muscles, ['chest', 'triceps', 'front_delts'])
  assert.deepEqual(ex.coaching_notes, ['A', 'C'])
  assert.deepEqual(ex.source_selection, { wger: 12 })
  assert.equal(ex.description, undefined)
})

test('flacher Draft und Dirty-Erkennung', () => {
  const doc = parseDraft('display_name: X\nprimary_muscles: []\n')
  assert.equal(isDirty(doc, toForm(doc)), false)
  assert.equal(isDirty(doc, { ...toForm(doc), display_name: 'Y' }), true)
  assert.equal(exerciseOf(applyForm(doc, { ...toForm(doc), display_name: 'Y' })).display_name, 'Y')
})

test('Nicht-Objekt wird abgelehnt', () => assert.throws(() => parseDraft('- 1')))
