// coachPrograms.js — Compose-Schicht für die Programm-Bibliothek (#203).
//
// Ownership bleibt bei plan-dev: listCoachPrograms/saveCoachProgram/
// publishCoachProgram/assignCoachProgram kommen aus dem gepinnten Submodul
// (@plan/views/Plan/lib/programStore.js, Collection fitness/<uid>/coachTrainingPrograms).
// Dieses Modul baut nur coach-seitige Batch-/Undo-/Vorlagen-Operationen darauf.

import { collection, doc } from 'firebase/firestore'
import { db } from '../../../firebase.js'
import { getDocs, setDoc, updateDoc, writeBatch } from './offline.js'
import {
  assignCoachProgram,
  listCoachPrograms,
  publishCoachProgram,
  saveCoachProgram,
} from '@plan/views/Plan/lib/programStore.js'
import { createRoutine, deleteRoutine, updateRoutine } from './routines.js'
import { deleteMacrocycle, getMacrocycle } from './macrocycles.js'

export { assignCoachProgram, listCoachPrograms, publishCoachProgram, saveCoachProgram }

const programsCol = (coachUid) => collection(db, 'fitness', coachUid, 'coachTrainingPrograms')
const programRef = (coachUid, id) => doc(db, 'fitness', coachUid, 'coachTrainingPrograms', id)

// Kopie als neuer Entwurf (headVersion 0 — muss erneut veröffentlicht werden,
// bevor die Kopie zuweisbar ist).
export async function duplicateCoachProgram(coachUid, program) {
  if (!coachUid || !program?.id) throw new Error('Programm fehlt.')
  const copy = await saveCoachProgram(coachUid, {
    name: `${String(program.name || 'Programm').slice(0, 110)} (Kopie)`,
    goal: program.goal || '',
    description: program.description || '',
    durationWeeks: program.durationWeeks,
    microcycles: program.microcycles || [],
    workouts: Array.isArray(program.workouts) ? program.workouts : [],
  })
  return copy
}

// Programm samt Versionen löschen (Batches, Dokument zuletzt).
export async function deleteCoachProgram(coachUid, programId) {
  try {
    const versionSnap = await getDocs(
      collection(db, 'fitness', coachUid, 'coachTrainingPrograms', programId, 'versions'),
    )
    for (let i = 0; i < versionSnap.docs.length; i += 400) {
      const batch = writeBatch(db)
      versionSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref))
      await batch.commit()
    }
    const last = writeBatch(db)
    last.delete(programRef(coachUid, programId))
    await last.commit()
    return true
  } catch (error) {
    console.error('Error deleting coach program:', error)
    return false
  }
}

// Multi-Assign: ein veröffentlichtes Programm an mehrere Klienten. Pro Klient
// optional startWeek ( Rückdatierung von createdAt, damit Woche N startet) und
// note (eigenes Feld assignNote). Ein Klient schlägt nicht die ganze Batch fehl.
export async function assignCoachProgramToClients({ coachUid, program, assignments }) {
  const results = []
  for (const { clientUid, startWeek, note } of Array.isArray(assignments) ? assignments : []) {
    try {
      const assignedId = await assignCoachProgram({ coachUid, clientUid, program })
      const patch = {}
      if (Number.isInteger(startWeek) && startWeek > 1) {
        patch.createdAt = new Date(Date.now() - (startWeek - 1) * 7 * 86400000).toISOString()
      }
      if (note) patch.assignNote = note
      if (Object.keys(patch).length) {
        await updateDoc(doc(db, 'fitness', clientUid, 'macrocycles', assignedId), patch)
      }
      results.push({ ok: true, clientUid, assignedId })
    } catch (error) {
      console.error('Assign failed for client:', clientUid, error)
      results.push({ ok: false, clientUid, error: error?.message || 'Zuweisung fehlgeschlagen.' })
    }
  }
  return results
}

// Undo innerhalb des 10-s-Fensters: erzeugte Makrozyklen samt der dabei
// angelegten Klienten-Routinen (sourceTemplateId) wieder entfernen.
export async function undoCoachProgramAssignments(assigned) {
  const undone = []
  for (const { clientUid, assignedId } of Array.isArray(assigned) ? assigned : []) {
    try {
      const detail = await getMacrocycle(clientUid, assignedId)
      const routineIds = (detail?.macrocycle?.routines || []).map((r) => r.sourceTemplateId).filter(Boolean)
      await deleteMacrocycle(clientUid, assignedId)
      await Promise.allSettled(routineIds.map((rid) => deleteRoutine(rid, clientUid)))
      undone.push({ clientUid, assignedId })
    } catch (error) {
      console.error('Undo failed for assignment:', assignedId, error)
    }
  }
  return undone
}

// Session → Workout-Vorlage in der Coach-Bibliothek (Routine unter dem Coach-Uid).
export async function createTemplateFromSession(coachUid, { name, exercises }) {
  const created = await createRoutine({ name, goal: null, category: 'template' }, coachUid)
  await updateRoutine(created.id, { name, exercises }, coachUid)
  return { id: created.id }
}
