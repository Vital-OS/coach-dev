// Reine Fortschritts-Auswertung für den Coach (Issue #204).
// Keine Firebase-Imports — alles als Parameter, damit node --test greift
// (gleiches Muster wie dashboardFeed.js).

export function todayISODate(now = new Date()) {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDays(dateISO, n) {
  const ms = Date.parse(`${dateISO}T00:00:00Z`) + n * 86400000
  return new Date(ms).toISOString().slice(0, 10)
}

// ISO-Woche (Mo-startend): "2026-W50"
export function isoWeekKey(dateISO) {
  const date = new Date(`${dateISO}T00:00:00Z`)
  const day = (date.getUTCDay() + 6) % 7 // Mo=0 … So=6
  date.setUTCDate(date.getUTCDate() - day + 3) // Donnerstag der Woche
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4))
  const firstDay = (firstThursday.getUTCDay() + 6) % 7
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDay + 3)
  const week = 1 + Math.round((date - firstThursday) / (7 * 86400000))
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

// Gleiche Heuristik wie firestore/sessions.js hasTrainingSignal(): ein Exercise
// zählt, wenn abgehakt oder Sätze/Reps/Gewicht gesetzt sind. Reine
// Cardio-/Aktivitäts-Sessions (sessionMode "cardio", keine Exercises) zählen
// NICHT als Krafttraining — sie tauchen im Feed ohnehin separat auf.
export function sessionCountsAsTraining(session) {
  if (!session || typeof session !== 'object') return false
  if (session.sessionMode === 'cardio') return false
  const exercises = Array.isArray(session.exercises) ? session.exercises : []
  return exercises.some((ex) => {
    if (!ex || typeof ex !== 'object') return false
    if (ex.done) return true
    if (Number(ex.sets) > 0 || Number(ex.reps) > 0 || Number(ex.weight) > 0) return true
    if (Array.isArray(ex.setsArray) && ex.setsArray.length > 0) return true
    return false
  })
}

function levelFor(count) {
  if (!count) return 0
  if (count === 1) return 1
  if (count === 2) return 2
  return 3
}

/**
 * GitHub-style Heatmap: `weeks` Spalten à 7 Tage (Mo–So), endend in der Woche
 * von `today`. Rückgabe: { weeks: [{ weekKey, days: [{ date, count, level }] }], total, activeDays }
 */
export function buildTrainingHeatmap(sessions = [], weeks = 12, today = todayISODate()) {
  const counts = new Map()
  for (const s of sessions) {
    const date = String(s?.date || '').slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    if (!sessionCountsAsTraining(s)) continue
    counts.set(date, (counts.get(date) || 0) + 1)
  }

  // Montag der aktuellen Woche
  const todayDow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  const monday = addDays(today, -todayDow)
  const firstMonday = addDays(monday, -(weeks - 1) * 7)

  const out = []
  let total = 0
  let activeDays = 0
  for (let w = 0; w < weeks; w += 1) {
    const days = []
    for (let d = 0; d < 7; d += 1) {
      const date = addDays(firstMonday, w * 7 + d)
      const count = counts.get(date) || 0
      if (date > today) continue // zukünftige Tage nicht rendern
      total += count
      if (count > 0) activeDays += 1
      days.push({ date, count, level: levelFor(count) })
    }
    out.push({ weekKey: isoWeekKey(addDays(firstMonday, w * 7)), days })
  }
  return { weeks: out, total, activeDays }
}

/**
 * Geplante Trainingstage pro Woche aus einem Macrocycle: Σ weekdays der
 * Routines; Routines ohne weekdays[] zählen als 1 Tag. Fallback: routineCount.
 */
export function plannedDaysPerWeek(plan) {
  const routines = Array.isArray(plan?.routines) ? plan.routines : []
  if (!routines.length) return 0
  const withWeekdays = routines.filter((r) => Array.isArray(r?.weekdays) && r.weekdays.length)
  if (withWeekdays.length) return withWeekdays.reduce((sum, r) => sum + r.weekdays.length, 0)
  return routines.length
}

/**
 * Adhärenz der letzten `weeks` ISO-Wochen: pro Woche geplante vs. tatsächliche
 * Trainingstage. Rückgabe chronologisch (älteste zuerst).
 */
export function buildWeeklyAdherence({ sessions = [], plannedPerWeek = 0, weeks = 4, today = todayISODate() } = {}) {
  const trained = new Set()
  for (const s of sessions) {
    const date = String(s?.date || '').slice(0, 10)
    if (sessionCountsAsTraining(s)) trained.add(date)
  }
  const todayDow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  const monday = addDays(today, -todayDow)
  const out = []
  for (let w = weeks - 1; w >= 0; w -= 1) {
    const weekMonday = addDays(monday, -w * 7)
    let count = 0
    for (let d = 0; d < 7; d += 1) {
      const date = addDays(weekMonday, d)
      if (date > today) continue
      if (trained.has(date)) count += 1
    }
    out.push({
      weekKey: isoWeekKey(weekMonday),
      planned: plannedPerWeek,
      trained: count,
      pct: plannedPerWeek > 0 ? Math.min(100, Math.round((count / plannedPerWeek) * 100)) : null,
    })
  }
  return out
}

/**
 * Streak aufeinanderfolgender Trainingstage. Endet heute; wenn heute noch nicht
 * trainiert wurde, zählt gestern als letzter Tag (Streak lebt bis morgen früh).
 */
export function currentStreak(sessions = [], today = todayISODate()) {
  const trained = new Set()
  for (const s of sessions) {
    const date = String(s?.date || '').slice(0, 10)
    if (sessionCountsAsTraining(s)) trained.add(date)
  }
  let cursor = trained.has(today) ? today : addDays(today, -1)
  let days = 0
  while (trained.has(cursor)) {
    days += 1
    cursor = addDays(cursor, -1)
  }
  return { days, lastDate: days > 0 ? (trained.has(today) ? today : addDays(today, -1)) : null }
}

/**
 * Plan/Ist für einen Macrocycle: aktuelle Woche (aus createdAt), abgeschlossene
 * Einheiten (Completions) vs. Routines pro Zyklus, Fortschritt in Prozent.
 */
export function buildPlanProgress({ macrocycle = null, completions = [], now = Date.now() } = {}) {
  if (!macrocycle) return null
  const totalWeeks = Number(macrocycle.totalWeeks) || 10
  const created = Date.parse(macrocycle.createdAt || '') || now
  const elapsedWeeks = Math.max(0, Math.floor((now - created) / (7 * 86400000)))
  const week = Math.min(elapsedWeeks + 1, totalWeeks)
  const routines = Array.isArray(macrocycle.routines) ? macrocycle.routines.length : 0
  const done = Array.isArray(completions) ? completions.length : 0
  const plannedSoFar = routines * week
  return {
    name: macrocycle.name || 'Plan',
    week,
    totalWeeks,
    finished: elapsedWeeks >= totalWeeks,
    routinesPerCycle: routines,
    routinesDone: done,
    pct: plannedSoFar > 0 ? Math.min(100, Math.round((done / plannedSoFar) * 100)) : null,
  }
}

/**
 * Body-Metriken-Summary aus `fitness/<uid>/body`-Einträgen (neueste zuerst):
 * letzter Stand, Delta über das Fenster, Trend.
 */
export function summarizeBodyMetrics(entries = []) {
  const list = (Array.isArray(entries) ? entries : [])
    .filter((e) => e && /^\d{4}-\d{2}-\d{2}/.test(String(e.date || '')))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
  if (!list.length) return null
  const latest = list[0]
  const withWeight = list.filter((e) => Number(e.weight_kg) > 0)
  const oldest = withWeight.length ? withWeight[withWeight.length - 1] : null
  const delta =
    oldest && Number(latest.weight_kg) > 0
      ? Math.round((Number(latest.weight_kg) - Number(oldest.weight_kg)) * 10) / 10
      : null
  return {
    latest,
    entriesCount: list.length,
    deltaKg: delta,
    trend: delta == null ? 'flat' : delta < -0.05 ? 'down' : delta > 0.05 ? 'up' : 'flat',
  }
}
