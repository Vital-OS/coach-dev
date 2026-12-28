import {
  isCuratedExercise as _isExpert,
  mergeExercisePool,
  supersededSourceRefs as _buildSupersededExternalRefs,
  isSupersededSource as _isSupersededExternalExercise,
} from '../shared/catalogSources.js'
/**
 * firestore/kb.js — Exercise Knowledge Base CRUD for Firestore.
 * Favourites are localStorage-backed and mode-agnostic (→ shared/favourites.js).
 */

import { collection, doc, setDoc, getDoc, getDocs, serverTimestamp } from 'firebase/firestore'

import { db } from '../../../firebase.js'
import { getStaticMuscle, getStaticMuscleDocs } from '../../kb/muscles.js'
import { normalizeExerciseRecord } from '../shared/exercise.js'
import { PUSH_EXERCISES } from './push.generated.js'
import { PULL_EXERCISES } from './pull.generated.js'
import { LEGS_EXERCISES } from './legs.generated.js'
export { getFavourites, toggleFavourite } from '../shared/favourites.js'

const BUNDLED_EXPERTS = [...PUSH_EXERCISES, ...PULL_EXERCISES, ...LEGS_EXERCISES].filter(_isExpert)

// EXERCISE_BULK_DATA (scripts/build-exercise-bulk-data.mjs, aus
// unreviewed_wger.yml/unreviewed_yuhonas.yml) deckt den statischen,
// praktisch nie wechselnden Rohimport-Teil des Katalogs ab (~1700 Übungen).
// Der große Datenblock wird erst bei der Suche als eigener Chunk geladen,
// damit er nicht im initialen Coach-Bundle landet.
let _bulkDataPromise = null
function _loadBulkData() {
  if (!_bulkDataPromise) {
    _bulkDataPromise = import('./exerciseBulkData.generated.js')
      .then(({ EXERCISE_BULK_DATA }) => ({
        data: EXERCISE_BULK_DATA,
        ids: new Set(EXERCISE_BULK_DATA.map((ex) => ex.exercise_id || ex.id)),
      }))
      .catch((error) => {
        _bulkDataPromise = null
        throw error
      })
  }
  return _bulkDataPromise
}

// ── Exercises ─────────────────────────────────────────────────────────────────

export async function getExercise(exerciseId) {
  const snap = await getDoc(doc(db, 'fitness', 'kb', 'exercises', exerciseId))
  if (!snap.exists()) return null
  return snap.data()
}

export async function getAllExercises() {
  const snap = await getDocs(collection(db, 'fitness', 'kb', 'exercises'))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

// Wie getAllExercises(), aber ohne die Bulk-Übungen, die als separater Chunk
// geladen werden (EXERCISE_BULK_DATA) — vermeidet, ~1700 Docs live zu laden,
// nur um sie danach wegzufiltern.
async function _getCuratedExercises(bulkIds) {
  const snap = await getDocs(collection(db, 'fitness', 'kb', 'exercises'))
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((ex) => _isExpert(ex) || !bulkIds.has(ex.exercise_id || ex.id))
}

export async function saveExercise(exerciseId, data) {
  const exId = exerciseId || data.exercise_id || data.id
  if (!exId) return { ok: false, error: 'missing_id' }
  await setDoc(
    doc(db, 'fitness', 'kb', 'exercises', exId),
    {
      ...data,
      updated_at: serverTimestamp(),
    },
    { merge: true },
  )
  _searchCache = null
  return { ok: true, id: exId }
}

// Client-side fuzzy search — Firestore has no full-text index.
// Load once, cache in module scope, score in browser.
let _searchCache = null
export function invalidateExerciseSearch() {
  _searchCache = null
}

const DEFAULT_SESSION_SOURCES = { wger: true, yuhonas: true, coach: true }

function _normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function _loadSessionSources() {
  try {
    const raw = JSON.parse(localStorage.getItem('fitness-sessionSources') || '{}')
    return { ...DEFAULT_SESSION_SOURCES, ...(raw || {}) }
  } catch {
    return { ...DEFAULT_SESSION_SOURCES }
  }
}

function _getExerciseSource(ex) {
  const tags = Array.isArray(ex?.tags) ? ex.tags : []
  if (_isExpert(ex)) return 'coach'
  if (tags.includes('yuhonas') || ex?.yuhonas_id) return 'yuhonas'
  if (tags.includes('wger') || tags.includes('unreviewed') || ex?.wger_id) return 'wger'
  return 'coach'
}

export async function searchExercises(query, limit = 12) {
  const q = String(query || '').trim()
  if (!q) return { ok: true, results: [], query: q, suggestions: [] }
  if (!_searchCache) {
    const { data: bulkExercises, ids: bulkIds } = await _loadBulkData()
    const curated = await _getCuratedExercises(bulkIds).catch(() => [])
    _searchCache = mergeExercisePool(bulkExercises, [...BUNDLED_EXPERTS, ...curated])
  }

  const sources = _loadSessionSources()
  const superseded = _buildSupersededExternalRefs(_searchCache)
  const pool = _searchCache.filter((ex) => {
    if (_isSupersededExternalExercise(ex, superseded)) return false
    const tags = Array.isArray(ex?.tags) ? ex.tags : []
    if (ex?.archived || tags.includes('archived')) return false
    const source = _getExerciseSource(ex)
    return sources[source] !== false
  })

  const qn = _normalize(q)
  const qTokens = qn.split(' ').filter(Boolean)
  const scored = pool
    .map((ex) => {
      const hay = [
        ex.display_name,
        ex.german,
        ex.english,
        ex.name,
        ex.exercise_id,
        ex.id,
        ...(ex.aliases || []),
        ...(ex.search_aliases || []),
        ...(ex.tags || []),
      ].map(_normalize)
      let score = 0
      if (hay.some((h) => h === qn)) score = 100
      else if (hay.some((h) => h.startsWith(qn))) score = 80
      else if (hay.some((h) => h.includes(qn))) score = 60
      else if (qTokens.length > 1 && qTokens.every((t) => hay.some((h) => h.includes(t)))) score = 50
      else if (qTokens.some((t) => hay.some((h) => h.includes(t)))) score = 20
      return { ex, score }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)

  const results = scored.map(({ ex }) =>
    normalizeExerciseRecord({
      ...ex,
      id: ex.exercise_id || ex.id,
      name: ex.display_name || ex.german || ex.name || ex.exercise_id || ex.id,
      source: _getExerciseSource(ex),
    }),
  )
  return {
    ok: true,
    source: 'firestore',
    query: q,
    results,
    suggestions: results.slice(0, 3).map((r) => ({ canonical_id: r.id, display_name: r.name })),
  }
}

// Push/Pull/Legs-Split der expert-approved Exercises, offline verfügbar wie
// EXERCISE_BULK_DATA (scripts/build-ppl-data.mjs, aus kb/exercises/**/*.yml,
// siehe fitness/catalog/kb/AGENTS.md). Kein Firestore-Fetch nötig — Bucket
// wächst nur, wenn ein Coach eine neue Übung approved + neu gebaut wird.
export function getPushPullLegsCatalog() {
  return { push: PUSH_EXERCISES, pull: PULL_EXERCISES, legs: LEGS_EXERCISES }
}

// ── Anatomy & Muscles ─────────────────────────────────────────────────────────

export async function getAnatomy(exerciseId) {
  const snap = await getDoc(doc(db, 'fitness', 'kb', 'anatomy', exerciseId))
  if (!snap.exists()) return null
  return snap.data()
}

export async function saveAnatomy(exerciseId, data) {
  const exId = exerciseId || data.exercise_id || data.id
  if (!exId) return { ok: false, error: 'missing_id' }
  await setDoc(
    doc(db, 'fitness', 'kb', 'anatomy', exId),
    {
      ...data,
      exercise_id: exId,
      updated_at: serverTimestamp(),
    },
    { merge: true },
  )
  return { ok: true, exercise_id: exId, lesson: { ...data, exercise_id: exId } }
}
export async function getAllMuscles() {
  return getStaticMuscleDocs()
}

export async function getMuscle(muscleId) {
  return getStaticMuscle(muscleId)
}

// Anatomy & Muscles CRUD weiter oben definiert.

// Inbox-Funktionen (sendToInbox, queueForEnrichment, getInbox, approveInbox,
// reenrichInbox, ...) leben jetzt in ./inbox.js — siehe index.firestore.js-Barrel.
