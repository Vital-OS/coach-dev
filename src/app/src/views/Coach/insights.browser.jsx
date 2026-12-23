import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import ExerciseInsightModal from '../../components/ExerciseInsightModal.jsx'
import AuthGateModal from '../../components/AuthGateModal.jsx'
import AssignPlan from './AssignPlan.jsx'
import ClientsPanel from './ClientsPanel.jsx'
import ClientInsights from './ClientInsights.jsx'
import ClientWorkoutsFeed from './ClientWorkoutsFeed.jsx'
import ClientHabitCycle from './ClientHabitCycle.jsx'
import { useCoachUnreadCounts } from './useCoachUnreadCounts.js'
import { fixtureState } from './insights.browser-db.js'
import '../../styles.css'

function UnreadAuthFixture() {
  const [actor, setActor] = useState(null)
  fixtureState.denyUid = true
  const unread = useCoachUnreadCounts(actor)
  return (
    <div>
      <p>Ungelesen: {unread.total}</p>
      <button onClick={() => setActor('authorized-coach')}>Coach freigeben</button>
      <button onClick={() => setActor(null)}>Abmelden</button>
    </div>
  )
}
function InspectorFixture() {
  const [exercise, setExercise] = useState(null)
  window.selectInspectorExercise = setExercise
  window.inspectorExercise = exercise
  return <ExerciseInsightModal exercise={exercise} onExerciseChange={setExercise} onClose={() => setExercise(null)} />
}
function LoginFixture() {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [registering, setRegistering] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Login öffnen</button>
      <AuthGateModal
        open={open}
        onClose={() => setOpen(false)}
        productName="VitalOS Coach"
        requiredAccess
        authEmail={email}
        setAuthEmail={setEmail}
        authPassword={password}
        setAuthPassword={setPassword}
        authRegistering={registering}
        setAuthRegistering={setRegistering}
        onSubmit={(event) => event.preventDefault()}
        onGoogleSignIn={() => {}}
      />
    </>
  )
}
if (new URLSearchParams(window.location.search).has('slowProfiles')) fixtureState.profilesDeferred = true
if (new URLSearchParams(window.location.search).has('feedFailure')) fixtureState.feedFail = true
if (new URLSearchParams(window.location.search).has('clients')) fixtureState.profilesFail = true
function Fixture() {
  const [uid, setUid] = useState('Klient A')
  window.insightsFixture = fixtureState
  return (
    <main className="mx-auto max-w-3xl p-3">
      <button type="button" className="min-h-11" onClick={() => setUid('Klient B')}>
        Klient B wählen
      </button>
      <h1>{uid}</h1>
      {new URLSearchParams(window.location.search).has('rotation') ? (
        <AssignPlan clientUid={uid} clientName={uid} />
      ) : new URLSearchParams(window.location.search).has('clients') ? (
        <ClientsPanel />
      ) : new URLSearchParams(window.location.search).has('inspector') ? (
        <InspectorFixture />
      ) : new URLSearchParams(window.location.search).has('login') ? (
        <LoginFixture />
      ) : new URLSearchParams(window.location.search).has('auth') ? (
        <UnreadAuthFixture />
      ) : new URLSearchParams(window.location.search).has('feed') ? (
        <ClientWorkoutsFeed />
      ) : new URLSearchParams(window.location.search).has('habits') ? (
        <ClientHabitCycle key={uid} clientUid={uid} />
      ) : (
        <ClientInsights key={uid} clientUid={uid} />
      )}
    </main>
  )
}
createRoot(document.getElementById('root')).render(<Fixture />)
