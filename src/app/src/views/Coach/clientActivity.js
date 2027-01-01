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
