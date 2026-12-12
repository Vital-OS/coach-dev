import test from 'node:test'
import assert from 'node:assert/strict'
import {
  filterPrograms,
  summarizeProgram,
  buildTemplateFromSession,
  buildAssignments,
  summarizeAssignmentResults,
} from './programLibrary.js'

test('filterPrograms: leere Suche liefert alles, Begriffe matchen name/goal/description', () => {
  const programs = [
    { name: 'Kraft Aufbau', goal: 'Hypertrophie', description: 'Oberkörper Fokus' },
    { name: ' movilidad', goal: '', description: '' },
    { name: 'Beine', goal: 'kraft', description: 'schwer' },
  ]
  assert.equal(filterPrograms(programs, '').length, 3)
  assert.equal(filterPrograms(programs, '  ').length, 3)
  assert.deepEqual(
    filterPrograms(programs, 'kraft').map((p) => p.name),
    ['Kraft Aufbau', 'Beine'],
  )
  assert.deepEqual(
    filterPrograms(programs, 'hypertrophie oberkörper').map((p) => p.name),
    ['Kraft Aufbau'],
  )
  assert.equal(filterPrograms(programs, 'gibtsnicht').length, 0)
  assert.deepEqual(filterPrograms(null, 'x'), [])
})

test('summarizeProgram: Defaults und Published-Logik', () => {
  assert.deepEqual(
    summarizeProgram({ workouts: [{}, {}], durationWeeks: 8, headVersion: 3, publishedAt: '2026-12-01' }),
    {
      workoutCount: 2,
      durationWeeks: 8,
      headVersion: 3,
      isPublished: true,
      publishedAt: '2026-12-01',
    },
  )
  const draft = summarizeProgram({})
  assert.equal(draft.workoutCount, 0)
  assert.equal(draft.durationWeeks, 1)
  assert.equal(draft.isPublished, false)
})

test('buildTemplateFromSession: leitet Satzvorgaben aus den geloggten Sätzen ab', () => {
  const session = {
    exercises: [
      {
        exercise_id: '041',
        name: 'Bankdrücken',
        setsArray: [
          { reps: 10, weight: 60 },
          { reps: 8, weight: 65 },
          { reps: 8, weight: 65 },
        ],
        rest_seconds: 120,
      },
      { exercise_id: '999', name: 'Ohne Sätze' }, // wird übersprungen
      { exercise_id: '022', name: 'Schulter', sets: [{ reps: 12 }, { reps: 12 }] },
    ],
  }
  const tpl = buildTemplateFromSession(session, { name: '  Push A  ' })
  assert.equal(tpl.name, 'Push A')
  assert.equal(tpl.exercises.length, 2)
  assert.deepEqual(tpl.exercises[0], {
    exercise_id: '041',
    name: 'Bankdrücken',
    target_sets: 3,
    target_reps: '8-10',
    rest_seconds: 120,
    weight_type: 'kg',
    notes: null,
    order: 0,
  })
  assert.equal(tpl.exercises[1].target_reps, '12')
  assert.equal(tpl.exercises[1].target_sets, 2)
  assert.equal(tpl.exercises[1].rest_seconds, 90) // Default
})

test('buildTemplateFromSession: Fehler ohne Name oder ohne Sätze', () => {
  assert.throws(() => buildTemplateFromSession({ exercises: [{ setsArray: [{ reps: 5 }] }] }, { name: ' ' }), /Name/)
  assert.throws(() => buildTemplateFromSession({ exercises: [] }, { name: 'x' }), /keine Übungen/)
  assert.throws(() => buildTemplateFromSession(null, { name: 'x' }), /keine Übungen/)
})

test('buildAssignments: validiert Published-Status, Duplikate und Startwoche', () => {
  const program = { headVersion: 2, durationWeeks: 10 }
  const ok = buildAssignments(program, [{ clientUid: 'a', startWeek: 3, note: 'Leicht starten' }, { clientUid: 'b' }])
  assert.equal(ok.errors.length, 0)
  assert.deepEqual(ok.assignments, [
    { clientUid: 'a', startWeek: 3, note: 'Leicht starten' },
    { clientUid: 'b', startWeek: null, note: null },
  ])

  const bad = buildAssignments(program, [
    { clientUid: 'a', startWeek: 11 },
    { clientUid: 'a' },
    { clientUid: '' },
    { clientUid: 'c', startWeek: 1 },
  ])
  assert.equal(bad.assignments.length, 1)
  assert.equal(bad.assignments[0].clientUid, 'c')
  assert.equal(bad.errors.length, 3)
  assert.match(bad.errors[0].message, /Startwoche/)
  assert.match(bad.errors[1].message, /mehrfach/)
  assert.match(bad.errors[2].message, /Klient fehlt/)

  const unpublished = buildAssignments({ headVersion: 0 }, [{ clientUid: 'a' }])
  assert.equal(unpublished.assignments.length, 0)
  assert.match(unpublished.errors[0].message, /veröffentlicht/)
})

test('summarizeAssignmentResults: zählt Treffer und Fehler', () => {
  const summary = summarizeAssignmentResults([
    { ok: true, clientUid: 'a', assignedId: 'm1' },
    { ok: true, clientUid: 'b', assignedId: 'm2' },
    { ok: false, clientUid: 'c', error: 'Plan nicht gefunden.' },
  ])
  assert.equal(summary.assignedCount, 2)
  assert.equal(summary.failedCount, 1)
  assert.deepEqual(
    summary.assigned.map((a) => a.clientUid),
    ['a', 'b'],
  )
  assert.equal(summary.failed[0].error, 'Plan nicht gefunden.')
  assert.equal(summarizeAssignmentResults(null).assignedCount, 0)
})
