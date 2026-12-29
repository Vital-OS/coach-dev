import { collection, doc, orderBy, query, runTransaction, serverTimestamp } from 'firebase/firestore'
import { addDoc, deleteDoc, getDocs } from './offline.js'
import { db } from '../../../firebase.js'
import { getUid } from './core.js'
import { normalizeTimelineEntry, validateTimelineInput } from '../../../views/Coach/qualitativeTimeline.js'

function entriesCollection(clientUid) {
  return collection(db, 'coach_timeline', clientUid, 'items')
}

function entryRef(clientUid, entryId) {
  return doc(db, 'coach_timeline', clientUid, 'items', entryId)
}

function toMillis(value) {
  if (!value) return 0
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value.toDate === 'function') return value.toDate().getTime()
  if (typeof value.seconds === 'number') return value.seconds * 1000
  return Number(value) || 0
}

function toDocument(id, data = {}) {
  return normalizeTimelineEntry({
    ...data,
    id,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
    approvedAt: toMillis(data.approvedAt),
  })
}

function basePayload(clean) {
  return { ...clean }
}

export async function listCoachingTimeline(clientUid) {
  if (!clientUid) return []
  const q = query(entriesCollection(clientUid), orderBy('occurredOn', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => toDocument(d.id, d.data()))
}

export async function createCoachingTimelineEntry(clientUid, input) {
  if (!clientUid) throw new Error('Klientenkennung fehlt')
  const clean = validateTimelineInput(input)
  const now = serverTimestamp()
  const ref = await addDoc(entriesCollection(clientUid), {
    ...basePayload(clean),
    createdBy: getUid(),
    createdAt: now,
    updatedAt: now,
    approvedAt: clean.status === 'approved' ? now : null,
  })
  return { id: ref.id }
}

async function updateWithConcurrency(clientUid, entry, makeChanges) {
  if (!entry?.id) throw new Error('Eintrags-ID fehlt')
  const ref = entryRef(clientUid, entry.id)
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref)
    if (!snap.exists()) throw new Error('Eintrag wurde inzwischen gelöscht oder Zugriff entzogen')
    const currentUpdatedAt = toMillis(snap.data().updatedAt)
    if (entry.updatedAt && currentUpdatedAt !== entry.updatedAt) {
      throw new Error('Inzwischen geändert. Bitte neu laden; dein Text im Formular bleibt erhalten.')
    }
    transaction.update(ref, makeChanges(snap.data()))
  })
}

export async function updateCoachingTimelineEntry(clientUid, entry, input) {
  const clean = validateTimelineInput(input)
  await updateWithConcurrency(clientUid, entry, (current) => {
    const next = {
      ...basePayload({ ...clean, status: 'draft' }),
      updatedAt: serverTimestamp(),
      approvedAt: clean.kind === 'review' ? null : current.approvedAt || serverTimestamp(),
    }
    return next
  })
}

export async function approveCoachingTimelineReview(clientUid, entry) {
  if (entry?.kind !== 'review') throw new Error('Nur ein Review kann freigegeben werden')
  await updateWithConcurrency(clientUid, entry, () => ({
    status: 'approved',
    approvedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }))
}

export async function deleteCoachingTimelineEntry(clientUid, entryId) {
  if (!entryId) throw new Error('Eintrags-ID fehlt')
  await deleteDoc(entryRef(clientUid, entryId))
}
