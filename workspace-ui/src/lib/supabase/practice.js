import { supabase } from './client.js'

async function value(query) {
  const { data, error } = await query
  if (error) throw error
  return data
}
export async function requireCoach() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  if (error) throw error
  if (!user) throw new Error('Bitte anmelden.')
  const profile = await value(supabase.from('profiles').select('role').eq('id', user.id).single())
  if (profile.role !== 'coach') throw new Error('Dieses Konto hat keinen Coach-Zugriff.')
}
export const listClients = () =>
  value(supabase.from('client_workspaces').select('slug,name,status,firebase_uid').order('name'))
export const listDocuments = (slug) =>
  value(supabase.from('client_documents').select('id,slug,path,kind,body,updated_at').eq('slug', slug).order('path'))
export const listPlans = (slug) =>
  value(
    supabase.from('client_plans').select('id,slug,plan_key,path,plan,updated_at').eq('slug', slug).order('plan_key'),
  )
export const addNote = (slug, body) => {
  if (!body.trim()) throw new Error('Die Notiz ist leer.')
  return value(
    supabase
      .from('client_documents')
      .insert({ slug, kind: 'coaching_note', path: `coaching-notes/${crypto.randomUUID()}.md`, body })
      .select()
      .single(),
  )
}
export const legacyNotePath = (date) => `coaching-notes/legacy/${date}.md`
export const legacyNoteBody = (date, body) => `## Gesprächsnotiz — ${date}\n\n${String(body || '').trim()}\n`
export const importLegacyNote = (slug, date, body) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Das Datum der lokalen Notiz ist ungültig.')
  if (!String(body || '').trim()) throw new Error('Die lokale Notiz ist leer.')
  const content = legacyNoteBody(date, body)
  if (!content.trim()) throw new Error('Die lokale Notiz ist leer.')
  return value(
    supabase
      .from('client_documents')
      .insert({ slug, kind: 'coaching_note', path: legacyNotePath(date), body: content })
      .select()
      .single(),
  )
}
// Optimistic concurrency: a stale tab must never overwrite a newer cloud edit.
export async function saveDocument(document, body) {
  const rows = await value(
    supabase
      .from('client_documents')
      .update({ body })
      .eq('id', document.id)
      .eq('slug', document.slug)
      .eq('updated_at', document.updated_at)
      .select(),
  )
  if (rows.length !== 1)
    throw new Error(
      'Inzwischen geändert oder Zugriff entzogen. Text kopieren und neu laden; nichts wurde überschrieben.',
    )
  return rows[0]
}
