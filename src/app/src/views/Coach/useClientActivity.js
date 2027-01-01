import { useEffect, useState } from 'react'
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../../firebase.js'
import {
  clientActivity,
  extractSessionActivityValues,
  extractSixpackActivityValues,
  extractWorkoutActivityValues,
} from './clientActivity.js'

const updateSource = (setSources, uid, source, values) =>
  setSources((previous) => ({
    ...previous,
    [uid]: { ...(previous[uid] || {}), [source]: values },
  }))

export function useClientActivity(uids) {
  const [sources, setSources] = useState({})
  const [now, setNow] = useState(Date.now())
  const key = JSON.stringify([...uids].sort())
  useEffect(() => {
    if (!db) return undefined
    const stops = JSON.parse(key).flatMap((uid) => [
      onSnapshot(
        query(collection(db, 'fitness', uid, 'tractionDaily'), orderBy('lastSeenAt', 'desc'), limit(1)),
        { includeMetadataChanges: true },
        (snapshot) =>
          updateSource(
            setSources,
            uid,
            'traction',
            snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites
              ? []
              : [snapshot.docs[0]?.data()?.lastSeenAt || null],
          ),
        () => updateSource(setSources, uid, 'traction', []),
      ),
      onSnapshot(
        doc(db, 'users', uid, 'meta', 'sixpack'),
        { includeMetadataChanges: true },
        (snapshot) =>
          updateSource(
            setSources,
            uid,
            'sixpack',
            snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites
              ? []
              : extractSixpackActivityValues(snapshot.data()),
          ),
        () => updateSource(setSources, uid, 'sixpack', []),
      ),
      onSnapshot(
        query(collection(db, 'fitness', uid, 'sessions'), orderBy('date', 'desc'), limit(1)),
        { includeMetadataChanges: true },
        (snapshot) =>
          updateSource(
            setSources,
            uid,
            'session',
            snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites
              ? []
              : extractSessionActivityValues(snapshot.docs[0]?.data()),
          ),
        () => updateSource(setSources, uid, 'session', []),
      ),
      onSnapshot(
        query(collection(db, 'fitness', uid, 'workouts'), orderBy('started_at', 'desc'), limit(1)),
        { includeMetadataChanges: true },
        (snapshot) =>
          updateSource(
            setSources,
            uid,
            'workout',
            snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites
              ? []
              : extractWorkoutActivityValues(snapshot.docs[0]?.data()),
          ),
        () => updateSource(setSources, uid, 'workout', []),
      ),
    ])
    return () => stops.forEach((stop) => stop())
  }, [key])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000)
    return () => window.clearInterval(timer)
  }, [])
  return Object.fromEntries(uids.map((uid) => [uid, clientActivity(Object.values(sources[uid] || {}).flat(), now)]))
}
