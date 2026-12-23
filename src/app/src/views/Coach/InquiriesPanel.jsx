import { useEffect, useState } from 'react'
import { Mailbox, Trash2, CheckCircle2 } from 'lucide-react'
import { subscribeInquiries, markInquiryHandled, deleteInquiry } from '@db'

// „Anfragen" — externe Klientenanfragen (Website-Kontaktformular → Firestore
// `inquiries`). Die Übungs-Inbox liegt jetzt im Katalog-Tab.
export default function InquiriesPanel({ onCount }) {
  const [inquiries, setInquiries] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)

  useEffect(() => {
    const unsub = subscribeInquiries(
      (list) => {
        setInquiries(list)
        setLoading(false)
      },
      (err) => {
        setError(err?.message || 'Anfragen konnten nicht geladen werden')
        setLoading(false)
      },
    )
    return () => unsub?.()
  }, [])

  useEffect(() => {
    onCount?.(inquiries.filter((i) => i.status === 'new').length)
  }, [inquiries, onCount])

  async function handle(id) {
    setBusy(id)
    try {
      await markInquiryHandled(id)
    } finally {
      setBusy(null)
    }
  }

  async function remove(id) {
    setBusy(id)
    try {
      await deleteInquiry(id)
    } finally {
      setBusy(null)
    }
  }

  if (loading)
    return (
      <div className="flex items-center justify-center py-20">
        <div className="spinner" />
      </div>
    )

  return (
    <div className="space-y-3">
      {error && (
        <p role="status" className="text-sm text-fit-dim">
          {error}
        </p>
      )}
      {inquiries.length === 0 && !error && (
        <div className="card flex flex-col items-center justify-center py-16 text-center">
          <Mailbox size={40} className="mb-3 text-fit-green" />
          <h3 className="text-base font-semibold text-fit-ink">Keine neuen Anfragen</h3>
          <p className="mt-1 text-xs text-fit-dim">
            Klientenanfragen (Website-Formular, Terminbuchung) erscheinen hier
          </p>
        </div>
      )}
      {inquiries.map((inq) => (
        <div key={inq.id} className="card p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-fit-ink">
                {inq.name || 'Unbekannt'}
                {inq.status === 'new' && (
                  <span className="ml-2 rounded-full bg-fit-accent/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-fit-accent">
                    neu
                  </span>
                )}
              </p>
              <p className="mt-0.5 text-xs text-fit-dim">
                {[inq.email, inq.phone].filter(Boolean).join(' · ') || '—'}
                {' · '}
                {inq.source}
                {inq.createdAt ? ` · ${new Date(inq.createdAt).toLocaleString('de-AT')}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              {inq.status !== 'handled' && (
                <button
                  type="button"
                  className="vos-btn vos-btn-sm"
                  disabled={busy === inq.id}
                  onClick={() => handle(inq.id)}
                  title="Erledigt markieren"
                >
                  <CheckCircle2 size={14} />
                </button>
              )}
              <button
                type="button"
                className="vos-btn vos-btn-sm"
                disabled={busy === inq.id}
                onClick={() => remove(inq.id)}
                title="Löschen"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
          {inq.slotStart && (
            <p className="mt-2 text-xs font-semibold text-fit-accent">
              Wunschtermin: {new Date(inq.slotStart).toLocaleString('de-AT')}
            </p>
          )}
          {inq.message && <p className="mt-2 whitespace-pre-wrap text-sm text-fit-ink/90">{inq.message}</p>}
        </div>
      ))}
    </div>
  )
}
