import { useEffect, useState } from 'react'
import { Compass } from 'lucide-react'
import { getClientFuelFrame } from '@db'
import { FRAME_FIELDS, buildTimeline, formatDate, hasAnswers, pickAnswers, toMillis } from './clientFuelFrame.js'

const NOTICE = {
  unavailable: 'Der Fuel Frame liegt in der Cloud und ist im lokalen Build nicht lesbar.',
  denied: 'Kein Lesezugriff auf den Fuel Frame dieses Klienten (Firestore-Rules).',
  error: 'Der Fuel Frame konnte nicht geladen werden.',
}

function Answers({ answers }) {
  const a = pickAnswers(answers)
  return (
    <dl className="space-y-3">
      {FRAME_FIELDS.map(({ key, label }) => (
        <div key={key}>
          <dt className="text-[11px] uppercase tracking-wide" style={{ color: 'var(--dim)' }}>
            {label}
          </dt>
          <dd className="text-sm text-fit-ink whitespace-pre-wrap">{a[key] || '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

// Fuel Frame — schreibgeschützte Sicht auf die Ernährungs-Reflexion des
// Klienten (5 feste Fragen). Der Klient schreibt in der Fuel-App; der Coach
// sieht den aktuellen Entwurf und den Verlauf festgehaltener Stände.
export default function ClientFuelFrame({ clientUid }) {
  const [state, setState] = useState({ loading: true, access: 'ok', draft: null, snapshots: [] })
  const [openId, setOpenId] = useState(null)

  useEffect(() => {
    let alive = true
    getClientFuelFrame(clientUid).then((res) => {
      if (alive) setState({ loading: false, ...res })
    })
    return () => {
      alive = false
    }
  }, [clientUid])

  if (state.loading) {
    return (
      <div className="card py-6 text-center text-xs" style={{ color: 'var(--dim)' }}>
        Lade Fuel Frame…
      </div>
    )
  }
  if (state.access !== 'ok') {
    return (
      <div className="card py-6 text-center text-xs" style={{ color: 'var(--dim)' }}>
        {NOTICE[state.access] || NOTICE.error}
      </div>
    )
  }

  const timeline = buildTimeline(state.snapshots)
  const draftMs = toMillis(state.draft?.updated_at)
  const hasDraft = hasAnswers(state.draft)

  if (!hasDraft && timeline.length === 0) {
    return (
      <div className="card py-6 text-center text-xs" style={{ color: 'var(--dim)' }}>
        Der Klient hat seinen Fuel Frame noch nicht ausgefüllt.
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="card p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 shrink-0 rounded-xl flex items-center justify-center bg-fit-accent/15 text-fit-accent">
            <Compass size={16} />
          </div>
          <div>
            <div className="text-sm font-semibold text-fit-ink">Aktueller Stand</div>
            <p className="text-xs" style={{ color: 'var(--dim)', opacity: 0.6 }}>
              {draftMs ? `Zuletzt bearbeitet am ${formatDate(draftMs)}` : 'Entwurf des Klienten'}
              {timeline[0] ? ` · zuletzt festgehalten am ${formatDate(timeline[0].ms)}` : ' · noch nicht festgehalten'}
            </p>
          </div>
        </div>
        {hasDraft ? (
          <Answers answers={state.draft} />
        ) : (
          <p className="text-xs" style={{ color: 'var(--dim)' }}>
            Kein laufender Entwurf.
          </p>
        )}
      </div>

      {timeline.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-fit-ink">Verlauf ({timeline.length})</div>
          {timeline.map((entry) => {
            const open = openId === entry.id
            return (
              <div key={entry.id} className="card p-4">
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between text-left text-sm text-fit-ink"
                  onClick={() => setOpenId(open ? null : entry.id)}
                >
                  <span>{formatDate(entry.ms)}</span>
                  <span className="text-xs" style={{ color: 'var(--dim)' }}>
                    {entry.changed == null
                      ? 'erster Stand'
                      : `${entry.changed.length} von ${FRAME_FIELDS.length} Antworten geändert`}
                  </span>
                </button>
                {open && (
                  <div className="mt-3">
                    <Answers answers={entry.answers} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
