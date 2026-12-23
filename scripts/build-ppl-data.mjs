#!/usr/bin/env node
/* eslint-env node */
// Generiert push.generated.js / pull.generated.js / legs.generated.js aus den
// expert-approved Exercises (kb/exercises/**/*.yml, ohne unreviewed_wger.yml).
// Yuhonas kommt nicht mehr als YAML-Dump (vendor/exercises.json + Runtime-Mirror).
// "expert" wie im Python-Resolver: jede Datei in kb/exercises/ außer dem
// wger-Dump zählt als approved.
import { kbDir } from './kb-dir.mjs'
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as yaml from 'js-yaml'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(__dirname, '..')
const EXERCISES_DIR = join(kbDir(), 'exercises')
const OUT_DIR = join(REPO_ROOT, 'src/app/src/lib/db/firestore')

const UNREVIEWED_FILES = new Set(['unreviewed_wger.yml'])

// Kategorie -> Split-Bucket. Alles andere (core, strength, stretching, ...)
// gehört zu keinem der drei Split-Tage und wird ausgelassen.
const CATEGORY_TO_BUCKET = {
  push: 'push',
  pull: 'pull',
  squat: 'legs',
  lunge: 'legs',
  legs: 'legs',
}

const EXPORT_FIELDS = [
  'exercise_id',
  'id',
  'display_name',
  'name',
  'german',
  'english',
  'category',
  'movement_pattern',
  'movements',
  'equipment',
  'primary_muscles',
  'secondary_muscles',
  'stabilizers',
  'tags',
  'wger_id',
  'yuhonas_id',
  'external_ids',
  'source_selection',
  // Ohne diese Marker stuft searchExercises/_getExerciseSource kuratierte
  // YAML-Übungen als wger/yuhonas ein (Tags) — bei Coach-only-Filter
  // verschwinden dann alle Kraft-Übungen außer speziellen Pfaden (z. B. 6Pack).
  'source',
  'approved_at',
  'review_state',
]

function walkYamlFiles(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) {
      out.push(...walkYamlFiles(full))
    } else if (entry.endsWith('.yml') && !UNREVIEWED_FILES.has(entry)) {
      out.push(full)
    }
  }
  return out
}

function loadYaml(path) {
  try {
    return yaml.load(readFileSync(path, 'utf-8'))
  } catch (err) {
    console.warn(`build-ppl-data: übersprungen (${relative(REPO_ROOT, path)}): ${err.message}`)
    return null
  }
}

function slim(exercise) {
  const out = {}
  for (const field of EXPORT_FIELDS) {
    const value = exercise[field]
    if (value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0)) {
      out[field] = value
    }
  }
  out.id = exercise.exercise_id || exercise.id
  // YAML in kb/exercises/** (außer unreviewed_*) = expert-approved — auch wenn
  // die Datei noch kein source-Feld trägt.
  if (!out.source) out.source = 'expert'
  return out
}

const buckets = { push: new Map(), pull: new Map(), legs: new Map() }

for (const file of walkYamlFiles(EXERCISES_DIR)) {
  const doc = loadYaml(file)
  const exercises = doc?.exercises
  if (!Array.isArray(exercises)) continue
  for (const ex of exercises) {
    if (!ex || (!ex.exercise_id && !ex.id)) continue
    const bucket =
      CATEGORY_TO_BUCKET[
        String(ex.category || '')
          .trim()
          .toLowerCase()
      ]
    if (!bucket) continue
    const id = ex.exercise_id || ex.id
    if (buckets[bucket].has(id)) continue // erste Fundstelle gewinnt
    buckets[bucket].set(id, slim(ex))
  }
}

const banner = `// AUTO-GENERATED — nicht manuell editieren.
// Quelle: fitness/catalog/kb/exercises/**/*.yml (expert-approved, alles außer
// expert exercises (ohne unreviewed_wger.yml), gruppiert nach category.
// Neu erzeugen: npm run build:ppl-data (läuft automatisch via build:kb-data).
`

function writeBucket(name, exportName) {
  const list = [...buckets[name].values()].sort((a, b) =>
    (a.display_name || a.id).localeCompare(b.display_name || b.id),
  )
  const outFile = join(OUT_DIR, `${name}.generated.js`)
  const out = `${banner}
export const ${exportName} = ${JSON.stringify(list, null, 2)};

export default ${exportName};
`
  writeFileSync(outFile, out)
  console.log(`${relative(REPO_ROOT, outFile)} geschrieben: ${list.length} Übungen.`)
}

writeBucket('push', 'PUSH_EXERCISES')
writeBucket('pull', 'PULL_EXERCISES')
writeBucket('legs', 'LEGS_EXERCISES')
