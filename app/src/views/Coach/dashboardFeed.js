// Reine Feed-Aggregation für das Coach-Dashboard (#/dashboard, Issue #202).
// Keine Firebase-Imports — alles als Parameter, damit node --test greift.
import { clientActivity, INACTIVE_AFTER_MS } from './clientActivity.js'

export const FEED_TYPES = ['message', 'inquiry', 'booking', 'inactive', 'active']

function ts(value) {
  if (!value) return 0
  if (typeof value === 'number') return value
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (value.seconds != null) return value.seconds * 1000
  const t = Date.parse(value)
  return Number.isNaN(t) ? 0 : t
}

/**
 * Baut Feed-Items aus den bestehenden Quellen (lesend, keine neue Collection):
 * - unreadClients: [{ uid, unread, name }]                  → Typ 'message'
 * - inquiries:     [{ id, source, createdAt, handled, ... }] → 'inquiry' / 'booking'
 * - activityByUid: { uid: { status, label } } (useClientActivity) + profiles → 'inactive'
 *
 * Rückgabe: Items sortiert nach Zeit absteigend, plus Sektions-Buckets.
 */
export function buildDashboardFeed({
  unreadClients = [],
  inquiries = [],
  activityByUid = {},
  profiles = {},
  now = Date.now(),
}) {
  const items = []

  for (const entry of unreadClients) {
    if (!entry || !entry.uid || !entry.unread) continue
    items.push({
      type: 'message',
      uid: entry.uid,
      name: entry.name || profiles[entry.uid]?.displayName || entry.uid,
      unread: entry.unread,
      at: now,
      href: `#/clients/${encodeURIComponent(entry.uid)}/messages`,
    })
  }

  for (const inq of inquiries) {
    if (!inq || inq.handled) continue
    const isBooking = inq.source === 'booking'
    items.push({
      type: isBooking ? 'booking' : 'inquiry',
      id: inq.id || null,
      name: inq.name || inq.email || 'Unbekannt',
      at: ts(inq.createdAt || inq.created_at),
      href: '#/inquiries',
    })
  }

  for (const [uid, state] of Object.entries(activityByUid || {})) {
    const status = typeof state === 'string' ? clientActivity(state, now).status : state?.status
    if (status !== 'inactive') continue
    const name = profiles[uid]?.displayName || profiles[uid]?.email || uid
    items.push({
      type: 'inactive',
      uid,
      name,
      at: 0,
      href: `#/clients/${encodeURIComponent(uid)}/overview`,
    })
  }

  items.sort((a, b) => (b.at || 0) - (a.at || 0))

  const fresh = items.filter((i) => i.type === 'message' || i.type === 'inquiry' || i.type === 'booking')
  const inactive = items.filter((i) => i.type === 'inactive')

  return {
    items,
    sections: { fresh, inactive },
    counts: {
      fresh: fresh.length,
      inactive: inactive.length,
      total: items.length,
    },
    inactiveAfterMs: INACTIVE_AFTER_MS,
  }
}
