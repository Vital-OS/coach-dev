import { getGenerativeModel } from 'firebase/ai'
import { getVertexAI } from '../../firebase.js'
import { normalizeMicrocycles } from '@plan/views/Plan/lib/microcycles.js'

const SECTION_IDS = new Set(['warmup', 'activation', 'primer', 'main', 'accessory', 'finisher'])
const MICRO_CYCLE_KINDS = new Set(['base', 'build', 'peak', 'deload', 'test'])
const MAX_SESSIONS = 12
const MAX_EXERCISES_PER_SESSION = 10
const MAX_SETS_PER_EXERCISE = 6
const text = (value, max = 120) =>
  String(value ?? '')
    .split('')
    .filter((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127)
    .join('')
    .trim()
    .slice(0, max)

function safeSet(set) {
  const rawReps = set?.reps ?? set?.repetitions
  const rawWeight = set?.weight
  const reps = rawReps === '' || rawReps == null ? NaN : Number(rawReps)
  const weight = rawWeight === '' || rawWeight == null ? NaN : Number(rawWeight)
  const value = {}
  if (Number.isFinite(reps) && reps > 0 && reps <= 500) value.reps = reps
  if (Number.isFinite(weight) && weight >= 0 && weight <= 1000) value.weightKg = weight
  return Object.keys(value).length ? value : null
}

export function sanitizeTrainingHistory(feed = [], now = Date.now()) {
  const allowed = new Map()
  const sessions = (Array.isArray(feed) ? feed : [])
    .filter((entry) => entry?.type === 'workout' && Array.isArray(entry.exercises))
    .sort((a, b) => {
      const aDate = Date.parse(a.date || '')
      const bDate = Date.parse(b.date || '')
      return (Number.isFinite(bDate) ? bDate : -1) - (Number.isFinite(aDate) ? aDate : -1)
    })
    .slice(0, MAX_SESSIONS)
    .map((entry) => {
      const dateMs = Date.parse(entry.date || '')
      const weeksAgo = Number.isFinite(dateMs) ? Math.max(0, Math.round((now - dateMs) / 604800000)) : null
      const exercises = entry.exercises.slice(0, MAX_EXERCISES_PER_SESSION).flatMap((exercise) => {
        const exerciseId = text(exercise.exercise_id || exercise.id, 100)
        const name = text(exercise.name, 100)
        if (!exerciseId || !name) return []
        if (!allowed.has(exerciseId)) {
          allowed.set(exerciseId, {
            id: exerciseId,
            name,
            trackingType: ['bodyweight_reps', 'duration', 'distance_time'].includes(exercise.trackingType)
              ? exercise.trackingType
              : 'weight_reps',
            primaryMuscles: Array.isArray(exercise.primaryMuscles)
              ? exercise.primaryMuscles
                  .map((m) => text(m, 40))
                  .filter(Boolean)
                  .slice(0, 4)
              : [],
          })
        }
        const sets = (
          Array.isArray(exercise.setsArray) ? exercise.setsArray : Array.isArray(exercise.sets) ? exercise.sets : []
        )
          .slice(0, MAX_SETS_PER_EXERCISE)
          .map(safeSet)
          .filter(Boolean)
        return [{ exerciseId, name, sets }]
      })
      return exercises.length ? { weeksAgo, exercises } : null
    })
    .filter(Boolean)
  return { sessions, exercises: [...allowed.values()] }
}

function buildPrompt(history, exercises, focus) {
  return [
    'Erstelle einen überprüfbaren Trainingsprogramm-Entwurf für einen Coach. Antworte ausschließlich als JSON.',
    'Verwende ausschließlich Übungen aus exerciseCatalog und gib deren id unverändert als exerciseId zurück. Keine neuen Übungen, IDs, Gewichte oder Klientendaten erfinden.',
    'Die Session-Historie enthält nur Trainingseinheiten dieses ausgewählten Klienten. Nutze sie, um bekannte Bewegungen, Belastungen und Trainingsrhythmus zu berücksichtigen. Keine Namen, UIDs oder exakten Daten in die Antwort übernehmen.',
    'Lege 1 bis 6 Einheiten und je 2 bis 10 Übungen an. Die Wochenstruktur bleibt ohne Wochentage (weekdays=[]), wenn die Historie keinen festen Tag belegt. Pro Übung: section aus warmup, activation, primer, main, accessory, finisher; sets 1 bis 6; reps als klare Wiederholungszahl oder Bereich; bei Zeitübungen reps als Dauer in Sekunden; rir 0 bis 5; restSeconds 0 bis 600; notes kurz und sachlich. Keine Zielgewichte setzen.',
    'Erzeuge einen Makrozyklus von 4 bis 12 Wochen mit Mikrozyklus-Phasen. Die Summe der Phase-Wochen muss durationWeeks exakt ergeben. Erlaubte Phasenarten: base, build, peak, deload, test. Phasen enthalten name, kind, weeks und note.',
    'JSON-Form: {"name":"...","goal":"...","description":"...","durationWeeks":8,"microcycles":[{"name":"Basis","kind":"base","weeks":4,"note":"..."}],"workouts":[{"label":"Einheit A","exercises":[{"exerciseId":"...","section":"main","sets":3,"reps":"6-8","rir":2,"restSeconds":120,"notes":"..."}]}]}.',
    `Trainingsfokus des Coaches: ${focus || 'Allgemeine Kraft und langfristige Belastbarkeit; offene Annahmen im goal-Feld kennzeichnen.'}`,
    `Klientendaten (anonymisiert): ${JSON.stringify({ exerciseCatalog: exercises, recentSessions: history })}`,
  ].join('\n\n')
}

function validateDraft(raw, catalog) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('Gemini hat keinen gültigen Programm-Entwurf geliefert.')
  const name = text(raw.name, 80)
  const goal = text(raw.goal, 300)
  const description = text(raw.description, 1000)
  const durationWeeks = Number(raw.durationWeeks)
  if (!name || !Number.isInteger(durationWeeks) || durationWeeks < 4 || durationWeeks > 12)
    throw new Error('Der KI-Entwurf enthält keinen gültigen Namen oder Makrozyklus.')
  if (
    !Array.isArray(raw.microcycles) ||
    !raw.microcycles.length ||
    raw.microcycles.some(
      (phase) =>
        !MICRO_CYCLE_KINDS.has(phase?.kind) || !Number.isInteger(Number(phase.weeks)) || Number(phase.weeks) < 1,
    )
  )
    throw new Error('Mikrozyklus-Phasen fehlen oder sind ungültig.')
  const phaseWeeks = raw.microcycles.reduce((sum, phase) => sum + Number(phase.weeks), 0)
  if (phaseWeeks !== durationWeeks)
    throw new Error('Die Mikrozyklus-Wochen stimmen nicht mit der Programmdauer überein.')
  const microcycles = normalizeMicrocycles(
    raw.microcycles.map((phase) => ({ ...phase, name: text(phase.name, 60), note: text(phase.note, 300) })),
  )
  if (!microcycles.length || microcycles.reduce((sum, phase) => sum + phase.weeks, 0) !== durationWeeks)
    throw new Error('Mikrozyklen konnten nicht sicher normalisiert werden.')
  if (!Array.isArray(raw.workouts) || raw.workouts.length < 1 || raw.workouts.length > 6)
    throw new Error('Der KI-Entwurf braucht 1 bis 6 Trainingseinheiten.')
  const workouts = raw.workouts.map((workout, index) => {
    if (!Array.isArray(workout.exercises) || workout.exercises.length < 2 || workout.exercises.length > 10)
      throw new Error(`Einheit ${index + 1} enthält eine ungültige Übungsanzahl.`)
    const seen = new Set()
    const exercises = workout.exercises.map((prescription) => {
      const source = catalog.get(text(prescription.exerciseId, 100))
      if (!source || seen.has(source.id))
        throw new Error('Der Entwurf enthält eine Übung außerhalb der Klienten-Historie oder doppelt sie.')
      seen.add(source.id)
      const sets = Number(prescription.sets)
      const reps = text(prescription.reps, 20)
      const rir = Number(prescription.rir)
      const restSeconds = Number(prescription.restSeconds)
      const timed = ['duration', 'distance_time'].includes(source.trackingType)
      const validTarget = timed
        ? /^\d{1,4}$/.test(reps) && Number(reps) <= 7200
        : /^\d{1,3}(?:-\d{1,3})?$|^AMRAP$/i.test(reps)
      if (
        !SECTION_IDS.has(prescription.section) ||
        !Number.isInteger(sets) ||
        sets < 1 ||
        sets > 6 ||
        !validTarget ||
        !Number.isInteger(rir) ||
        rir < 0 ||
        rir > 5 ||
        !Number.isInteger(restSeconds) ||
        restSeconds < 0 ||
        restSeconds > 600
      )
        throw new Error(`Die Vorgaben für ${source.name} sind ungültig.`)
      const templateSets = Array.from({ length: sets }, (_, i) => ({
        setIndex: i + 1,
        setType: 'normal',
        targetReps: timed ? null : reps,
        targetWeight: null,
        targetDistance: null,
        targetDuration: timed && /^\d+$/.test(reps) ? Number(reps) : null,
      }))
      return {
        id: `ai-${crypto.randomUUID()}`,
        exercise_id: source.id,
        name: source.name,
        primaryMuscles: source.primaryMuscles,
        trackingType: source.trackingType,
        section: prescription.section,
        templateSets,
        target_sets: sets,
        target_reps: timed ? null : reps,
        target_weight: null,
        rest_seconds: restSeconds,
        rir,
        notes: text(prescription.notes, 240),
      }
    })
    return {
      label: text(workout.label, 80) || `Einheit ${String.fromCharCode(65 + index)}`,
      targetCount: 1,
      targetPeriodDays: 7,
      weekdays: [],
      exercises,
    }
  })
  return { name, goal, description, durationWeeks, microcycles, workouts }
}

export async function generateClientPlanSuggestion(feed, focus = '') {
  const { sessions, exercises } = sanitizeTrainingHistory(feed)
  if (!sessions.length || exercises.length < 2)
    throw new Error('Es gibt noch nicht genug protokollierte Übungen für einen klientenbezogenen Vorschlag.')
  const ai = getVertexAI()
  if (!ai) throw new Error('Gemini ist hier nicht verfügbar. Der Plan-Editor bleibt weiterhin nutzbar.')
  const model = getGenerativeModel(ai, {
    model: 'gemini-2.5-flash',
    generationConfig: { responseMimeType: 'application/json', temperature: 0.25, maxOutputTokens: 7000 },
  })
  let timer
  try {
    const result = await Promise.race([
      model.generateContent(buildPrompt(sessions, exercises, text(focus, 240))),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Gemini antwortet nicht rechtzeitig. Bitte erneut versuchen.')),
          60000,
        )
      }),
    ])
    return validateDraft(
      JSON.parse(result.response.text()),
      new Map(exercises.map((exercise) => [exercise.id, exercise])),
    )
  } catch (error) {
    if (error instanceof SyntaxError)
      throw new Error('Gemini hat kein gültiges JSON geliefert. Bitte erneut versuchen.', { cause: error })
    throw error
  } finally {
    clearTimeout(timer)
  }
}
