// Fuel Frame — reine Hilfen für die Coach-Lesesicht (ohne React/Firebase).
//
// Spiegel von fuel-dev `src/client/lib/fuelFrameLogic.js` (Fragen, Zeit,
// Sortierung). Bewusste Kopie: coach-dev baut standalone und darf keine
// Imports aus Geschwister-Repos haben. Konzept und Datenmodell:
// fuel-dev `docs/FUEL-FRAME.md`. Ändern sich die Fragen, beide Dateien anpassen
// (die `version` im Verlaufseintrag zeigt, nach welchem Schema er entstand).

export const FRAME_FIELDS = [
  { key: 'whereNow', label: 'Wo steht der Klient aktuell mit seiner Ernährung?' },
  { key: 'howGotHere', label: 'Wie ist er hierher gekommen?' },
  { key: 'howFeel', label: 'Wie fühlt er sich dabei?' },
  { key: 'whatWorking', label: 'Was funktioniert?' },
  { key: 'whatNotWorking', label: 'Was funktioniert nicht?' },
]

const KEYS = FRAME_FIELDS.map((f) => f.key)

export function pickAnswers(source = {}) {
  const out = {}
  for (const key of KEYS) out[key] = typeof source?.[key] === 'string' ? source[key].trim() : ''
  return out
}

export function hasAnswers(source) {
  const a = pickAnswers(source)
  return KEYS.some((key) => a[key] !== '')
}

export function changedKeys(prev, next) {
  const x = pickAnswers(prev)
  const y = pickAnswers(next)
  return KEYS.filter((key) => x[key] !== y[key])
}

export function toMillis(value) {
  if (value == null) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value?.toMillis === 'function') return value.toMillis()
  if (typeof value?.seconds === 'number') return value.seconds * 1000
  const ms = new Date(value).getTime()
  return Number.isNaN(ms) ? null : ms
}

/** Client-Zeit zuerst (auch offline geschrieben lesbar), sonst Server-Zeit. */
export function snapshotMs(snap) {
  return toMillis(snap?.created_at_iso) ?? toMillis(snap?.created_at)
}

/** Neueste zuerst; Einträge ohne Zeit ans Ende. */
export function sortSnapshots(list = []) {
  return [...list].sort((a, b) => (snapshotMs(b) ?? -Infinity) - (snapshotMs(a) ?? -Infinity))
}

/**
 * Verlauf für die Anzeige: neueste zuerst, je Eintrag die Zahl der gegenüber
 * dem vorherigen Stand geänderten Antworten (`null` beim ersten Stand).
 */
export function buildTimeline(snapshots = []) {
  const sorted = sortSnapshots(snapshots)
  return sorted.map((snap, i) => {
    const prev = sorted[i + 1]
    return {
      ...snap,
      ms: snapshotMs(snap),
      changed: prev ? changedKeys(prev.answers, snap.answers) : null,
    }
  })
}

export function formatDate(ms) {
  if (ms == null) return '?'
  return new Date(ms).toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric' })
}
