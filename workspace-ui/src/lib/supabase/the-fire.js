import { supabase } from './client.js'

async function value(query) {
  const { data, error } = await query
  if (error) throw error
  return data
}

// THE FIRE 4x4: gesonderter Produktzugang über dedizierte Supabase-RPCs.
// Kein Teil der Plan-Generierung — nur die Tabelle the_fire_blueprints.
export const FIRE_DAY_COUNT = 4

export const DEFAULT_FIRE_DAYS = [
  { focus: 'Brust & Core', exercises: [] },
  { focus: 'Rücken & Core', exercises: [] },
  { focus: 'Beine & Core', exercises: [] },
  { focus: 'Schultern & Core', exercises: [] },
]

export const listFireBlueprints = () => value(supabase.rpc('the_fire_4x4_list_blueprints'))

export const saveFireBlueprint = (recipient, days, enabled) =>
  value(
    supabase.rpc('the_fire_4x4_set_blueprint', {
      p_recipient: recipient.trim(),
      p_days: sanitizeFireDays(days),
      p_enabled: enabled,
    }),
  )

// Editor-Zustand in die 4x4-Struktur bringen: Texte trimmen, leere
// Übungszeilen verwerfen. Die Server-RPC validiert die Struktur erneut.
export function sanitizeFireDays(days) {
  if (!Array.isArray(days) || days.length !== FIRE_DAY_COUNT)
    throw new Error('THE FIRE 4x4 braucht genau 4 Schwerpunkte.')
  return days.map((day) => {
    const focus = String(day?.focus ?? '').trim()
    if (!focus) throw new Error('Jeder Tag braucht einen Schwerpunkt.')
    const exercises = (Array.isArray(day?.exercises) ? day.exercises : [])
      .map((exercise) => ({
        name: String(exercise?.name ?? '').trim(),
        dose: String(exercise?.dose ?? '').trim(),
        note: String(exercise?.note ?? '').trim(),
      }))
      .filter((exercise) => exercise.name)
    return { focus, exercises }
  })
}
