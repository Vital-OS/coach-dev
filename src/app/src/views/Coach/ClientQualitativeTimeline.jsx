import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  approveCoachingTimelineReview,
  createCoachingTimelineEntry,
  deleteCoachingTimelineEntry,
  getClientJournalFeed,
  getClientReviewSources,
  listCoachingTimeline,
  updateCoachingTimelineEntry,
} from '@db'
import {
  KIND_LABELS,
  TIMELINE_KINDS,
  buildReviewDraft,
  combineTimelineItems,
  filterTimelineItems,
  formatAssessment,
  isIsoDate,
} from './qualitativeTimeline.js'

function localToday() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function daysAgo(days) {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function errorText(error) {
  return error?.message || String(error || 'Unbekannter Fehler')
}

function makeForm(kind = 'note') {
  const today = localToday()
  return {
    kind,
    title: '',
    body: '',
    occurredOn: today,
    energy: '',
    sleep: '',
    strain: '',
    bodyContact: '',
    sources: [],
    relatedSessionId: null,
    relatedPlanId: null,
    reviewFrom: daysAgo(13),
    reviewTo: today,
  }
}

function RatingSelect({ label, value, onChange }) {
  return (
    <label className="space-y-1 text-xs text-fit-dim">
      {label}
      <select
        className="w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Nicht angegeben</option>
        {[1, 2, 3, 4, 5].map((number) => (
          <option key={number} value={number}>
            {number} / 5
          </option>
        ))}
      </select>
    </label>
  )
}

export default function ClientQualitativeTimeline({ clientUid }) {
  const [entries, setEntries] = useState([])
  const [journalItems, setJournalItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [journalError, setJournalError] = useState('')
  const [kindFilter, setKindFilter] = useState('all')
  const [fromFilter, setFromFilter] = useState('')
  const [toFilter, setToFilter] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState(null)
  const [form, setForm] = useState(() => makeForm())
  const [sourceInfo, setSourceInfo] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!clientUid) return
    setLoading(true)
    setError('')
    try {
      const timeline = await listCoachingTimeline(clientUid)
      setEntries(timeline)
    } catch (err) {
      setError(`Eigene Zeitachsen-Einträge konnten nicht geladen werden: ${errorText(err)}`)
    }
    try {
      const journal = await getClientJournalFeed(clientUid, 100)
      setJournalItems(Array.isArray(journal) ? journal : [])
      setJournalError('')
    } catch (err) {
      setJournalError(`Trainings- und Journaldaten konnten nicht geladen werden: ${errorText(err)}`)
    }
    setLoading(false)
  }, [clientUid])

  useEffect(() => {
    setEntries([])
    setJournalItems([])
    setFormOpen(false)
    setEditingEntry(null)
    setSourceInfo('')
    load()
  }, [load])

  const items = useMemo(() => combineTimelineItems({ journalItems, timelineEntries: entries }), [journalItems, entries])
  const visibleItems = useMemo(
    () => filterTimelineItems(items, { kind: kindFilter, from: fromFilter, to: toFilter }),
    [items, kindFilter, fromFilter, toFilter],
  )

  const openNew = (kind) => {
    setEditingEntry(null)
    setForm(makeForm(kind))
    setSourceInfo('')
    setFormOpen(true)
    setError('')
  }

  const openEdit = (entry) => {
    setEditingEntry(entry)
    setForm({
      kind: entry.kind,
      title: entry.title || '',
      body: entry.body || '',
      occurredOn: entry.occurredOn,
      energy: entry.energy ?? '',
      sleep: entry.sleep ?? '',
      strain: entry.strain ?? '',
      bodyContact: entry.bodyContact ?? '',
      sources: Array.isArray(entry.sources) ? entry.sources : [],
      relatedSessionId: entry.relatedSessionId || null,
      relatedPlanId: entry.relatedPlanId || null,
      reviewFrom: entry.reviewFrom || daysAgo(13),
      reviewTo: entry.reviewTo || entry.occurredOn || localToday(),
    })
    setSourceInfo(entry.sources?.length ? `${entry.sources.length} gespeicherte Quellen` : '')
    setFormOpen(true)
    setError('')
  }

  const loadReviewSources = async () => {
    if (!isIsoDate(form.reviewFrom) || !isIsoDate(form.reviewTo)) {
      setError('Bitte zuerst einen gültigen Review-Zeitraum wählen.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const data = await getClientReviewSources(clientUid, { from: form.reviewFrom, to: form.reviewTo })
      const draft = buildReviewDraft({
        from: form.reviewFrom,
        to: form.reviewTo,
        sessions: data.sessions,
        journalItems: data.journalItems,
        entries,
      })
      if (!form.body.trim() || window.confirm('Vorhandenen Text durch die neue Quellenzusammenstellung ersetzen?')) {
        setForm((current) => ({
          ...current,
          body: draft.body,
          sources: draft.sources,
          title: current.title || `Review ${form.reviewFrom} bis ${form.reviewTo}`,
        }))
      }
      setSourceInfo(
        `${data.sessions.length} Sessions · ${data.journalItems.length} Journal-/Habit-Einträge · ${draft.sources.length} Quellen verknüpft`,
      )
    } catch (err) {
      setSourceInfo('')
      setError(`Quellen konnten nicht vollständig geladen werden: ${errorText(err)}`)
    } finally {
      setBusy(false)
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (editingEntry) await updateCoachingTimelineEntry(clientUid, editingEntry, form)
      else await createCoachingTimelineEntry(clientUid, form)
      await load()
      setFormOpen(false)
      setEditingEntry(null)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const removeEntry = async (entry) => {
    if (!window.confirm('Diesen Eintrag wirklich löschen?')) return
    setBusy(true)
    setError('')
    try {
      await deleteCoachingTimelineEntry(clientUid, entry.id)
      await load()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const approveReview = async (entry) => {
    setBusy(true)
    setError('')
    try {
      await approveCoachingTimelineReview(clientUid, entry)
      await load()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-fit-ink">Verlauf und Beobachtungen</h4>
          <p className="text-xs text-fit-dim">
            Qualitative Einträge und Reviews — ergänzend zu den Trainingsdaten oben.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="vos-btn text-xs" onClick={() => openNew('note')}>
            Eintrag hinzufügen
          </button>
          <button type="button" className="vos-btn text-xs" onClick={() => openNew('review')}>
            Review erstellen
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-fit-line p-3 text-xs text-fit-accent">
          {error}
        </p>
      )}
      {journalError && <p className="text-xs text-fit-accent">{journalError}</p>}
      {loading && <p className="text-xs text-fit-dim">Verlauf wird geladen …</p>}

      <div className="grid gap-2 md:grid-cols-3">
        <label className="text-xs text-fit-dim">
          Eintragsart
          <select
            className="mt-1 w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
          >
            <option value="all">Alle</option>
            <option value="fitness">Training / Journal</option>
            {TIMELINE_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {KIND_LABELS[kind]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-fit-dim">
          Von
          <input
            type="date"
            className="mt-1 w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
            value={fromFilter}
            onChange={(e) => setFromFilter(e.target.value)}
          />
        </label>
        <label className="text-xs text-fit-dim">
          Bis
          <input
            type="date"
            className="mt-1 w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
            value={toFilter}
            onChange={(e) => setToFilter(e.target.value)}
          />
        </label>
      </div>

      {formOpen && (
        <form onSubmit={submit} className="space-y-3 rounded-xl border border-fit-line p-3">
          <h5 className="text-sm font-semibold text-fit-ink">
            {editingEntry ? 'Eintrag bearbeiten' : 'Neuer Eintrag'}
          </h5>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-xs text-fit-dim">
              Art
              <select
                className="mt-1 w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
                value={form.kind}
                disabled={Boolean(editingEntry)}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
              >
                {TIMELINE_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {KIND_LABELS[kind]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-fit-dim">
              Datum
              <input
                type="date"
                required
                className="mt-1 w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
                value={form.occurredOn}
                onChange={(e) => setForm({ ...form, occurredOn: e.target.value })}
              />
            </label>
          </div>

          {form.kind === 'review' ? (
            <div className="space-y-2 rounded-lg border border-fit-line p-3">
              <div className="grid gap-3 md:grid-cols-2">
                <label className="text-xs text-fit-dim">
                  Zeitraum von
                  <input
                    type="date"
                    required
                    className="mt-1 w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
                    value={form.reviewFrom}
                    onChange={(e) => setForm({ ...form, reviewFrom: e.target.value })}
                  />
                </label>
                <label className="text-xs text-fit-dim">
                  Zeitraum bis
                  <input
                    type="date"
                    required
                    className="mt-1 w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
                    value={form.reviewTo}
                    onChange={(e) => setForm({ ...form, reviewTo: e.target.value })}
                  />
                </label>
              </div>
              <button type="button" className="vos-btn text-xs" disabled={busy} onClick={loadReviewSources}>
                Quellen laden
              </button>
              {sourceInfo && <p className="text-xs text-fit-dim">{sourceInfo}</p>}
            </div>
          ) : null}

          <label className="block text-xs text-fit-dim">
            Titel {form.kind === 'review' ? '' : '(optional)'}
            <input
              className="mt-1 w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
              maxLength={200}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>

          {form.kind === 'self_assessment' && (
            <div className="grid gap-2 md:grid-cols-4">
              <RatingSelect label="Energie" value={form.energy} onChange={(v) => setForm({ ...form, energy: v })} />
              <RatingSelect label="Schlaf" value={form.sleep} onChange={(v) => setForm({ ...form, sleep: v })} />
              <RatingSelect label="Belastung" value={form.strain} onChange={(v) => setForm({ ...form, strain: v })} />
              <RatingSelect
                label="Körperkontakt"
                value={form.bodyContact}
                onChange={(v) => setForm({ ...form, bodyContact: v })}
              />
            </div>
          )}

          <label className="block text-xs text-fit-dim">
            Text
            <textarea
              required
              rows={form.kind === 'review' ? 12 : 5}
              className="mt-1 w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
            />
          </label>

          <div className="flex flex-wrap gap-2">
            <button type="submit" className="vos-btn text-xs" disabled={busy}>
              {form.kind === 'review' ? 'Als Entwurf speichern' : 'Speichern'}
            </button>
            <button type="button" className="vos-btn text-xs" disabled={busy} onClick={() => setFormOpen(false)}>
              Schließen (Text bleibt erhalten)
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2">
        {visibleItems.length ? (
          visibleItems.map((item) => {
            const assessment = item.kind === 'self_assessment' ? formatAssessment(item) : ''
            return (
              <article key={item.key} className="rounded-xl border border-fit-line p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-fit-ink">{item.occurredOn}</span>
                    <span className="text-fit-dim">{KIND_LABELS[item.kind] || item.kind}</span>
                    <span className="text-fit-dim">{item.origin === 'fitness' ? 'Quelle: Fitness' : 'Coach'}</span>
                    {item.kind === 'review' && (
                      <span className="text-fit-accent">{item.status === 'approved' ? 'Freigegeben' : 'Entwurf'}</span>
                    )}
                  </div>
                </div>
                {item.title && <h6 className="text-sm font-semibold text-fit-ink">{item.title}</h6>}
                {assessment && <p className="text-xs text-fit-dim">{assessment}</p>}
                {item.body && <p className="whitespace-pre-wrap text-xs text-fit-dim">{item.body}</p>}
                {item.sources?.length > 0 && (
                  <p className="text-xs text-fit-dim">{item.sources.length} Quellen verknüpft</p>
                )}
                {item.origin === 'coaching' && (
                  <div className="flex flex-wrap gap-2">
                    {item.kind === 'review' && item.status === 'draft' && (
                      <button
                        type="button"
                        className="vos-btn text-xs"
                        disabled={busy}
                        onClick={() => approveReview(item)}
                      >
                        Freigeben
                      </button>
                    )}
                    <button type="button" className="vos-btn text-xs" disabled={busy} onClick={() => openEdit(item)}>
                      Bearbeiten
                    </button>
                    <button type="button" className="vos-btn text-xs" disabled={busy} onClick={() => removeEntry(item)}>
                      Löschen
                    </button>
                  </div>
                )}
              </article>
            )
          })
        ) : (
          <p className="text-xs text-fit-dim">Keine Einträge für diesen Filter.</p>
        )}
      </div>
    </section>
  )
}
