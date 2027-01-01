export const INACTIVE_AFTER_MS = 14 * 24 * 60 * 60 * 1000

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/

export function toActivityMillis(value) {
  if (value == null || value === '') return null
  if (typeof value?.toMillis === 'function') {
    const ms = value.toMillis()
    return Number.isFinite(ms) && ms > 0 ? ms : null
  }
  if (typeof value?.seconds === 'number') {
    const ms = value.seconds * 1000
    return Number.isFinite(ms) && ms > 0 ? ms : null
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null
  }
  const text = String(value).trim()
  if (!text) return null
  const ms = DATE_ONLY_RE.test(text) ? Date.parse(`${text}T00:00:00`) : Date.parse(text)
  return Number.isFinite(ms) && ms > 0 ? ms : null
}

export function latestActivityMillis(values, now = Date.now()) {
  let latest = null
  for (const value of values || []) {
    const ms = toActivityMillis(value)
    if (ms !== null && ms <= now && (latest === null || ms > latest)) {
      latest = ms
    }
  }
  return latest
}

export function extractSixpackActivityValues(program) {
  if (!program || typeof program !== 'object') return []
  return [program.updatedAt, program.saved_at, program.lastCompletedOn, ...Object.values(program.completedOn || {})]
}

export function extractSessionActivityValues(session) {
  if (!session || typeof session !== 'object') return []
  return [
    session.sessionGate?.endedAt,
    session.sessionGate?.startedAt,
    session.saved_at,
    session.updatedAt,
    session.date,
  ]
}

export function extractWorkoutActivityValues(workout) {
  if (!workout || typeof workout !== 'object') return []
  return [workout.finished_at, workout.started_at, workout.updatedAt]
}

export function formatRelativeDay(ms, now = Date.now()) {
  if (!Number.isFinite(ms) || ms <= 0 || ms > now) return ''
  const days = Math.floor((now - ms) / 86400000)
  if (days <= 0) return 'heute'
  if (days === 1) return 'gestern'
  return `vor ${days} Tagen`
}

export function summarizeClientActivities(docs = {}, now = Date.now()) {
  const entries = []
  const { traction, sixpack, session, workout } = docs || {}

  if (sixpack && typeof sixpack === 'object') {
    const at = latestActivityMillis(extractSixpackActivityValues(sixpack), now)
    if (at !== null) {
      const doneCount = Array.isArray(sixpack.completedDays) ? sixpack.completedDays.length : 0
      const day = Number(sixpack.currentDay) || doneCount
      entries.push({
        source: 'sixpack',
        label: '6Pack',
        detail: day > 0 ? `Tag ${day}` : 'Programm aktiv',
        at,
        when: formatRelativeDay(at, now),
      })
    }
  }

  if (session && typeof session === 'object') {
    const at = latestActivityMillis(extractSessionActivityValues(session), now)
    if (at !== null) {
      const isSixpack =
        (typeof session.source === 'string' ? session.source : session.source?.app) === 'sixpack' ||
        session.program?.id === 'sixpack'
      const exCount = Array.isArray(session.exercises) ? session.exercises.length : 0
      const detail =
        session.title ||
        session.name ||
        session.workoutName ||
        session.dayName ||
        session.program?.name ||
        (exCount > 0 ? `${exCount} Übungen` : 'Einheit geloggt')
      entries.push({
        source: 'session',
        label: isSixpack ? '6Pack-Session' : 'Training',
        detail,
        at,
        when: formatRelativeDay(at, now),
      })
    }
  }

  if (workout && typeof workout === 'object') {
    const at = latestActivityMillis(extractWorkoutActivityValues(workout), now)
    if (at !== null) {
      const detail =
        workout.name || (Number(workout.exerciseCount) > 0 ? `${workout.exerciseCount} Übungen` : 'Einheit')
      entries.push({
        source: 'workout',
        label: 'Workout',
        detail,
        at,
        when: formatRelativeDay(at, now),
      })
    }
  }

  if (traction && typeof traction === 'object') {
    const at = latestActivityMillis([traction.lastSeenAt], now)
    if (at !== null) {
      entries.push({
        source: 'traction',
        label: 'Fitness-App',
        detail: traction.lastSection ? `Bereich: ${traction.lastSection}` : 'App geöffnet',
        at,
        when: formatRelativeDay(at, now),
      })
    }
  }

  return entries.sort((a, b) => b.at - a.at)
}

export function clientActivity(lastSeenAt, now = Date.now()) {
  const time = latestActivityMillis(Array.isArray(lastSeenAt) ? lastSeenAt : [lastSeenAt], now)
  if (time === null) {
    return { status: 'unknown', label: 'Aktivität unbekannt' }
  }
  const age = now - time
  const days = Math.floor(age / 86400000)
  const recent = days ? `vor ${days} Tagen` : 'heute'
  return age >= INACTIVE_AFTER_MS
    ? { status: 'inactive', label: `Inaktiv · zuletzt vor ${days} Tagen` }
    : { status: 'active', label: `Aktiv · zuletzt ${recent}` }
}
