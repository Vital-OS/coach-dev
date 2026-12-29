import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  cancelTodayAgendaItem,
  completeTodayAgendaItem,
  createTodayAgendaItem,
  listTodayAgendaItems,
  updateTodayAgendaItem,
} from '@db'
import { buildTodayView, targetHref, todayLocalISO } from './todayModel.js'

const EMPTY_FORM = { kind: 'task', title: '', clientUid: '', dueDate: '', dueTime: '', focus: '' }

function errorMessage(error) {
  return error?.message || String(error || 'Unbekannter Fehler')
}

function AgendaCard({ item, onEdit, onDone, onCancel, busy }) {
  const href = targetHref(item.target)
  const isManual = item.origin === 'manual'
  return (
    <div className="card p-3 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-fit-ink">{item.title}</p>
          <p className="text-xs text-fit-dim">
            {item.dueLabel}
            {item.dueTime ? ` · ${item.dueTime}` : ''}
            {item.clientName ? ` · ${item.clientName}` : ''}
          </p>
        </div>
        <span className="text-xs text-fit-dim">
          {item.origin === 'inquiry' ? 'Anfrage' : item.kind === 'session' ? 'Termin' : 'Aufgabe'}
        </span>
      </div>
      {item.focus && <p className="text-xs text-fit-dim">{item.focus}</p>}
      <div className="flex flex-wrap gap-2">
        {href && (
          <a href={href} className="vos-btn text-xs">
            {item.origin === 'inquiry'
              ? 'Anfrage öffnen'
              : item.kind === 'session'
                ? 'Dokumentation öffnen'
                : 'Klient öffnen'}
          </a>
        )}
        {isManual && item.status === 'open' && (
          <button type="button" className="vos-btn text-xs" disabled={busy} onClick={() => onDone(item)}>
            Erledigt
          </button>
        )}
        {isManual && item.status === 'open' && (
          <button type="button" className="vos-btn text-xs" disabled={busy} onClick={() => onCancel(item)}>
            Absagen
          </button>
        )}
        {isManual && (
          <button type="button" className="vos-btn text-xs" disabled={busy} onClick={() => onEdit(item)}>
            Bearbeiten
          </button>
        )}
      </div>
    </div>
  )
}

export default function TodayPanel({ inquiries = [], profilesByUid = {} }) {
  const today = todayLocalISO()
  const [manualItems, setManualItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [busy, setBusy] = useState(false)

  const loadItems = useCallback(async () => {
    const items = await listTodayAgendaItems()
    setManualItems(items)
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    listTodayAgendaItems()
      .then((items) => {
        if (active) {
          setManualItems(items)
          setError('')
        }
      })
      .catch((err) => {
        if (active) setError(`Agenda konnte nicht geladen werden: ${errorMessage(err)}`)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const view = useMemo(
    () => buildTodayView({ manualItems, inquiries, today, profilesByUid }),
    [manualItems, inquiries, today, profilesByUid],
  )

  const clientOptions = useMemo(
    () =>
      Object.entries(profilesByUid)
        .map(([uid, profile]) => ({ uid, name: profile?.displayName || profile?.email || uid }))
        .sort((a, b) => a.name.localeCompare(b.name, 'de')),
    [profilesByUid],
  )

  const openForm = (kind, item = null) => {
    setEditingId(item?.id || null)
    setForm(
      item
        ? {
            kind: item.kind,
            title: item.title,
            clientUid: item.clientUid || '',
            dueDate: item.dueDate || today,
            dueTime: item.dueTime || '',
            focus: item.focus || '',
          }
        : { ...EMPTY_FORM, kind, dueDate: today },
    )
    setFormOpen(true)
    setError('')
  }

  const submitForm = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (editingId) await updateTodayAgendaItem(editingId, form)
      else await createTodayAgendaItem(form)
      await loadItems()
      setFormOpen(false)
      setEditingId(null)
      setForm(EMPTY_FORM)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const changeStatus = async (item, action) => {
    setBusy(true)
    setError('')
    try {
      if (action === 'done') await completeTodayAgendaItem(item.id)
      else await cancelTodayAgendaItem(item.id)
      await loadItems()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const cardProps = {
    busy,
    onDone: (item) => changeStatus(item, 'done'),
    onCancel: (item) => changeStatus(item, 'cancelled'),
    onEdit: (item) => openForm(item.kind, item),
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-fit-ink">Heute · Arbeitsweg</h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="vos-btn text-xs" onClick={() => openForm('session')}>
            Termin
          </button>
          <button type="button" className="vos-btn text-xs" onClick={() => openForm('task')}>
            Follow-up
          </button>
          <a href="#/inquiries" className="vos-btn text-xs">
            Anfragen öffnen
          </a>
        </div>
      </div>

      {error && (
        <p role="alert" className="card p-3 text-xs text-fit-accent">
          {error}
        </p>
      )}
      {loading && <p className="text-xs text-fit-dim">Agenda wird geladen …</p>}

      {formOpen && (
        <form onSubmit={submitForm} className="card space-y-3 p-4">
          <h4 className="text-sm font-semibold text-fit-ink">
            {editingId ? 'Eintrag bearbeiten' : form.kind === 'session' ? 'Termin anlegen' : 'Follow-up anlegen'}
          </h4>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1 text-xs text-fit-dim">
              Art
              <select
                className="w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
              >
                <option value="task">Follow-up</option>
                <option value="session">Termin / Session</option>
              </select>
            </label>
            <label className="space-y-1 text-xs text-fit-dim">
              Klient (optional)
              <select
                className="w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
                value={form.clientUid}
                onChange={(e) => setForm({ ...form, clientUid: e.target.value })}
              >
                <option value="">Ohne Klientenbezug</option>
                {clientOptions.map((option) => (
                  <option key={option.uid} value={option.uid}>
                    {option.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block space-y-1 text-xs text-fit-dim">
            Titel
            <input
              required
              maxLength={200}
              className="w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1 text-xs text-fit-dim">
              Datum
              <input
                required
                type="date"
                className="w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              />
            </label>
            <label className="space-y-1 text-xs text-fit-dim">
              Uhrzeit (optional)
              <input
                type="time"
                className="w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
                value={form.dueTime}
                onChange={(e) => setForm({ ...form, dueTime: e.target.value })}
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs text-fit-dim">
            Fokus
            <textarea
              rows={2}
              maxLength={500}
              className="w-full rounded-lg bg-fit-bg p-2 text-fit-ink"
              value={form.focus}
              onChange={(e) => setForm({ ...form, focus: e.target.value })}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="vos-btn text-xs" disabled={busy}>
              {editingId ? 'Änderungen speichern' : 'Speichern'}
            </button>
            <button type="button" className="vos-btn text-xs" disabled={busy} onClick={() => setFormOpen(false)}>
              Abbrechen
            </button>
          </div>
        </form>
      )}

      <section className="space-y-2">
        <h4 className="text-xs font-semibold text-fit-dim">Als Nächstes ({view.nextActions.length})</h4>
        {view.nextActions.length ? (
          <div className="grid gap-2 md:grid-cols-3">
            {view.nextActions.map((item) => (
              <AgendaCard key={`next-${item.key}`} item={item} {...cardProps} />
            ))}
          </div>
        ) : (
          <p className="card p-3 text-xs text-fit-dim">Keine offenen Folgeschritte für heute erkannt.</p>
        )}
      </section>

      <section className="space-y-2">
        <h4 className="text-xs font-semibold text-fit-dim">Heutige Sessions ({view.sessions.length})</h4>
        {view.sessions.length ? (
          <div className="grid gap-2 md:grid-cols-2">
            {view.sessions.map((item) => (
              <AgendaCard key={item.key} item={item} {...cardProps} />
            ))}
          </div>
        ) : (
          <p className="card p-3 text-xs text-fit-dim">Für heute sind keine manuellen Termine eingetragen.</p>
        )}
      </section>

      <section className="space-y-2">
        <h4 className="text-xs font-semibold text-fit-dim">Offene Follow-ups ({view.followups.length})</h4>
        {view.followups.length ? (
          <div className="grid gap-2 md:grid-cols-2">
            {view.followups.map((item) => (
              <AgendaCard key={item.key} item={item} {...cardProps} />
            ))}
          </div>
        ) : (
          <p className="card p-3 text-xs text-fit-dim">Keine offenen Follow-ups oder unerledigten Anfragen.</p>
        )}
      </section>
    </div>
  )
}
