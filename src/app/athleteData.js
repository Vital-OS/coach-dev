import { collection, doc, onSnapshot, query, where } from 'firebase/firestore'

export function watchDay(db, uid, day, update) {
  const sources = {
    Fitness: doc(db, 'fitness', uid, 'sessions', day),
    Fuel: doc(db, 'nutrition', uid, 'logs', day),
    Relax: doc(db, 'relax', uid, 'sessions', day),
    Memoirs: query(collection(db, 'fitness', uid, 'journal'), where('date', '==', day)),
  }
  const stops = Object.entries(sources).map(([name, ref]) =>
    onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snapshot) => {
        const present = snapshot.exists ? snapshot.exists() : !snapshot.empty
        update(name, (present ? 'Eintrag vorhanden' : 'Kein Eintrag') + (snapshot.metadata.fromCache ? ' · lokal' : ''))
      },
      () => update(name, 'Nicht verfügbar'),
    ),
  )
  return () => stops.forEach((stop) => stop())
}

export function openTasks(messages) {
  const done = new Set(
    messages
      .filter((m) => m.senderRole === 'client' && !m.pending && m.body.startsWith('Erledigt · '))
      .map((m) => m.body.split(' · ')[1]),
  )
  return messages.filter((m) => m.senderRole === 'coach' && m.body.startsWith('Aufgabe · ') && !done.has(m.id))
}
