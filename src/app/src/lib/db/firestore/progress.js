/**
 * firestore/progress.js — client-scoped Reads für Fortschritts-Tracking (#204).
 * Parametrisiert auf clientUid (wie coach.js), liest nur bestehende Collections:
 * fitness/<uid>/sessions und fitness/<uid>/body.
 */

import { collection, query, where, orderBy, limit } from 'firebase/firestore'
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
