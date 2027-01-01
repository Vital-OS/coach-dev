import { useEffect, useState } from 'react'
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../../firebase.js'
import {
  clientActivity,
  extractSessionActivityValues,
  extractSixpackActivityValues,
  extractWorkoutActivityValues,
  summarizeClientActivities,
} from './clientActivity.js'

const updateSource = (setSources, uid, source, data) =>
  setSources((previous) => ({
    ...previous,
    [uid]: { ...(previous[uid] || {}), [source]: data },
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
            snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites ? null : snapshot.docs[0]?.data() || null,
          ),
        () => updateSource(setSources, uid, 'traction', null),
      ),
      onSnapshot(
        doc(db, 'users', uid, 'meta', 'sixpack'),
        { includeMetadataChanges: true },
        (snapshot) =>
          updateSource(
            setSources,
            uid,
            'sixpack',
            snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites ? null : snapshot.data() || null,
          ),
        () => updateSource(setSources, uid, 'sixpack', null),
      ),
      onSnapshot(
        query(collection(db, 'fitness', uid, 'sessions'), orderBy('date', 'desc'), limit(1)),
        { includeMetadataChanges: true },
        (snapshot) =>
          updateSource(
            setSources,
            uid,
            'session',
            snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites ? null : snapshot.docs[0]?.data() || null,
          ),
        () => updateSource(setSources, uid, 'session', null),
      ),
      onSnapshot(
        query(collection(db, 'fitness', uid, 'workouts'), orderBy('started_at', 'desc'), limit(1)),
        { includeMetadataChanges: true },
        (snapshot) =>
          updateSource(
            setSources,
            uid,
            'workout',
            snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites ? null : snapshot.docs[0]?.data() || null,
          ),
        () => updateSource(setSources, uid, 'workout', null),
      ),
    ])
    return () => stops.forEach((stop) => stop())
  }, [key])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000)
    return () => window.clearInterval(timer)
  }, [])
  return Object.fromEntries(
    uids.map((uid) => {
      const docs = sources[uid] || {}
      const values = [
        docs.traction?.lastSeenAt || null,
        ...extractSixpackActivityValues(docs.sixpack),
        ...extractSessionActivityValues(docs.session),
        ...extractWorkoutActivityValues(docs.workout),
      ]
      return [
        uid,
        {
          ...clientActivity(values, now),
          activities: summarizeClientActivities(docs, now),
        },
      ]
    }),
  )
}
