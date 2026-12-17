import { useEffect } from 'react'
import { CheckCircle2, Inbox } from 'lucide-react'
import { useInbox } from '../Inbox/useInbox'
import InboxCard from '../Inbox/InboxCard'
import CatalogBrowser from './CatalogBrowser'
import ClientsPanel from './ClientsPanel'
import InquiriesPanel from './InquiriesPanel.jsx'
import ProgramLibrary from './ProgramLibrary.jsx'
import TractionPanel from './TractionPanel.jsx'
import DashboardPanel from './DashboardPanel.jsx'
import CoachPushSettings from './CoachPushSettings.jsx'

// Inhalt der Coach-Konsole. Navigation (Sidebar/Tab-Bar) und Titel liegen in
// der Shell (src/shell/CoachShell.jsx); `sub` kommt aus der Hash-Route.
// #/inquiries = externe Klientenanfragen; die Übungs-Inbox liegt im Katalog-Tab.
export default function Coach({ sub = 'dashboard', onInspectExercise, onInboxCount, unread, user = null }) {
  const { exercises, mergeCandidates, loading, actioning, toast, approve, remove, reenrich } = useInbox({
    global: true,
  })

  if (loading && sub === 'catalog')
    return (
      <div className="flex items-center justify-center py-20">
        <div className="spinner" />
      </div>
    )

  return (
    <div className="space-y-4 p-4 md:p-6">
      {unread.error && (
        <p role="status" className="text-sm text-fit-dim">
          Ungelesen-Status ist derzeit nicht verfügbar.
        </p>
      )}
      {sub === 'dashboard' && <DashboardPanel unread={unread} />}
      {sub === 'inquiries' && <InquiriesPanel onCount={onInboxCount} />}
      {sub === 'library' && <ProgramLibrary />}
      {sub === 'catalog' && (
        <>
          <CatalogBrowser onInspectExercise={onInspectExercise} />
          <div className="mt-6 border-t border-fit-line pt-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-fit-ink">
              <Inbox size={16} /> Übungs-Inbox
            </h3>
            {exercises.length === 0 ? (
              <div className="card flex flex-col items-center justify-center py-10 text-center">
                <CheckCircle2 size={32} className="mb-2 text-fit-green" />
                <p className="text-xs text-fit-dim">Alles freigegeben — keine offenen Übungsanfragen</p>
              </div>
            ) : (
              <div className="vos-card-grid">
                {exercises.map((ex) => (
                  <InboxCard
                    key={ex.file_id}
                    ex={ex}
                    actioning={actioning}
                    onApprove={approve}
                    onDelete={remove}
                    onReenrich={reenrich}
                    onInspect={onInspectExercise}
                    mergeCandidate={
                      mergeCandidates[ex.exercises?.[0]?.exercise_id || ex.enriched?.exercise_id || ex.exercise_id]
                    }
                    showUserId
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}
      {sub === 'clients' && <ClientsPanel unreadCounts={unread.byClient} />}
      {sub === 'traction' && <TractionPanel />}
      {sub === 'push' && <CoachPushSettings user={user} />}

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
