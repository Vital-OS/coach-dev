import { useEffect, useMemo, useState } from 'react'
import { Flame, Scale, TrendingDown, TrendingUp, Minus } from 'lucide-react'
import { getClientSessionsRange, getClientBodyEntries, listMacrocycles, getMacrocycle } from '@db'
import {
  addDays,
  todayISODate,
  buildTrainingHeatmap,
  buildWeeklyAdherence,
  currentStreak,
  buildPlanProgress,
  plannedDaysPerWeek,
  summarizeBodyMetrics,
} from './progressTracking.js'
import './coachDashboard.css'

const HEATMAP_WEEKS = 12
const ADHERENCE_WEEKS = 4
const LEVEL_OPACITY = [1, 0.35, 0.6, 0.9]

function Heatmap({ heatmap }) {
  return (
    <div
      className="overflow-x-auto"
      role="img"
      aria-label={`Trainings-Heatmap: ${heatmap.activeDays} aktive Tage in ${HEATMAP_WEEKS} Wochen`}
      title={`${heatmap.activeDays} aktive Tage in den letzten ${HEATMAP_WEEKS} Wochen`}
    >
      <div className="inline-grid gap-[3px]" style={{ gridTemplateRows: 'repeat(7, 12px)', gridAutoFlow: 'column' }}>
        {heatmap.weeks.flatMap((week) =>
          week.days.map((day) => (
            <span
              key={day.date}
              className="block h-3 w-3 rounded-[3px]"
              style={{ background: day.level ? 'var(--accent)' : 'var(--line)', opacity: LEVEL_OPACITY[day.level] }}
              title={`${day.date}: ${day.count} ${day.count === 1 ? 'Einheit' : 'Einheiten'}`}
            />
          )),
        )}
      </div>
    </div>
  )
}

function AdherenceBars({ rows }) {
  return (
    <div className="space-y-1.5">
      {rows.map((row) => (
        <div key={row.weekKey} className="flex items-center gap-2 text-xs">
          <span className="w-14 shrink-0 text-fit-dim">{row.weekKey.slice(5)}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-fit-line/60">
            <div className="h-full rounded-full bg-fit-accent" style={{ width: `${row.pct ?? 0}%` }} />
          </div>
          <span className="w-16 shrink-0 text-right text-fit-dim">
            {row.pct == null ? '—' : `${row.trained}/${row.planned} · ${row.pct}%`}
          </span>
        </div>
      ))}
    </div>
  )
}

// Fortschritts-Sektion der Klientenübersicht (Issue #204): Heatmap, Streak,
// Wochen-Adhärenz, Plan/Ist und Body-Metriken — rein lesend aus bestehenden
// Collections (sessions, macrocycles+completions, body).
export default function ClientProgress({ clientUid }) {
  const [sessions, setSessions] = useState([])
  const [body, setBody] = useState([])
  const [plan, setPlan] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    if (!clientUid) return undefined
    setLoading(true)
    const today = todayISODate()
    const from = addDays(today, -(HEATMAP_WEEKS * 7))
    Promise.allSettled([
      getClientSessionsRange(clientUid, from),
      getClientBodyEntries(clientUid, 90),
      listMacrocycles(clientUid),
    ]).then(async ([s, b, plans]) => {
      if (!active) return
      const sessionList = s.status === 'fulfilled' ? s.value : []
      setSessions(sessionList)
      setBody(b.status === 'fulfilled' ? b.value : [])
      const list = plans.status === 'fulfilled' ? plans.value : []
      const activePlan =
        (Array.isArray(list) ? list : [])
          .filter((p) => p && (p.status === 'active' || p.status === 'published'))
          .sort((a, b2) => String(b2.createdAt || '').localeCompare(String(a.createdAt || '')))[0] ||
        (Array.isArray(list) ? list : []).sort((a, b2) =>
          String(b2.createdAt || '').localeCompare(String(a.createdAt || '')),
        )[0] ||
        null
      if (activePlan?.id) {
        const detail = await getMacrocycle(clientUid, activePlan.id).catch(() => null)
        if (active && detail?.ok) setPlan({ macrocycle: detail.macrocycle, completions: detail.completions })
        else if (active) setPlan({ macrocycle: activePlan, completions: [] })
      } else if (active) {
        setPlan(null)
      }
      if (active) setLoading(false)
    })
    return () => {
      active = false
    }
  }, [clientUid])

  const today = todayISODate()
  const heatmap = useMemo(() => buildTrainingHeatmap(sessions, HEATMAP_WEEKS, today), [sessions, today])
  const planned = useMemo(() => plannedDaysPerWeek(plan?.macrocycle), [plan])
  const adherence = useMemo(
    () => buildWeeklyAdherence({ sessions, plannedPerWeek: planned, weeks: ADHERENCE_WEEKS, today }),
    [sessions, planned, today],
  )
  const streak = useMemo(() => currentStreak(sessions, today), [sessions, today])
  const planProgress = useMemo(
    () => buildPlanProgress({ macrocycle: plan?.macrocycle || null, completions: plan?.completions || [] }),
    [plan],
  )
  const bodySummary = useMemo(() => summarizeBodyMetrics(body), [body])

  if (loading) return null

  return (
    <div className="space-y-4">
      <section className="card p-4">
        <div className="mb-3 flex items-center justify-between">
          <h4 className="text-sm font-semibold text-fit-ink">Training letzte {HEATMAP_WEEKS} Wochen</h4>
          {streak.days > 0 && (
            <span className="flex items-center gap-1 text-xs font-semibold text-fit-accent">
              <Flame size={14} /> {streak.days} {streak.days === 1 ? 'Tag' : 'Tage'} Streak
            </span>
          )}
        </div>
        <Heatmap heatmap={heatmap} />
        <p className="mt-2 text-xs text-fit-dim">
          {heatmap.activeDays} aktive Tage · {heatmap.total} Einheiten gesamt
        </p>
      </section>

      <section className="card p-4">
        <h4 className="mb-3 text-sm font-semibold text-fit-ink">Adhärenz letzte {ADHERENCE_WEEKS} Wochen</h4>
        {planned > 0 ? (
          <AdherenceBars rows={adherence} />
        ) : (
          <p className="text-xs text-fit-dim">
            {adherence[adherence.length - 1]?.trained || 0} Trainingstage in der aktuellen Woche (kein Plan mit
            Wochenplanung hinterlegt).
          </p>
        )}
      </section>

      {planProgress && (
        <section className="card p-4">
          <h4 className="mb-2 text-sm font-semibold text-fit-ink">Plan: {planProgress.name}</h4>
          <p className="mb-2 text-xs text-fit-dim">
            Woche {planProgress.week} / {planProgress.totalWeeks}
            {planProgress.finished ? ' · abgeschlossen' : ''}
            {' · '}
            {planProgress.routinesDone} Einheiten protokolliert
          </p>
          {planProgress.pct != null && (
            <div className="h-2 overflow-hidden rounded-full bg-fit-line/60">
              <div className="h-full rounded-full bg-fit-accent" style={{ width: `${planProgress.pct}%` }} />
            </div>
          )}
        </section>
      )}

      {bodySummary && (
        <section className="card p-4">
          <h4 className="mb-2 text-sm font-semibold text-fit-ink">Körperdaten</h4>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-fit-ink">
            <span className="flex items-center gap-1 font-semibold">
              <Scale size={14} className="text-fit-dim" />
              {bodySummary.latest.weight_kg ? `${bodySummary.latest.weight_kg} kg` : '—'}
            </span>
            {bodySummary.deltaKg != null && (
              <span className="flex items-center gap-1 text-xs text-fit-dim">
                {bodySummary.trend === 'down' && <TrendingDown size={13} className="text-fit-accent" />}
                {bodySummary.trend === 'up' && <TrendingUp size={13} />}
                {bodySummary.trend === 'flat' && <Minus size={13} />}
                {bodySummary.deltaKg > 0 ? '+' : ''}
                {bodySummary.deltaKg} kg
              </span>
            )}
            {bodySummary.latest.bmi && <span className="text-xs text-fit-dim">BMI {bodySummary.latest.bmi}</span>}
            {bodySummary.latest.body_fat_pct && (
              <span className="text-xs text-fit-dim">{bodySummary.latest.body_fat_pct}% Fett</span>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
