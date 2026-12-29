import { useEffect, useState } from 'react'
import { Dumbbell, Layers, MessageSquare, User } from 'lucide-react'
import { getAssignedPlans } from '@db'
import { useClientActivity } from './useClientActivity.js'
import ClientProgress from './ClientProgress.jsx'
import ClientQualitativeTimeline from './ClientQualitativeTimeline.jsx'
import './coachDashboard.css'

// Klientenübersicht (#/clients/<uid>/overview, Issue #202): bündelt Profil,
// aktives Programm, Aktivität und offene Nachrichten + Schnellaktionen.
export default function ClientOverview({ clientUid, profile, unread = 0, onNavigate }) {
  const activity = useClientActivity(clientUid ? [clientUid] : [])
  const state = clientUid ? activity[clientUid] : null
  const [plans, setPlans] = useState([])

  useEffect(() => {
    let active = true
    if (!clientUid) return undefined
    getAssignedPlans(clientUid)
      .then((list) => {
        if (active) setPlans(Array.isArray(list) ? list : [])
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [clientUid])

  const activePlan = plans.find((p) => p?.active) || plans[0] || null
  const name = profile?.displayName || profile?.email || clientUid

  const actions = [
    { id: 'messages', label: 'Nachricht', Icon: MessageSquare, badge: unread > 0 ? unread : 0 },
    { id: 'plan', label: 'Plan zuweisen', Icon: Layers },
    { id: 'workouts', label: 'Verlauf', Icon: Dumbbell },
  ]

  return (
    <div className="space-y-4">
      <section className="card flex items-center gap-4 p-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-fit-accent/15 text-fit-accent">
          <User size={20} />
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-fit-ink">{name}</h3>
          <p className="text-xs text-fit-dim">
            {state?.label || 'Aktivität unbekannt'}
            {profile?.email && profile?.displayName ? ` · ${profile.email}` : ''}
          </p>
        </div>
      </section>

      <section className="card p-4">
        <h4 className="mb-2 text-sm font-semibold text-fit-ink">Aktuelles Programm</h4>
        {activePlan ? (
          <p className="text-sm text-fit-ink">
            {activePlan.title || activePlan.name || activePlan.planId || 'Aktiver Plan'}
            {activePlan.assignedAt ? '' : ''}
          </p>
        ) : (
          <p className="text-xs text-fit-dim">Kein Programm zugewiesen.</p>
        )}
      </section>

      <ClientProgress clientUid={clientUid} />
      <ClientQualitativeTimeline clientUid={clientUid} />

      <section className="card p-4">
        <h4 className="mb-3 text-sm font-semibold text-fit-ink">Schnellaktionen</h4>
        <div className="flex flex-wrap gap-2">
          {actions.map(({ id, label, Icon, badge }) => (
            <button key={id} type="button" onClick={() => onNavigate?.(id)} className="vos-btn flex items-center gap-2">
              <Icon size={15} />
              {label}
              {badge > 0 ? ` · ${badge}` : ''}
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
