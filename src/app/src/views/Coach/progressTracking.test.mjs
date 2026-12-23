import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addDays,
  isoWeekKey,
  sessionCountsAsTraining,
  buildTrainingHeatmap,
  plannedDaysPerWeek,
  buildWeeklyAdherence,
  currentStreak,
  buildPlanProgress,
  summarizeBodyMetrics,
} from './progressTracking.js'

// 2026-12-14 ist ein Montag
const MON = '2026-12-14'

function workout(date, done = true) {
  return { date, exercises: [{ name: 'Bankdrücken', done, setsArray: [{ reps: 8, weight: 60 }] }] }
}
function cardio(date) {
  return { date, sessionMode: 'cardio', activity: { type: 'run', duration: '30' }, exercises: [] }
}

test('isoWeekKey liefert Mo-startende ISO-Wochen', () => {
  assert.equal(isoWeekKey('2026-12-14'), '2026-W51') // Mo
  assert.equal(isoWeekKey('2026-12-20'), '2026-W51') // So
  assert.equal(isoWeekKey('2026-12-21'), '2026-W52') // nächster Mo
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
})

test('sessionCountsAsTraining unterscheidet Kraft, Cardio und leere Sessions', () => {
  assert.equal(sessionCountsAsTraining(workout('2026-12-10')), true)
  assert.equal(sessionCountsAsTraining({ date: '2026-12-10', exercises: [{ sets: 3, reps: 10 }] }), true)
  assert.equal(sessionCountsAsTraining(cardio('2026-12-10')), false)
  assert.equal(sessionCountsAsTraining({ date: '2026-12-10', exercises: [] }), false)
  assert.equal(sessionCountsAsTraining(null), false)
})

test('Heatmap gruppiert 12 Wochen Mo–So, zählt nur Trainingstage, deckelt Zukunft', () => {
  const sessions = [
    workout(MON), // heute-Woche
    workout(addDays(MON, -1)),
    workout(addDays(MON, -7)), // Vorwoche
    workout(addDays(MON, -7)), // gleicher Tag → count 2
    cardio(addDays(MON, -2)), // zählt nicht
  ]
  const map = buildTrainingHeatmap(sessions, 12, MON)
  assert.equal(map.weeks.length, 12)
  assert.equal(map.activeDays, 3)
  assert.equal(map.total, 4)
  const lastWeek = map.weeks[11]
  assert.equal(lastWeek.days.length, 1) // nur Montag (heute), Zukunft abgeschnitten
  assert.deepEqual(lastWeek.days[0], { date: MON, count: 1, level: 1 })
  const prevWeek = map.weeks[10] // 2026-12-07 … 12-13
  assert.equal(prevWeek.days[0].date, '2026-12-07')
  assert.equal(prevWeek.days[0].count, 2) // zwei Workouts am selben Tag
  assert.equal(prevWeek.days[0].level, 2)
  assert.equal(prevWeek.days[5].count, 0) // 12-12 Cardio zählt nicht
  assert.equal(prevWeek.days[6].date, '2026-12-13')
  assert.equal(prevWeek.days[6].count, 1)
})

test('plannedDaysPerWeek summiert weekdays, fällt auf routineCount zurück', () => {
  assert.equal(plannedDaysPerWeek({ routines: [{ weekdays: [1, 3] }, { weekdays: [5] }] }), 3)
  assert.equal(plannedDaysPerWeek({ routines: [{ label: 'A' }, { label: 'B' }] }), 2)
  assert.equal(plannedDaysPerWeek({}), 0)
  assert.equal(plannedDaysPerWeek(null), 0)
})

test('Wochen-Adhärenz rechnet Prozent gegen geplante Tage, chronologisch', () => {
  const WED = '2026-12-16' // gleiche ISO-Woche wie MON
  const sessions = [workout('2026-12-14'), workout('2026-12-15'), workout('2026-12-09')]
  const rows = buildWeeklyAdherence({ sessions, plannedPerWeek: 4, weeks: 2, today: WED })
  assert.equal(rows.length, 2)
  assert.equal(rows[0].weekKey, '2026-W50')
  assert.equal(rows[0].trained, 1) // Vorwoche: 09.12.
  assert.equal(rows[0].pct, 25)
  assert.equal(rows[1].weekKey, isoWeekKey(MON))
  assert.equal(rows[1].trained, 2) // aktuelle Woche: Mo + Di
  assert.equal(rows[1].pct, 50)
  // pct gedeckelt bei 100 (4 Trainigstage bei 3 geplant, heute=Mi)
  const full = buildWeeklyAdherence({
    sessions: [0, 1, 2].map((d) => workout(addDays('2026-12-14', d))),
    plannedPerWeek: 3,
    weeks: 1,
    today: WED,
  })
  assert.equal(full[0].pct, 100)
  // ohne Plan → pct null
  const noPlan = buildWeeklyAdherence({ sessions, plannedPerWeek: 0, weeks: 1, today: WED })
  assert.equal(noPlan[0].pct, null)
})

test('Streak zählt rückwärts, erlaubt heute oder gestern als Anker', () => {
  const sessions = [workout(MON), workout(addDays(MON, -1)), workout(addDays(MON, -2)), workout(addDays(MON, -5))]
  assert.deepEqual(currentStreak(sessions, MON), { days: 3, lastDate: MON })
  // heute ohne Training, gestern trainiert → Streak lebt
  assert.deepEqual(currentStreak(sessions, addDays(MON, 1)), { days: 3, lastDate: MON })
  // Lücke vor 5 Tagen bricht die Kette
  assert.equal(currentStreak(sessions, addDays(MON, -3)).days, 0)
  assert.deepEqual(currentStreak([], MON), { days: 0, lastDate: null })
})

test('Plan-Fortschritt: Woche aus createdAt, Prozent gegen Routines × Woche', () => {
  const now = Date.parse('2026-12-14T12:00:00Z')
  const macro = {
    name: 'PPL',
    totalWeeks: 6,
    createdAt: '2026-12-01T00:00:00Z',
    routines: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  }
  const p = buildPlanProgress({ macrocycle: macro, completions: [{}, {}, {}, {}], now })
  assert.equal(p.week, 2)
  assert.equal(p.totalWeeks, 6)
  assert.equal(p.routinesDone, 4)
  assert.equal(p.pct, 67) // 4 / (3 Routines × 2 Wochen) = 67
  assert.equal(p.finished, false)
  assert.equal(buildPlanProgress({ macrocycle: null }), null)
})

test('Body-Metriken: Neuester zuerst, Delta über Fenster, Trend', () => {
  const entries = [
    { date: '2026-12-10', weight_kg: 82.5, bmi: 24.1 },
    { date: '2026-11-01', weight_kg: 84.0, body_fat_pct: 18 },
    { date: '2026-10-01', weight_kg: 85.0 },
  ]
  const s = summarizeBodyMetrics(entries)
  assert.equal(s.latest.weight_kg, 82.5)
  assert.equal(s.deltaKg, -2.5)
  assert.equal(s.trend, 'down')
  assert.equal(summarizeBodyMetrics([]), null)
  assert.equal(summarizeBodyMetrics([{ date: '2026-12-10' }]).trend, 'flat')
})
