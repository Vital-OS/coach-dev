import { useEffect, useMemo, useState } from 'react'
import { CalendarClock, Inbox, MessageSquare, UserMinus } from 'lucide-react'
import { getAllUserProfiles, subscribeInquiries } from '@db'
import { useClientActivity } from './useClientActivity.js'
import { buildDashboardFeed } from './dashboardFeed.js'
import TodayPanel from './TodayPanel.jsx'
import './coachDashboard.css'

const TYPE_META = {
  message: { Icon: MessageSquare, label: 'Neue Nachricht' },
  inquiry: { Icon: Inbox, label: 'Neue Anfrage' },
  booking: { Icon: CalendarClock, label: 'Neue Buchung' },
  inactive: { Icon: UserMinus, label: 'Inaktiv > 14 Tage' },
}

function FeedItem({ item }) {
  const { Icon, label } = TYPE_META[item.type] || TYPE_META.inquiry
  return (
    <a href={item.href} className="card flex items-center gap-3 p-3 transition-colors hover:border-fit-accent/40">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-fit-accent/15 text-fit-accent">
        <Icon size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-fit-ink">
          {item.name}
          {item.type === 'message' && item.unread > 1 ? ` · ${item.unread} ungelesen` : ''}
        </span>
        <span className="block text-xs text-fit-dim">{label}</span>
      </span>
    </a>
  )
}

// Coach-Dashboard (#/dashboard): Tagesarbeitsweg (#297) oberhalb des bestehenden
// klientenübergreifenden Aktivitäts-Feeds. Manuelle Agenda-Items liegen getrennt
// in coach_agenda; abgeleitete Anfragen werden nicht doppelt gespeichert.
export default function DashboardPanel({ unread }) {
  const [profiles, setProfiles] = useState({})
  const [inquiries, setInquiries] = useState([])
  // Nur echte Klienten (clientStatus 'client'); Freunde/Test und Ausgeblendete bleiben aus dem Feed.
  const clientProfiles = useMemo(
    () => Object.fromEntries(Object.entries(profiles).filter(([, p]) => p?.clientStatus === 'client')),
    [profiles],
  )
  const activity = useClientActivity(Object.keys(clientProfiles))

  useEffect(() => {
    let active = true
    getAllUserProfiles()
      .then((data) => {
        if (active) setProfiles(data || {})
      })
      .catch(() => {})
    const stop = subscribeInquiries(
      (list) => {
        if (active) setInquiries(Array.isArray(list) ? list : [])
      },
      () => {},
    )
    return () => {
      active = false
      if (typeof stop === 'function') stop()
    }
  }, [])

  const feed = useMemo(
    () =>
      buildDashboardFeed({
        unreadClients: (unread?.unreadClients || []).filter((c) => clientProfiles[c?.uid]),
        inquiries,
        activityByUid: activity,
        profiles: clientProfiles,
      }),
    [unread, inquiries, activity, clientProfiles],
  )

  return (
    <div className="space-y-6">
      <TodayPanel inquiries={inquiries} profilesByUid={clientProfiles} />
      <section>
        <h3 className="mb-3 text-sm font-semibold text-fit-ink">Neu ({feed.counts.fresh})</h3>
        {feed.sections.fresh.length === 0 ? (
          <p className="card p-4 text-xs text-fit-dim">Keine neuen Aktivitäten.</p>
        ) : (
          <div className="vos-card-grid">
            {feed.sections.fresh.map((item, i) => (
              <FeedItem key={`${item.type}-${item.uid || item.id || i}`} item={item} />
            ))}
          </div>
        )}
      </section>
      <section>
        <h3 className="mb-3 text-sm font-semibold text-fit-ink">Inaktiv ({feed.counts.inactive})</h3>
        {feed.sections.inactive.length === 0 ? (
          <p className="card p-4 text-xs text-fit-dim">Alle Klienten innerhalb der letzten 14 Tage aktiv.</p>
        ) : (
          <div className="vos-card-grid">
            {feed.sections.inactive.map((item) => (
              <FeedItem key={`${item.type}-${item.uid}`} item={item} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
