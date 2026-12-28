import { useEffect, useState } from 'react'
import { Save, X } from 'lucide-react'
import { readGithubDraft, writeGithubDraft } from '../../lib/db/firestore/githubDraft.js'
import { applyForm, isDirty, parseDraft, stringifyDraft, toForm } from './draftModel.js'

// Feld-Editor für einen Inbox-Draft. Liest/schreibt `inbox/*.yml` direkt über die
// Cloud Function (kein GitHub-Wechsel). Gespeichert wird per Commit mit der gelesenen
// sha; wurde der Draft zwischenzeitlich geändert, bricht GitHub ab und der Editor lädt neu.
const FIELDS = [
  ['display_name', 'Name', 'input'],
  ['category', 'Kategorie', 'input'],
  ['equipment', 'Equipment (Komma)', 'input'],
  ['primary_muscles', 'Primäre Muskeln (Komma)', 'input'],
  ['secondary_muscles', 'Sekundäre Muskeln (Komma)', 'input'],
  ['stabilizers', 'Stabilisatoren (Komma)', 'input'],
  ['description', 'Beschreibung', 'textarea'],
  ['coaching_notes', 'Coaching-Notizen (eine pro Zeile)', 'textarea'],
  ['common_errors', 'Fehlerbilder (eine pro Zeile)', 'textarea'],
]

export default function DraftEditor({ path, onClose, onSaved }) {
  const [state, setState] = useState({ status: 'loading' })
  const [form, setForm] = useState(null)

  const load = async () => {
    setState({ status: 'loading' })
    try {
      const file = await readGithubDraft(path)
      const doc = parseDraft(file.content)
      setForm(toForm(doc))
      setState({ status: 'ready', doc, sha: file.sha })
    } catch (e) {
      setState({ status: 'error', message: e?.message || 'Draft konnte nicht geladen werden' })
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: einmal je Pfad laden
  useEffect(() => {
    load()
  }, [path])

  const save = async () => {
    setState((s) => ({ ...s, status: 'saving', message: '' }))
    try {
      const content = stringifyDraft(applyForm(state.doc, form))
      const name = form.display_name || path
      await writeGithubDraft({ path, content, sha: state.sha, message: `Coach: ${name} bearbeitet` })
      onSaved?.()
      onClose?.()
    } catch (e) {
      const conflict = e?.code === 'functions/aborted'
      setState((s) => ({
        ...s,
        status: 'ready',
        message: conflict
          ? 'Draft wurde zwischenzeitlich geändert – neu laden.'
          : e?.message || 'Speichern fehlgeschlagen',
        conflict,
      }))
    }
  }

  if (state.status === 'loading') return <div className="spinner" aria-label="Lädt" />
  if (state.status === 'error')
    return (
      <p role="alert" className="text-xs text-fit-red">
        {state.message}
      </p>
    )

  const dirty = isDirty(state.doc, form)
  return (
    <form
      className="flex flex-col gap-2 border-t border-fit-line pt-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (dirty && state.status !== 'saving') save()
      }}
    >
      {FIELDS.map(([key, label, kind]) => (
        <label key={key} className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-fit-dim">
          {label}
          {kind === 'textarea' ? (
            <textarea
              className="input min-h-[72px] text-xs normal-case tracking-normal"
              value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
            />
          ) : (
            <input
              className="input text-xs normal-case tracking-normal"
              value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
            />
          )}
        </label>
      ))}
      {state.message && (
        <p role="alert" className="text-xs text-fit-red">
          {state.message}
        </p>
      )}
      <div className="vos-action-row">
        <button type="button" className="vos-btn" onClick={onClose}>
          <X size={13} /> Abbrechen
        </button>
        {state.conflict && (
          <button type="button" className="vos-btn mid" onClick={load}>
            Neu laden
          </button>
        )}
        <button type="submit" className="vos-btn go" disabled={!dirty || state.status === 'saving'}>
          <Save size={13} /> {state.status === 'saving' ? 'Speichert…' : 'Speichern'}
        </button>
      </div>
    </form>
  )
}
