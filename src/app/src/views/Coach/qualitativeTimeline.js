export const TIMELINE_KINDS = ['observation', 'note', 'milestone', 'self_assessment', 'review']

export const KIND_LABELS = {
  observation: 'Beobachtung',
  note: 'Notiz',
  milestone: 'Meilenstein',
  self_assessment: 'Selbsteinschätzung',
  review: 'Review',
  workout: 'Training',
  journal: 'Journal',
  habit_journal: 'Gewohnheit',
}

export function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
}

function clean(value, max = 12000) {
  return String(value || '')
    .trim()
    .slice(0, max)
}

function rating(value) {
  if (value === '' || value === null || value === undefined) return null
  const number = Number(value)
  return Number.isInteger(number) && number >= 1 && number <= 5 ? number : NaN
}

export function validateTimelineInput(input = {}) {
  const kind = input.kind
  if (!TIMELINE_KINDS.includes(kind)) throw new Error('Ungültige Eintragsart')
  const body = clean(input.body)
  if (!body) throw new Error('Der Text darf nicht leer sein')
  const title = clean(input.title, 200)
  if (kind === 'review' && !title) throw new Error('Ein Review braucht einen Titel')
  const occurredOn = String(input.occurredOn || '')
  if (!isIsoDate(occurredOn)) throw new Error('Datum muss im Format YYYY-MM-DD vorliegen')
  const reviewFrom = String(input.reviewFrom || '')
  const reviewTo = String(input.reviewTo || '')
  if (kind === 'review') {
    if (!isIsoDate(reviewFrom) || !isIsoDate(reviewTo) || reviewTo < reviewFrom) {
      throw new Error('Review-Zeitraum ist ungültig')
    }
  }
  const sources = Array.isArray(input.sources)
    ? [...new Set(input.sources.map((item) => clean(item, 300)).filter(Boolean))]
    : []
  if (sources.length > 20) throw new Error('Maximal 20 Quellen pro Eintrag')

  const energy = kind === 'self_assessment' ? rating(input.energy) : null
  const sleep = kind === 'self_assessment' ? rating(input.sleep) : null
  const strain = kind === 'self_assessment' ? rating(input.strain) : null
  const bodyContact = kind === 'self_assessment' ? rating(input.bodyContact) : null
  if ([energy, sleep, strain, bodyContact].some(Number.isNaN)) {
    throw new Error('Bewertungen müssen zwischen 1 und 5 liegen')
  }

  const optionalId = (value) => clean(value, 128) || null
  return {
    kind,
    title,
    body,
    status: kind === 'review' ? (input.status === 'approved' ? 'approved' : 'draft') : 'approved',
    occurredOn,
    energy,
    sleep,
    strain,
    bodyContact,
    sources,
    relatedSessionId: optionalId(input.relatedSessionId),
    relatedPlanId: optionalId(input.relatedPlanId),
    reviewFrom: kind === 'review' ? reviewFrom : null,
    reviewTo: kind === 'review' ? reviewTo : null,
  }
}

export function normalizeTimelineEntry(entry = {}) {
  const kind = TIMELINE_KINDS.includes(entry.kind) ? entry.kind : 'note'
  return {
    ...entry,
    id: String(entry.id || ''),
    kind,
    title: clean(entry.title, 200),
    body: clean(entry.body),
    status: kind === 'review' ? (entry.status === 'approved' ? 'approved' : 'draft') : 'approved',
    occurredOn: isIsoDate(entry.occurredOn) ? entry.occurredOn : '',
    sources: Array.isArray(entry.sources) ? entry.sources.filter((item) => typeof item === 'string') : [],
  }
}

export function formatAssessment(entry = {}) {
  const parts = []
  if (Number.isInteger(entry.energy) && entry.energy >= 1) parts.push(`Energie ${entry.energy}/5`)
  if (Number.isInteger(entry.sleep) && entry.sleep >= 1) parts.push(`Schlaf ${entry.sleep}/5`)
  if (Number.isInteger(entry.strain) && entry.strain >= 1) parts.push(`Belastung ${entry.strain}/5`)
  if (Number.isInteger(entry.bodyContact) && entry.bodyContact >= 1) parts.push(`Körperkontakt ${entry.bodyContact}/5`)
  return parts.join(' · ')
}

export function combineTimelineItems({ journalItems = [], timelineEntries = [] } = {}) {
  const fitnessItems = journalItems
    .map((item, index) => {
      const date = String(item.date || item.time || '').slice(0, 10)
      if (!isIsoDate(date)) return null
      const kind = ['workout', 'journal', 'habit_journal'].includes(item.type) ? item.type : 'journal'
      const title = item.block || (kind === 'workout' ? 'Training' : KIND_LABELS[kind])
      return {
        key: `fitness:${kind}:${item.id || index}`,
        id: String(item.id || ''),
        kind,
        origin: 'fitness',
        title: String(title),
        body: clean(item.notes || item.text || '', 2000),
        status: 'approved',
        occurredOn: date,
        sortTime: String(item.time || item.saved_at || item.date || ''),
        sources: [],
      }
    })
    .filter(Boolean)

  const coachItems = timelineEntries.map(normalizeTimelineEntry).map((item) => ({
    ...item,
    key: `timeline:${item.id}`,
    origin: 'coaching',
    sortTime: String(item.createdAt || item.updatedAt || ''),
  }))

  return [...coachItems, ...fitnessItems].sort((a, b) => {
    if (a.occurredOn !== b.occurredOn) return b.occurredOn.localeCompare(a.occurredOn)
    return String(b.sortTime).localeCompare(String(a.sortTime))
  })
}

export function filterTimelineItems(items, { kind = 'all', from = '', to = '' } = {}) {
  return items.filter((item) => {
    if (kind === 'fitness' && item.origin !== 'fitness') return false
    if (kind !== 'all' && kind !== 'fitness' && item.kind !== kind) return false
    if (isIsoDate(from) && item.occurredOn < from) return false
    if (isIsoDate(to) && item.occurredOn > to) return false
    return true
  })
}

export function nextReviewState(entry, action) {
  if (entry?.kind !== 'review') throw new Error('Statusaktion ist nur für Reviews definiert')
  if (action === 'approve') return 'approved'
  if (action === 'edit' || action === 'save') return 'draft'
  throw new Error('Unbekannte Review-Aktion')
}

export function buildReviewDraft({ from, to, sessions = [], journalItems = [], entries = [] } = {}) {
  if (!isIsoDate(from) || !isIsoDate(to) || to < from) throw new Error('Ungültiger Review-Zeitraum')
  const rangeEntries = entries.filter((entry) => entry.occurredOn >= from && entry.occurredOn <= to)
  const highlights = rangeEntries.filter((entry) => entry.kind === 'milestone' || entry.title).slice(0, 8)
  const sourceIds = [
    ...new Set([
      ...sessions.map((item) => item.sourcePath || item.id).filter(Boolean),
      ...journalItems.map((item) => item.sourcePath || item.id).filter(Boolean),
    ]),
  ].slice(0, 20)
  const lines = [
    `Zeitraum: ${from} bis ${to}`,
    '',
    'Belegte Quellenlage:',
    `- ${sessions.length} Trainings-Sessions im gewählten Zeitraum gefunden.`,
    `- ${journalItems.length} Journal- und Habit-Einträge im gewählten Zeitraum gefunden.`,
    `- ${rangeEntries.length} eigene Zeitachsen-Einträge im gewählten Zeitraum vorhanden.`,
    '',
    'Hinweise aus den eigenen Einträgen:',
    ...(highlights.length
      ? highlights.map((entry) => `- ${entry.occurredOn}: ${entry.title || entry.kind}`)
      : ['- Keine benannten Einträge in dieser Auswahl.']),
    '',
    'Eigene Einordnung (bitte ergänzen):',
    '',
  ]
  return { body: lines.join('\n'), sources: sourceIds }
}
