// Formularmodell für den Inbox-Draft-Editor: YAML ⇄ Formularwerte, ohne UI.
import { dump, load } from 'js-yaml'

const SCALARS = ['display_name', 'category', 'description']
const CSV = ['equipment', 'primary_muscles', 'secondary_muscles', 'stabilizers']
const LINES = ['coaching_notes', 'common_errors']
export const FORM_KEYS = [...SCALARS, ...CSV, ...LINES]

/** Draft-Datei: `{ exercises: [ex] }` oder flach – wie das Backend (exercises_inbox.py). */
export function exerciseOf(doc) {
  return Array.isArray(doc?.exercises) && doc.exercises[0] && typeof doc.exercises[0] === 'object'
    ? doc.exercises[0]
    : doc
}

export function parseDraft(text) {
  const doc = load(text)
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('Draft ist kein Objekt')
  return doc
}

const asList = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => String(x))

export function toForm(doc) {
  const ex = exerciseOf(doc)
  const form = {}
  for (const k of SCALARS) form[k] = ex[k] == null ? '' : String(ex[k])
  for (const k of CSV) form[k] = asList(ex[k]).join(', ')
  for (const k of LINES) form[k] = asList(ex[k]).join('\n')
  return form
}

const splitCsv = (s) =>
  String(s || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
const splitLines = (s) =>
  String(s || '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)

/** Schreibt nur geänderte Felder zurück; alles andere (Quellen, Schema …) bleibt unberührt. */
export function applyForm(doc, form) {
  const next = structuredClone(doc)
  const ex = exerciseOf(next)
  const before = toForm(doc)
  for (const k of FORM_KEYS) {
    if (form[k] === before[k]) continue
    if (SCALARS.includes(k)) ex[k] = form[k].trim()
    else ex[k] = CSV.includes(k) ? splitCsv(form[k]) : splitLines(form[k])
  }
  if (form.display_name !== before.display_name && ex.name === before.display_name) ex.name = ex.display_name
  return next
}

export const stringifyDraft = (doc) => dump(doc, { lineWidth: -1, noRefs: true, sortKeys: false })

export const isDirty = (doc, form) => FORM_KEYS.some((k) => form[k] !== toForm(doc)[k])
