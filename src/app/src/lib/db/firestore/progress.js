/**
 * firestore/progress.js — client-scoped Reads für Fortschritts-Tracking (#204).
 * Parametrisiert auf clientUid (wie coach.js), liest nur bestehende Collections:
 * fitness/<uid>/sessions und fitness/<uid>/body.
 */

import { collection, query, where, orderBy, limit } from 'firebase/firestore'

function inDateRange(value, from, to) {
  const date = String(value || '').slice(0, 10)
  return Boolean(date && date >= from && date <= to)
}
import { getDocs } from './offline.js'
import { db } from '../../../firebase.js'

// Sessions ab einem Datum (ISO), aufsteigend — für Heatmap/Adhärenz/Streak.
export async function getClientSessionsRange(clientUid, fromISO) {
  if (!clientUid || !fromISO) return []
  try {
    const q = query(
      collection(db, 'fitness', clientUid, 'sessions'),
      where('date', '>=', fromISO),
      orderBy('date', 'asc'),
    )
    const snap = await getDocs(q)
    return snap.docs.map((d) => {
      const data = d.data() || {}
      return {
        id: d.id,
        ...data,
        exercises: Array.isArray(data.exercises) ? data.exercises : [],
      }
    })
  } catch (error) {
    console.error('Error fetching client sessions range:', error)
    return []
  }
}

// Body-Metriken des Klienten (neueste zuerst, gedeckelt auf limitCount Tage).
export async function getClientBodyEntries(clientUid, limitCount = 90) {
  if (!clientUid) return []
  try {
    const q = query(collection(db, 'fitness', clientUid, 'body'), orderBy('date', 'desc'), limit(limitCount))
    const snap = await getDocs(q)
    return snap.docs.map((d) => d.data())
  } catch (error) {
    console.error('Error fetching client body entries:', error)
    return []
  }
}

// Nichtschluckender Quellen-Read für Reviews (#300): Lese-/Rules-Fehler bleiben
// Fehler und werden niemals als „keine Daten“ interpretiert.
export async function getClientReviewSources(clientUid, { from, to } = {}) {
  if (!clientUid) throw new Error('Klientenkennung fehlt')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to || '') || to < from) {
    throw new Error('Ungültiger Review-Zeitraum')
  }

  const sessionsQuery = query(
    collection(db, 'fitness', clientUid, 'sessions'),
    where('date', '>=', from),
    where('date', '<=', to),
    orderBy('date', 'asc'),
  )
  const [sessionSnap, journalSnap, habitSnap] = await Promise.all([
    getDocs(sessionsQuery),
    getDocs(collection(db, 'fitness', clientUid, 'journal')),
    getDocs(collection(db, 'fitness', clientUid, 'habitJournals')),
  ])

  const sessions = sessionSnap.docs.map((d) => ({
    id: d.id,
    sourcePath: d.ref.path,
    ...(d.data() || {}),
    type: 'workout',
  }))

  const journalItems = [
    ...journalSnap.docs.map((d) => ({ id: d.id, sourcePath: d.ref.path, ...(d.data() || {}), type: 'journal' })),
    ...habitSnap.docs.map((d) => ({ id: d.id, sourcePath: d.ref.path, ...(d.data() || {}), type: 'habit_journal' })),
  ].filter((item) => inDateRange(item.date || item.time, from, to))

  const sources = [
    ...new Set([...sessionSnap.docs.map((d) => d.ref.path), ...journalItems.map((item) => item.sourcePath)]),
  ]

  return { sessions, journalItems, sources }
}
