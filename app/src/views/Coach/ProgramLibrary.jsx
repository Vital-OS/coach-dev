import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Copy, Loader2, Search, Trash2, Undo2, Users, X } from 'lucide-react'
import {
  assignCoachProgramToClients,
  createTemplateFromSession,
  deleteCoachProgram,
  deleteWorkoutRoutine,
  duplicateCoachProgram,
  getAllUserProfiles,
  getClientSessionsRange,
  getUid,
  listCoachPrograms,
  listRoutines,
  undoCoachProgramAssignments,
} from '@db'
import {
  buildAssignments,
  buildTemplateFromSession,
  filterPrograms,
  summarizeAssignmentResults,
  summarizeProgram,
} from './programLibrary.js'

const field = 'w-full rounded-xl border border-fit-line bg-fit-bg px-3 py-2 text-sm text-fit-ink'
const UNDO_WINDOW_MS = 10_000

// Programm-Bibliothek (#203): coach-eigene Trainingsprogramme (plan-dev-Store,
// Collection fitness/<coachUid>/coachTrainingPrograms) mit Suche, Duplizieren,
// Löschen und Multi-Assign an mehrere Klienten inkl. Undo — plus Workout-Vorlagen
// (Routines des Coaches), inkl. „aus Session erstellen“.
export default function ProgramLibrary() {
  const coachProgramsRef = useRef([])
  const [programs, setPrograms] = useState([])
  const [templates, setTemplates] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [confirmTemplateDelete, setConfirmTemplateDelete] = useState(null)
  const [assignTarget, setAssignTarget] = useState(null)
  const [clients, setClients] = useState([])
  const [selections, setSelections] = useState({})
  const [assigning, setAssigning] = useState(false)
  const [undo, setUndo] = useState(null)
  const undoTimer = useRef(null)
  const [sessionClient, setSessionClient] = useState('')
  const [sessionOptions, setSessionOptions] = useState([])
  const [sessionPick, setSessionPick] = useState('')
  const [templateName, setTemplateName] = useState('')
  const [templateBusy, setTemplateBusy] = useState(false)

  const showToast = useCallback((msg) => {
    setToast(msg)
    setTimeout(() => setToast(''), 3200)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [list, routines] = await Promise.allSettled([listCoachProgramsSafe(), listRoutines()])
      if (list.status === 'fulfilled') {
        coachProgramsRef.current = list.value
        setPrograms(list.value)
      }
      if (routines.status === 'fulfilled') setTemplates(routines.value.routines || [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    getAllUserProfiles()
      .then((profiles) => {
        setClients(
          Object.entries(profiles || {})
            .filter(([, p]) => p?.clientStatus === 'client')
            .map(([uid, p]) => ({ uid, name: p.displayName || p.email || uid }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        )
      })
      .catch(() => setClients([]))
    return () => clearTimeout(undoTimer.current)
  }, [load])

  async function listCoachProgramsSafe() {
    try {
      return await listCoachPrograms(getUid())
    } catch (error) {
      console.error(error)
      return []
    }
  }

  const visiblePrograms = useMemo(() => filterPrograms(programs, search), [programs, search])

  async function handleDuplicate(program) {
    try {
      const copy = await duplicateCoachProgram(getUid(), program)
      showToast(`„${copy.name}“ als Entwurf kopiert — veröffentlichen nicht vergessen.`)
      load()
    } catch (error) {
      showToast(error.message || 'Kopieren fehlgeschlagen.')
    }
  }

  async function handleDelete(program) {
    const ok = await deleteCoachProgram(getUid(), program.id)
    showToast(ok ? `„${program.name}“ gelöscht.` : 'Löschen fehlgeschlagen.')
    setConfirmDelete(null)
    if (ok) load()
  }

  function openAssign(program) {
    setAssignTarget(program)
    setSelections({})
  }

  function toggleClient(uid) {
    setSelections((prev) => ({
      ...prev,
      [uid]: { selected: !prev[uid]?.selected, startWeek: prev[uid]?.startWeek ?? '', note: prev[uid]?.note ?? '' },
    }))
  }

  function patchSelection(uid, patch) {
    setSelections((prev) => ({ ...prev, [uid]: { selected: true, startWeek: '', note: '', ...prev[uid], ...patch } }))
  }

  async function handleAssign() {
    if (!assignTarget || assigning) return
    const { assignments, errors } = buildAssignments(
      assignTarget,
      clients
        .map((c) => ({ clientUid: c.uid, ...(selections[c.uid]?.selected ? selections[c.uid] : { selected: false }) }))
        .filter((s) => s.selected),
    )
    if (errors.length) {
      showToast(errors[0].message)
      return
    }
    if (!assignments.length) {
      showToast('Mindestens einen Klienten auswählen.')
      return
    }
    setAssigning(true)
    try {
      const results = await assignCoachProgramToClients({ coachUid: getUid(), program: assignTarget, assignments })
      const summary = summarizeAssignmentResults(results)
      showToast(
        summary.failedCount
          ? `„${assignTarget.name}“ an ${summary.assignedCount} Klienten zugewiesen, ${summary.failedCount} fehlgeschlagen.`
          : `„${assignTarget.name}“ an ${summary.assignedCount} Klienten zugewiesen.`,
      )
      setAssignTarget(null)
      if (summary.assigned.length) {
        clearTimeout(undoTimer.current)
        setUndo({
          assigned: summary.assigned,
          label: `„${assignTarget.name}“ an ${summary.assignedCount} Klienten zugewiesen`,
        })
        undoTimer.current = setTimeout(() => setUndo(null), UNDO_WINDOW_MS)
      }
    } catch (error) {
      showToast(error.message || 'Zuweisung fehlgeschlagen.')
    } finally {
      setAssigning(false)
    }
  }

  async function handleUndo() {
    if (!undo) return
    clearTimeout(undoTimer.current)
    const undone = await undoCoachProgramAssignments(undo.assigned)
    setUndo(null)
    showToast(`Zuweisung für ${undone.length} Klienten rückgängig gemacht.`)
  }

  async function loadSessionsForClient(uid) {
    setSessionClient(uid)
    setSessionPick('')
    setSessionOptions([])
    if (!uid) return
    const from = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
    const sessions = await getClientSessionsRange(uid, from)
    setSessionOptions(
      sessions
        .filter((s) => Array.isArray(s.exercises) && s.exercises.length)
        .slice(-10)
        .reverse(),
    )
  }

  async function handleCreateTemplate() {
    if (!sessionClient || !sessionPick || templateBusy) return
    const session = sessionOptions.find((s) => s.id === sessionPick)
    if (!session) return
    setTemplateBusy(true)
    try {
      const template = buildTemplateFromSession(session, { name: templateName })
      await createTemplateFromSession(getUid(), template)
      showToast(`Vorlage „${template.name}“ gespeichert (${template.exercises.length} Übungen).`)
      setTemplateName('')
      setSessionPick('')
      load()
    } catch (error) {
      showToast(error.message || 'Vorlage konnte nicht gespeichert werden.')
    } finally {
      setTemplateBusy(false)
    }
  }

  async function handleDeleteTemplate(id) {
    await deleteWorkoutRoutine(id)
    setConfirmTemplateDelete(null)
    showToast('Vorlage gelöscht.')
    load()
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-fit-ink">
          <BookOpen size={20} /> Programm-Bibliothek
        </h2>
        <div className="relative ml-auto w-full max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-fit-dim" />
          <input
            className={`${field} pl-8`}
            placeholder="Programme durchsuchen…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </header>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="spinner" />
        </div>
      ) : visiblePrograms.length === 0 ? (
        <div className="card flex flex-col items-center justify-center py-12 text-center">
          <BookOpen size={28} className="mb-2 text-fit-dim" />
          <p className="text-sm text-fit-dim">
            {programs.length
              ? 'Keine Programme zum Suchbegriff.'
              : 'Noch keine Programme — lege im Klienten-Tab eines an.'}
          </p>
        </div>
      ) : (
        <div className="vos-card-grid">
          {visiblePrograms.map((program) => {
            const meta = summarizeProgram(program)
            return (
              <div key={program.id} className="card flex flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-fit-ink">{program.name}</h3>
                  {meta.isPublished ? (
                    <span className="rounded-full bg-fit-green/15 px-2 py-0.5 text-[11px] font-semibold text-fit-green">
                      v{meta.headVersion}
                    </span>
                  ) : (
                    <span className="rounded-full bg-fit-line/40 px-2 py-0.5 text-[11px] font-semibold text-fit-dim">
                      Entwurf
                    </span>
                  )}
                </div>
                {program.goal && <p className="text-xs text-fit-dim">{program.goal}</p>}
                <p className="text-[11px] text-fit-dim">
                  {meta.workoutCount} Einheiten · {meta.durationWeeks} Wochen
                </p>
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    className="vos-btn vos-btn-sm"
                    onClick={() => openAssign(program)}
                    disabled={!meta.isPublished}
                    title={meta.isPublished ? 'An Klienten zuweisen' : 'Erst veröffentlichen'}
                  >
                    <Users size={13} /> Zuweisen
                  </button>
                  <button type="button" className="vos-btn vos-btn-sm" onClick={() => handleDuplicate(program)}>
                    <Copy size={13} /> Duplizieren
                  </button>
                  {confirmDelete === program.id ? (
                    <button
                      type="button"
                      className="vos-btn vos-btn-sm vos-btn-danger"
                      onClick={() => handleDelete(program)}
                    >
                      Wirklich löschen?
                    </button>
                  ) : (
                    <button type="button" className="vos-btn vos-btn-sm" onClick={() => setConfirmDelete(program.id)}>
                      <Trash2 size={13} /> Löschen
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <section className="border-t border-fit-line pt-4">
        <h3 className="mb-3 text-sm font-semibold text-fit-ink">Workout-Vorlagen</h3>
        <div className="card mb-3 flex flex-wrap items-end gap-2 p-4">
          <label className="flex flex-col gap-1 text-xs text-fit-dim">
            Klient
            <select className={field} value={sessionClient} onChange={(e) => loadSessionsForClient(e.target.value)}>
              <option value="">— Session wählen —</option>
              {clients.map((c) => (
                <option key={c.uid} value={c.uid}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-fit-dim">
            Session (letzte 30 Tage)
            <select
              className={field}
              value={sessionPick}
              onChange={(e) => setSessionPick(e.target.value)}
              disabled={!sessionOptions.length}
            >
              <option value="">{sessionOptions.length ? '— Session —' : 'Keine Sessions mit Übungen'}</option>
              {sessionOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.date} · {s.exercises.length} Übungen
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-fit-dim">
            Vorlagen-Name
            <input
              className={field}
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="z. B. Push A"
            />
          </label>
          <button
            type="button"
            className="vos-btn vos-btn-sm"
            onClick={handleCreateTemplate}
            disabled={!sessionPick || !templateName.trim() || templateBusy}
          >
            {templateBusy ? <Loader2 size={13} className="animate-spin" /> : null} Aus Session erstellen
          </button>
        </div>
        {templates.length === 0 ? (
          <p className="text-xs text-fit-dim">Noch keine Workout-Vorlagen.</p>
        ) : (
          <div className="vos-card-grid">
            {templates.map((tpl) => (
              <div key={tpl.id} className="card flex items-center justify-between gap-2 p-3">
                <div>
                  <p className="text-sm font-medium text-fit-ink">{tpl.name}</p>
                  <p className="text-[11px] text-fit-dim">{tpl.exerciseCount || 0} Übungen</p>
                </div>
                {confirmTemplateDelete === tpl.id ? (
                  <button
                    type="button"
                    className="vos-btn vos-btn-sm vos-btn-danger"
                    onClick={() => handleDeleteTemplate(tpl.id)}
                  >
                    Wirklich?
                  </button>
                ) : (
                  <button type="button" className="vos-btn vos-btn-sm" onClick={() => setConfirmTemplateDelete(tpl.id)}>
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {assignTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
          onClick={() => !assigning && setAssignTarget(null)}
        >
          <div className="card max-h-[80dvh] w-full max-w-lg overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold text-fit-ink">„{assignTarget.name}“ zuweisen</h3>
              <button
                type="button"
                className="vos-btn vos-btn-sm"
                onClick={() => setAssignTarget(null)}
                disabled={assigning}
              >
                <X size={14} />
              </button>
            </div>
            {clients.length === 0 ? (
              <p className="text-sm text-fit-dim">Keine Klienten mit Status „Klient“ gefunden.</p>
            ) : (
              <div className="space-y-2">
                {clients.map((c) => {
                  const sel = selections[c.uid] || {}
                  return (
                    <div key={c.uid} className="rounded-xl border border-fit-line p-3">
                      <label className="flex cursor-pointer items-center gap-2 text-sm text-fit-ink">
                        <input type="checkbox" checked={!!sel.selected} onChange={() => toggleClient(c.uid)} />
                        {c.name}
                      </label>
                      {sel.selected && (
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <label className="flex flex-col gap-1 text-[11px] text-fit-dim">
                            Startwoche (optional)
                            <input
                              className={field}
                              type="number"
                              min={1}
                              max={summarizeProgram(assignTarget).durationWeeks}
                              value={sel.startWeek ?? ''}
                              onChange={(e) => patchSelection(c.uid, { startWeek: e.target.value })}
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-[11px] text-fit-dim">
                            Notiz (optional)
                            <input
                              className={field}
                              value={sel.note ?? ''}
                              onChange={(e) => patchSelection(c.uid, { note: e.target.value })}
                              placeholder="z. B. Knie schonen"
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="vos-btn vos-btn-sm"
                onClick={() => setAssignTarget(null)}
                disabled={assigning}
              >
                Abbrechen
              </button>
              <button
                type="button"
                className="vos-btn vos-btn-sm"
                onClick={handleAssign}
                disabled={assigning || !Object.values(selections).some((s) => s?.selected)}
              >
                {assigning ? <Loader2 size={13} className="animate-spin" /> : <Users size={13} />}
                Zuweisen
              </button>
            </div>
          </div>
        </div>
      )}

      {undo && (
        <div
          className="vos-sheet vos-sheet-in fixed left-1/2 z-[65] flex -translate-x-1/2 items-center gap-3 rounded-full px-5 py-2.5 text-xs font-semibold text-fit-accent shadow-lg"
          style={{
            bottom: 'calc(var(--mobile-nav-height, 0px) + 16px)',
            border: '1px solid color-mix(in srgb, var(--ink) 8%, transparent)',
          }}
        >
          <span>{undo.label}</span>
          <button type="button" className="vos-btn vos-btn-sm" onClick={handleUndo}>
            <Undo2 size={13} /> Rückgängig
          </button>
        </div>
      )}

      {toast && (
        <div
          className="vos-sheet vos-sheet-in fixed left-1/2 z-[65] -translate-x-1/2 rounded-full px-5 py-2.5 text-xs font-semibold text-fit-accent shadow-lg"
          style={{
            bottom: 'calc(var(--mobile-nav-height, 0px) + 16px)',
            border: '1px solid color-mix(in srgb, var(--ink) 8%, transparent)',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  )
}
