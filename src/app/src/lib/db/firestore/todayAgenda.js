import { collection, doc, serverTimestamp } from 'firebase/firestore'
import { addDoc, getDocs, updateDoc } from './offline.js'
import { db } from '../../../firebase.js'

const COLLECTION = 'coach_agenda'
const KINDS = ['session', 'task']
const STATUSES = ['open', 'done', 'cancelled']

function toMillis(value) {
  if (!value) return 0
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value.toDate === 'function') return value.toDate().getTime()
  if (typeof value.seconds === 'number') return value.seconds * 1000
  return 0
}

export function validateAgendaInput(input = {}) {
  const kind = input.kind
  if (!KINDS.includes(kind)) throw new Error('Art muss session oder task sein')
  const title = String(input.title || '').trim()
  if (!title || title.length > 200) throw new Error('Titel ist erforderlich und darf höchstens 200 Zeichen haben')
  const dueDate = String(input.dueDate || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new Error('Datum muss im Format YYYY-MM-DD vorliegen')
  const dueTime = String(input.dueTime || '').trim()
  if (dueTime && !/^\d{2}:\d{2}$/.test(dueTime)) throw new Error('Uhrzeit muss im Format HH:mm vorliegen')
  const clientUid = String(input.clientUid || '').trim()
  if (clientUid.length > 128) throw new Error('Klientenkennung ist zu lang')
  const focus = String(input.focus || '').trim()
  if (focus.length > 500) throw new Error('Fokus ist zu lang (maximal 500 Zeichen)')
  return {
    kind,
    title,
    clientUid: clientUid || null,
    dueDate,
    dueTime: dueTime || null,
    focus,
  }
}

export function normalizeAgendaDocument(id, data = {}) {
  return {
    id,
    kind: data.kind,
    title: data.title || '',
    clientUid: data.clientUid || null,
    dueDate: data.dueDate || '',
    dueTime: data.dueTime || null,
    focus: data.focus || '',
    status: STATUSES.includes(data.status) ? data.status : 'open',
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  }
}

export async function listTodayAgendaItems() {
  const snap = await getDocs(collection(db, COLLECTION))
  return snap.docs.map((d) => normalizeAgendaDocument(d.id, d.data()))
}

export async function createTodayAgendaItem(input) {
  const clean = validateAgendaInput(input)
  const ref = await addDoc(collection(db, COLLECTION), {
    ...clean,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: null,
  })
  return { id: ref.id, ...clean }
}

export async function updateTodayAgendaItem(id, input) {
  if (!id) throw new Error('Agenda-ID fehlt')
  const clean = validateAgendaInput(input)
  await updateDoc(doc(db, COLLECTION, id), {
    ...clean,
    updatedAt: serverTimestamp(),
  })
  return { id, ...clean }
}

export async function setTodayAgendaStatus(id, status) {
  if (!id) throw new Error('Agenda-ID fehlt')
  if (!STATUSES.includes(status)) throw new Error('Ungültiger Status')
  await updateDoc(doc(db, COLLECTION, id), {
    status,
    updatedAt: serverTimestamp(),
    completedAt: status === 'done' ? serverTimestamp() : null,
  })
  return { id, status }
}

export const completeTodayAgendaItem = (id) => setTodayAgendaStatus(id, 'done')
export const cancelTodayAgendaItem = (id) => setTodayAgendaStatus(id, 'cancelled')
