import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildReviewDraft,
  combineTimelineItems,
  filterTimelineItems,
  formatAssessment,
  nextReviewState,
  validateTimelineInput,
} from './qualitativeTimeline.js'

const base = {
  kind: 'note',
  title: 'Fokus',
  body: 'Konkrete Beobachtung',
  occurredOn: '2026-12-20',
}

test('Validierung verlangt Text, Datum und bei Reviews einen gültigen Zeitraum', () => {
  assert.throws(() => validateTimelineInput({ ...base, body: '   ' }), /Text/)
  assert.throws(() => validateTimelineInput({ ...base, occurredOn: '20.12.2026' }), /Datum/)
  assert.throws(
    () =>
      validateTimelineInput({
        ...base,
        kind: 'review',
        title: 'Review',
        reviewFrom: '2026-12-21',
        reviewTo: '2026-12-20',
      }),
    /Zeitraum/,
  )
  const parsed = validateTimelineInput({
    ...base,
    kind: 'self_assessment',
    energy: 4,
    sleep: '',
    strain: 2,
  })
  assert.equal(parsed.energy, 4)
  assert.equal(parsed.sleep, null)
  assert.equal(parsed.status, 'approved')
})

test('Selbsteinschätzung formatiert ausschließlich vorhandene Werte', () => {
  assert.equal(
    formatAssessment({ energy: 4, sleep: null, strain: 2, bodyContact: null }),
    'Energie 4/5 · Belastung 2/5',
  )
  assert.equal(formatAssessment({}), '')
})

test('Zeitachse kombiniert und filtert Herkunft ohne Datenverlust', () => {
  const items = combineTimelineItems({
    journalItems: [{ id: 's1', type: 'workout', date: '2026-12-21', block: 'Push', notes: '5 Sätze' }],
    timelineEntries: [{ ...base, id: 't1' }],
  })
  assert.equal(items.length, 2)
  assert.equal(items[0].occurredOn, '2026-12-21')
  assert.equal(filterTimelineItems(items, { kind: 'fitness' }).length, 1)
  assert.equal(filterTimelineItems(items, { kind: 'note', from: '2026-12-19', to: '2026-12-20' }).length, 1)
  assert.equal(filterTimelineItems(items, { kind: 'all', from: '2026-12-22' }).length, 0)
})

test('Review-Status geht nach Bearbeitung zurück in den Entwurf', () => {
  assert.equal(nextReviewState({ kind: 'review' }, 'save'), 'draft')
  assert.equal(nextReviewState({ kind: 'review' }, 'edit'), 'draft')
  assert.equal(nextReviewState({ kind: 'review' }, 'approve'), 'approved')
})

test('Review-Entwurf enthält nur gezählte Quellen und keine erfundenen Einträge', () => {
  const draft = buildReviewDraft({
    from: '2026-12-14',
    to: '2026-12-29',
    sessions: [{ id: 'sessions/s1', sourcePath: 'fitness/u/sessions/s1' }],
    journalItems: [{ id: 'journal/j1', sourcePath: 'fitness/u/journal/j1' }],
    entries: [{ ...base, id: 't1', kind: 'milestone', title: 'Stabil trainiert' }],
  })
  assert.equal(draft.sources.length, 2)
  assert.match(draft.body, /1 Trainings-Sessions/)
  assert.match(draft.body, /Stabil trainiert/)
  assert.doesNotMatch(draft.body, /Vitalitätsscore/)
})
