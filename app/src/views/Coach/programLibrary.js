// Reine Logik für die Programm-Bibliothek (#203) — ohne Firestore/React,
// damit sie mit `node --test` prüfbar ist (siehe programLibrary.test.mjs).
//
// Die Persistenz liegt in plan-dev (programStore.js, gepinntes Submodul);
// dieses Modul kapselt nur Entscheidungen: Suche, Vorlagen aus Sessions,
// Multi-Assign-Validierung und Ergebnis-Zusammenfassung.

// Suche über Name, Ziel und Beschreibung (case-insensitive, begriffe via Leerzeichen).
export function filterPrograms(programs, query) {
  const items = Array.isArray(programs) ? programs : []
  const terms = String(query || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  if (!terms.length) return items
  return items.filter((p) => {
    const hay = `${p.name || ''} ${p.goal || ''} ${p.description || ''}`.toLowerCase()
    return terms.every((t) => hay.includes(t))
  })
}

// Anzeige-Metadaten für ein Programm der Bibliothek.
export function summarizeProgram(program = {}) {
  const workouts = Array.isArray(program.workouts) ? program.workouts : []
  const headVersion = Number(program.headVersion) || 0
  return {
    workoutCount: workouts.length,
    durationWeeks: Math.max(1, Number(program.durationWeeks) || 1),
    headVersion,
    isPublished: headVersion > 0,
    publishedAt: program.publishedAt || null,
  }
}

// Ein Session-Exercise wird zu einem Routine-Exercise (Vorlagen-Payload).
// Satzvorgaben kommen aus den geloggten Sätzen (reps als Bereich bzw. fixer Wert).
function sessionExerciseToTemplate(exercise = {}, order = 0) {
  const sets =
    Array.isArray(exercise.setsArray) && exercise.setsArray.length
      ? exercise.setsArray
      : Array.isArray(exercise.sets)
        ? exercise.sets
        : []
  const reps = sets.map((s) => Number(s.reps)).filter((r) => Number.isFinite(r) && r > 0)
  let targetReps = '8-12'
  if (reps.length) {
    const min = Math.min(...reps)
    const max = Math.max(...reps)
    targetReps = min === max ? String(min) : `${min}-${max}`
  }
  return {
    exercise_id: exercise.exercise_id ?? null,
    name: exercise.name || exercise.exercise_id || 'Übung',
    target_sets: sets.length || 3,
    target_reps: targetReps,
    rest_seconds: Number.isFinite(Number(exercise.rest_seconds)) ? Math.max(0, Number(exercise.rest_seconds)) : 90,
    weight_type: exercise.weight_type || 'kg',
    notes: exercise.notes ?? null,
    order,
  }
}

// Session → Workout-Vorlage: Übungen mit Sätzen übernehmen, Rest/Wdh. ableiten.
export function buildTemplateFromSession(session, { name } = {}) {
  const cleanName = String(name || '').trim()
  if (!cleanName) throw new Error('Gib der Vorlage einen Namen.')
  const exercises = (Array.isArray(session?.exercises) ? session.exercises : []).filter(
    (ex) => (Array.isArray(ex?.setsArray) && ex.setsArray.length) || (Array.isArray(ex?.sets) && ex.sets.length),
  )
  if (!exercises.length) throw new Error('Die Session enthält keine Übungen mit Sätzen.')
  return {
    name: cleanName.slice(0, 120),
    exercises: exercises.map((ex, i) => sessionExerciseToTemplate(ex, i)),
  }
}

// Multi-Assign: Auswahl [{ clientUid, startWeek, note }] gegen ein Programm
// validieren. startWeek ist optional (1..durationWeeks), note optional.
export function buildAssignments(program, selections) {
  const summary = summarizeProgram(program)
  if (!summary.isPublished) {
    return {
      assignments: [],
      errors: [{ clientUid: null, message: 'Das Programm muss zuerst veröffentlicht werden (Version > 0).' }],
    }
  }
  const items = Array.isArray(selections) ? selections : []
  const assignments = []
  const errors = []
  const seen = new Set()
  for (const sel of items) {
    const clientUid = String(sel?.clientUid || '')
    if (!clientUid) {
      errors.push({ clientUid, message: 'Klient fehlt.' })
      continue
    }
    if (seen.has(clientUid)) {
      errors.push({ clientUid, message: 'Klient ist mehrfach ausgewählt.' })
      continue
    }
    seen.add(clientUid)
    let startWeek = null
    if (sel.startWeek !== undefined && sel.startWeek !== null && String(sel.startWeek) !== '') {
      const n = Number(sel.startWeek)
      if (!Number.isInteger(n) || n < 1 || n > summary.durationWeeks) {
        errors.push({ clientUid, message: `Startwoche muss zwischen 1 und ${summary.durationWeeks} liegen.` })
        continue
      }
      startWeek = n
    }
    assignments.push({
      clientUid,
      startWeek,
      note:
        String(sel.note || '')
          .trim()
          .slice(0, 500) || null,
    })
  }
  return { assignments, errors }
}

// Ergebnis der Batch-Zuweisung für UI-Feedback („Plan X an N Klienten zugewiesen“).
export function summarizeAssignmentResults(results) {
  const list = Array.isArray(results) ? results : []
  const assigned = list.filter((r) => r.ok).map((r) => ({ clientUid: r.clientUid, assignedId: r.assignedId }))
  const failed = list
    .filter((r) => !r.ok)
    .map((r) => ({ clientUid: r.clientUid, error: r.error || 'Unbekannter Fehler' }))
  return { assigned, failed, assignedCount: assigned.length, failedCount: failed.length }
}
