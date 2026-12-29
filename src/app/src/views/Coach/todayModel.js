const DAY_MS = 86_400_000

export function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
}

function dayValue(value) {
  return Date.parse(`${value}T00:00:00Z`)
}

export function daysBetween(from, to) {
  if (!isIsoDate(from) || !isIsoDate(to)) return 0
  return Math.round((dayValue(to) - dayValue(from)) / DAY_MS)
}

function clean(value, max = 500) {
  return String(value || '')
    .trim()
    .slice(0, max)
}

export function normalizeManualItem(item = {}) {
  const kind = item.kind === 'session' ? 'session' : 'task'
  const status = ['open', 'done', 'cancelled'].includes(item.status) ? item.status : 'open'
  return {
    id: String(item.id || ''),
    key: `agenda:${item.id}`,
    kind,
    title: clean(item.title, 200),
    focus: clean(item.focus),
    clientUid: item.clientUid ? clean(item.clientUid, 128) : null,
    dueDate: isIsoDate(item.dueDate) ? item.dueDate : '',
    dueTime: /^\d{2}:\d{2}$/.test(String(item.dueTime || '')) ? item.dueTime : null,
    status,
    origin: 'manual',
    createdAt: Number(item.createdAt) || 0,
  }
}

function normalizeInquiry(inquiry, today) {
  const status = String(inquiry?.status || 'new')
  if (status === 'handled' || status === 'cancelled') return null
  const slotDate = /^\d{4}-\d{2}-\d{2}/.test(String(inquiry?.slotStart || '')) ? inquiry.slotStart.slice(0, 10) : ''
  return {
    id: String(inquiry.id || ''),
    key: `inquiry:${inquiry.id}`,
    kind: 'inquiry',
    title:
      clean(inquiry.message || `Anfrage von ${inquiry.name || 'Unbekannt'}`, 200) ||
      `Anfrage von ${inquiry.name || 'Unbekannt'}`,
    focus: clean(inquiry.name ? `${inquiry.name}${inquiry.source ? ` · ${inquiry.source}` : ''}` : inquiry.source, 200),
    clientUid: null,
    dueDate: isIsoDate(slotDate) ? slotDate : '',
    dueTime: null,
    status: 'open',
    origin: 'inquiry',
    createdAt: Number(inquiry.createdAt) || 0,
    today,
  }
}

export function targetHref(target) {
  if (!target) return ''
  if (target.type === 'inquiries') return '#/inquiries'
  if (target.type === 'client') {
    const base = `#/clients/${encodeURIComponent(target.clientUid)}/workouts`
    return target.date ? `${base}?date=${encodeURIComponent(target.date)}` : base
  }
  return ''
}

function displayName(clientUid, profilesByUid) {
  if (!clientUid) return 'Ohne Klientenbezug'
  const profile = profilesByUid?.[clientUid]
  return profile?.displayName || profile?.name || profile?.email || 'Klient nicht zugeordnet'
}

function targetFor(item) {
  if (item.origin === 'inquiry') return { type: 'inquiries' }
  if (item.clientUid) return { type: 'client', clientUid: item.clientUid, date: item.dueDate || undefined }
  return { type: 'inquiries' }
}

function dueInfo(item, today) {
  if (!item.dueDate) return { label: 'Offen', reason: 'Offenes Follow-up', overdueDays: 0 }
  const delta = daysBetween(item.dueDate, today)
  if (delta > 0) {
    const label = delta === 1 ? '1 Tag überfällig' : `${delta} Tage überfällig`
    return { label, reason: label, overdueDays: delta }
  }
  if (delta === 0) return { label: 'Heute fällig', reason: 'Heute fällig', overdueDays: 0 }
  const futureDays = -delta
  return {
    label: futureDays === 1 ? 'Morgen' : `In ${futureDays} Tagen`,
    reason: futureDays === 1 ? 'Morgen fällig' : `Fällig in ${futureDays} Tagen`,
    overdueDays: 0,
  }
}

function taskGroup(item, today) {
  if (!item.dueDate) return 3
  const delta = daysBetween(item.dueDate, today)
  if (delta > 0) return 0
  if (delta === 0) return 1
  return 3
}

function compareTasks(a, b) {
  if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate)
  if (Boolean(a.dueTime) !== Boolean(b.dueTime)) return a.dueTime ? -1 : 1
  return (a.dueTime || '99:99').localeCompare(b.dueTime || '99:99') || a.title.localeCompare(b.title, 'de')
}

export function buildTodayView({ manualItems = [], inquiries = [], today, profilesByUid = {} }) {
  if (!isIsoDate(today)) throw new Error('buildTodayView benötigt today als YYYY-MM-DD')
  const manual = manualItems.map(normalizeManualItem).filter((item) => item.id)
  const sessions = manual
    .filter((item) => item.kind === 'session' && item.status !== 'cancelled' && item.dueDate === today)
    .map((item) => ({
      ...item,
      clientName: displayName(item.clientUid, profilesByUid),
      target: targetFor(item),
      dueLabel: dueInfo(item, today).label,
    }))
    .sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || compareTasks(a, b))

  const openInquiries = inquiries.map((inquiry) => normalizeInquiry(inquiry, today)).filter(Boolean)
  const manualFollowups = manual
    .filter((item) => item.kind === 'task' && item.status === 'open')
    .map((item) => ({
      ...item,
      clientName: displayName(item.clientUid, profilesByUid),
      target: targetFor(item),
      dueLabel: dueInfo(item, today).label,
    }))

  const inquiryFollowups = openInquiries.map((item) => ({
    ...item,
    clientName: '',
    target: targetFor(item),
    dueLabel: dueInfo(item, today).label,
  }))

  const followups = [...manualFollowups, ...inquiryFollowups].sort((a, b) => {
    const ga = a.origin === 'inquiry' ? (a.dueDate ? taskGroup(a, today) : 2) : taskGroup(a, today)
    const gb = b.origin === 'inquiry' ? (b.dueDate ? taskGroup(b, today) : 2) : taskGroup(b, today)
    if (ga !== gb) return ga - gb
    return compareTasks(a, b)
  })

  const candidates = [
    ...manualFollowups.map((item) => ({ item, group: taskGroup(item, today) })),
    ...inquiryFollowups.map((item) => ({ item, group: 2 })),
  ]
  candidates.sort((a, b) => {
    if (a.group !== b.group) return a.group - b.group
    if (a.group === 2) return a.item.createdAt - b.item.createdAt
    return compareTasks(a.item, b.item)
  })

  const nextActions = candidates.slice(0, 3).map(({ item }) => {
    const due = dueInfo(item, today)
    return {
      ...item,
      reason: item.origin === 'inquiry' ? (item.dueDate ? due.reason : 'Offene Anfrage') : due.reason,
      overdueDays: due.overdueDays,
    }
  })

  return {
    sessions,
    followups,
    nextActions,
    counts: {
      sessions: sessions.filter((item) => item.status === 'open').length,
      followups: followups.length,
      next: nextActions.length,
    },
  }
}

export function todayLocalISO(now = new Date()) {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
