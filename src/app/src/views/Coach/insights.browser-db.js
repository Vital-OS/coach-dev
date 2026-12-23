let rejectReview = true
let rejectDrafts = true
export const fixtureState = { calls: [] }
export async function checkClientGaps(uid) {
  fixtureState.calls.push(['gaps', uid])
  throw new Error('Prüfdienst nicht erreichbar')
}
export async function getCoachDrafts({ uid }) {
  fixtureState.calls.push(['drafts', uid])
  if (rejectDrafts) {
    rejectDrafts = false
    throw new Error('Entwurfsdienst nicht erreichbar')
  }
  return [
    {
      id: `draft-${uid}`,
      uid,
      name: uid,
      kind: 'feedback',
      status: 'pending',
      text: `Entwurf für ${uid}`,
      created_at: '2026-11-12',
    },
  ]
}
export async function reviewCoachDraft(id, uid, status) {
  fixtureState.calls.push(['review', id, uid, status])
  if (rejectReview) {
    rejectReview = false
    return { ok: false }
  }
  return { ok: true }
}
let failHabitLoad = true
let failHabitSave = true
let habitConfig = { tags: ['Push'], targetCycles: 6 }
export async function getClientJournalFeed() {
  return []
}
export async function getClientHabitCycleConfig() {
  if (failHabitLoad) {
    failHabitLoad = false
    throw new Error('unavailable')
  }
  return structuredClone(habitConfig)
}
export async function saveClientHabitCycleConfig(uid, config) {
  fixtureState.calls.push(['habit-save', uid, structuredClone(config)])
  if (failHabitSave) {
    failHabitSave = false
    return { ok: false }
  }
  habitConfig = structuredClone(config)
  return { ok: true }
}
export async function getGlobalJournalFeed() {
  if (fixtureState.feedFail) throw new Error('offline')
  return [
    { id: 'same-day', userId: 'a', type: 'workout', date: '2026-11-12', coachFeedback: 'Feedback A' },
    { id: 'same-day', userId: 'b', type: 'workout', date: '2026-11-12', coachFeedback: 'Feedback B' },
    { id: 'same-day', userId: 'a', type: 'journal', date: '2026-11-12', coachFeedback: 'Journal A' },
  ]
}
export async function getAllUserProfiles() {
  fixtureState.calls.push(['profiles'])
  if (fixtureState.profilesFail) throw new Error('Klienten konnten nicht geladen werden.')
  if (fixtureState.profilesDeferred)
    return new Promise((resolve) => {
      fixtureState.resolveProfiles = resolve
    })
  return { a: { displayName: 'Anna' }, b: { displayName: 'Ben' } }
}
export function saveCoachFeedback(uid, id, type, text) {
  fixtureState.calls.push(['feedback', uid, id, type, text])
  return new Promise((resolve) => {
    fixtureState.feedbackPending ||= {}
    fixtureState.feedbackPending[uid] = resolve
  })
}

export function getUid() {
  if (fixtureState.denyUid) throw new Error('Nicht eingeloggt')
  return 'fixture-coach'
}

export function watchClientUnread(uid, callback) {
  fixtureState.calls.push(['watch-unread', uid])
  callback(2)
  return () => fixtureState.calls.push(['stop-unread', uid])
}

export function getAnatomy(id) {
  fixtureState.calls.push(['anatomy', id])
  return new Promise((resolve, reject) => {
    fixtureState.anatomyPending ||= {}
    fixtureState.anatomyPending[id] = { resolve, reject }
  })
}
export const describeCoachError = (error) => error.message
function inspectorWrite(kind, id, data) {
  fixtureState.calls.push([kind, id, data])
  return new Promise((resolve, reject) => {
    fixtureState.inspectorWrites ||= {}
    fixtureState.inspectorWrites[kind] = { resolve, reject }
  })
}
export const approveInbox = (id) => inspectorWrite('approve', id)
export const deleteInbox = (id) => inspectorWrite('delete', id)
export const downloadText = approveInbox
export const exportFitnessData = approveInbox
export const reenrichInbox = approveInbox
export const saveAnatomy = (id, data) => inspectorWrite('save-anatomy', id, data)
export const saveExercise = (id, data) => inspectorWrite('save-exercise', id, data)
export async function editExerciseSources(id, payload) {
  if (!fixtureState.sourceApi) return approveInbox(id)
  const response = await fetch(`${fixtureState.sourceApi}/fitness/inbox/${id}/link-source`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.detail || 'Source API failed')
  return result
}
export function updateUserProfile(uid, data) {
  fixtureState.calls.push(['profile-save', uid, data])
  return new Promise((resolve, reject) => {
    fixtureState.profileWrites ||= {}
    fixtureState.profileWrites[uid] = { resolve, reject }
  })
}

export function getClientRoutinesProgress(uid) {
  fixtureState.calls.push(['rotation-progress', uid])
  return new Promise((resolve, reject) => {
    fixtureState.rotationPending ||= {}
    fixtureState.rotationPending[uid] = { resolve, reject }
  })
}
