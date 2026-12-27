import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  FolderOpen,
  Plus,
  RefreshCw,
  Send,
  Users,
} from 'lucide-react'
import PlanDocument from '@plan/views/Plan/PlanDocument.jsx'
import PlanEditor from '@plan/views/Plan/PlanEditor.jsx'
import { filterCatalog, mergeCatalog } from '@plan/views/Plan/lib/catalog.js'
import { planReleaseIssues } from '@plan/views/Plan/lib/planReadiness.js'
import { importClientForge } from '@plan/views/Plan/lib/legacyPlan.js'

const base = new URL('../api/', window.location.href)
const path = (suffix) => new URL(suffix, base).href
const catalog = mergeCatalog([])
const searchCatalog = async (q) => ({ results: filterCatalog(catalog, { q }).slice(0, 80) })
const entry = new URLSearchParams(window.location.search)
const embedded = entry.get('embed') === '1'
const input = 'min-h-[48px] w-full rounded-xl border border-fit-line bg-fit-bg p-3 text-base'
const button = 'min-h-[44px] rounded-xl border border-fit-line px-4 py-2 text-sm font-semibold disabled:opacity-40'
async function api(suffix, method = 'GET', body) {
  const url = new URL(path(suffix))
  if (method === 'GET') url.searchParams.set('_read', crypto.randomUUID())
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!(response.headers.get('content-type') || '').toLowerCase().includes('application/json')) {
    const error = new Error(`Coach-API lieferte statt JSON eine HTML- oder Textantwort (HTTP ${response.status}).`)
    error.status = response.status
    error.code = 'non_json_api_response'
    throw error
  }
  const value = await response.json()
  if (!response.ok) {
    const error = new Error(value.detail || `Anfrage fehlgeschlagen (${response.status})`)
    error.status = response.status
    throw error
  }
  return value
}
const fmt = (date) => (date ? new Date(date).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' }) : '')
const todayISO = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
const isOverdueWorkoutTask = (task, today) =>
  task.status === 'pending' && Boolean(task.due?.slice(0, 10)) && task.due.slice(0, 10) < today
const routinesForTracking = (plan) =>
  (plan.published?.routines || plan.routines || []).filter((routine) => routine.weekdays?.length)
const trackedRoutinesCount = (planId, plans) =>
  routinesForTracking(plans.find((plan) => plan.id === planId) || {}).length

const CLIENT_APP_URL = 'https://vos-training.web.app'
function shareMessage({ planName, weeks, clientName }) {
  const first = String(clientName || '')
    .trim()
    .split(/\s+/)[0]
  return `${first ? `Hi ${first}, d` : 'D'}ein neuer Trainingsplan „${planName}" (${weeks} Wochen) ist da. Öffne ${CLIENT_APP_URL}, melde dich an und tippe auf „Session": dort startest du direkt dein heutiges Training.`
}
function ClientShareCard({ card, onClose }) {
  const [copied, setCopied] = useState(false)
  const text = shareMessage(card)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
      window.prompt('Nachricht kopieren:', text)
    }
  }
  return (
    <section
      aria-label="Klienten benachrichtigen"
      className="space-y-3 rounded-2xl border border-fit-accent/40 bg-fit-card p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{card.clientName} jetzt Bescheid geben</h3>
          <p className="mt-1 text-xs text-fit-muted">
            Der Plan liegt in der App bereit. Schick {card.clientName} den Weg dorthin.
          </p>
        </div>
        <button className="min-h-[44px] px-2 text-sm text-fit-muted" onClick={onClose}>
          Schließen
        </button>
      </div>
      <p className="whitespace-pre-wrap rounded-xl border border-fit-line bg-fit-bg p-3 text-sm">{text}</p>
      <div className="flex flex-wrap gap-2">
        <button className="min-h-[44px] rounded-xl border border-fit-line px-4 text-sm" onClick={copy}>
          {copied ? 'Kopiert ✓' : 'Nachricht kopieren'}
        </button>
        <a
          className="inline-flex min-h-[44px] items-center rounded-xl bg-fit-accent px-4 text-sm font-semibold text-fit-bg"
          href={`https://wa.me/?text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Per WhatsApp senden
        </a>
        <a
          className="inline-flex min-h-[44px] items-center rounded-xl border border-fit-line px-4 text-sm"
          href={CLIENT_APP_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          App öffnen
        </a>
      </div>
    </section>
  )
}

export default function LocalCoachApp() {
  const [clients, setClients] = useState([])
  const [clientId, setClientId] = useState(() => entry.get('client') || '')
  const [workspaceTab, setWorkspaceTab] = useState('plans')
  const [query, setQuery] = useState('')
  const [overviewSort, setOverviewSort] = useState('attention')
  const [plans, setPlans] = useState([])
  const [modules, setModules] = useState([])
  const [clientSummaries, setClientSummaries] = useState([])
  const [summariesLoading, setSummariesLoading] = useState(false)
  const [tractionOpen, setTractionOpen] = useState(false)
  const [tractionData, setTractionData] = useState(null)
  const [tractionLoading, setTractionLoading] = useState(false)
  const [tractionError, setTractionError] = useState('')
  const [viewing, setViewing] = useState(null)
  const [editing, setEditing] = useState(null)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [shareCard, setShareCard] = useState(null)
  const [history, setHistory] = useState(null)
  const [releasing, setReleasing] = useState(null)
  const [message, setMessage] = useState('')
  const [coachNotes, setCoachNotes] = useState([])
  const [notesLoading, setNotesLoading] = useState(false)
  const [noteDate, setNoteDate] = useState(todayISO)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteDirty, setNoteDirty] = useState(false)
  const [noteEditingDate, setNoteEditingDate] = useState('')
  const [taskwarriorTasks, setTaskwarriorTasks] = useState([])
  const [taskwarriorLoading, setTaskwarriorLoading] = useState(false)
  const [taskwarriorDbStatus, setTaskwarriorDbStatus] = useState('unknown')
  const [taskwarriorPlanId, setTaskwarriorPlanId] = useState('')
  const [taskwarriorReport, setTaskwarriorReport] = useState(null)
  const [workoutHistory, setWorkoutHistory] = useState({ available: null, reason: null, workouts: [] })
  const [workoutHistoryLoading, setWorkoutHistoryLoading] = useState(false)
  const [workoutPulling, setWorkoutPulling] = useState(false)
  const [taskwarriorAutoSyncSetting, setTaskwarriorAutoSyncSetting] = useState({ key: '', enabled: false })
  const [rosterOpen, setRosterOpen] = useState(false)
  const [firebaseUsers, setFirebaseUsers] = useState([])
  const [firebaseUsersLoading, setFirebaseUsersLoading] = useState(false)
  const [firebaseUserSearch, setFirebaseUserSearch] = useState('')
  const [firebaseUserRoles, setFirebaseUserRoles] = useState({})
  const [savingFirebaseUid, setSavingFirebaseUid] = useState('')
  const [openingFeedbackPlanId, setOpeningFeedbackPlanId] = useState('')
  const sequence = useRef(0)
  const summarySequence = useRef(0)
  const notesSequence = useRef(0)
  const taskwarriorSequence = useRef(0)
  const workoutHistorySequence = useRef(0)
  const busyRef = useRef(false)
  const client = clients.find((item) => item.id === clientId)
  const clientPath = `client/${encodeURIComponent(clientId)}`
  const planPath = (id) => `${clientPath}/plans/${encodeURIComponent(id)}`
  const taskwarriorAutoSyncKey =
    clientId && taskwarriorPlanId ? 'coach.taskwarrior.auto.v1:' + clientId + ':' + taskwarriorPlanId : ''
  const trackablePlans = plans.filter((plan) => routinesForTracking(plan).length)

  async function openCloudPlanFeedback(plan) {
    if (!plan.delivery?.remotePlanId || !clientId) return
    setOpeningFeedbackPlanId(plan.id)
    setError('')
    try {
      const { users = [] } = await api('coach/local/users')
      const matches = users.filter((user) => user.clientId === clientId && user.uid && user.coachVisible !== false)
      if (matches.length !== 1)
        throw new Error(
          matches.length
            ? 'Für diesen Workspace gibt es mehrere Firebase-Zuordnungen. Bitte zuerst die Klientenverwaltung bereinigen.'
            : 'Für diesen Workspace ist keine eindeutige Firebase-UID zugeordnet.',
        )
      const url = new URL('./coach.html', window.location.href)
      url.hash = `#/clients/${encodeURIComponent(matches[0].uid)}/trainingplan?plan=${encodeURIComponent(plan.delivery.remotePlanId)}`
      window.location.assign(url.href)
    } catch (err) {
      setError(err.message)
    } finally {
      setOpeningFeedbackPlanId('')
    }
  }

  async function loadTraction() {
    setTractionLoading(true)
    setTractionError('')
    try {
      setTractionData(await api('coach/local/traction?days=7'))
    } catch (err) {
      setTractionError(err.message)
    } finally {
      setTractionLoading(false)
    }
  }

  async function loadClients() {
    setLoading(true)
    setError('')
    try {
      const data = await api('clients')
      const list = [...data.clients].sort((a, b) => a.name.localeCompare(b.name, 'de'))
      setClients(list)
      const request = ++summarySequence.current
      setSummariesLoading(true)
      const summaries = await Promise.all(
        list.map(async (item) => {
          const client = `client/${encodeURIComponent(item.id)}`
          const [plansResult, workoutsResult, taskwarriorResult, feedbackResult] = await Promise.allSettled([
            api(`${client}/plans`),
            api(`${client}/workout/logs?days=28`),
            api(`${client}/taskwarrior`),
            api(`${client}/feedback-summary`),
          ])
          const workouts =
            workoutsResult.status === 'fulfilled' && Array.isArray(workoutsResult.value.workouts)
              ? workoutsResult.value.workouts
              : []
          const lastWorkoutAt =
            workouts
              .map((workout) => workout.finished_at || workout.date || workout.id)
              .filter(Boolean)
              .sort()
              .at(-1) || ''
          const taskwarriorTasks =
            taskwarriorResult.status === 'fulfilled' &&
            taskwarriorResult.value.available !== false &&
            Array.isArray(taskwarriorResult.value.tasks)
              ? taskwarriorResult.value.tasks
              : null
          const planFeedback = feedbackResult.status === 'fulfilled' ? feedbackResult.value : null
          const today = todayISO()
          return {
            id: item.id,
            plansCount: plansResult.status === 'fulfilled' ? plansResult.value.plans.length : null,
            workoutsCount:
              workoutsResult.status === 'fulfilled' && workoutsResult.value.available !== false
                ? workouts.length
                : null,
            lastWorkoutAt,
            taskwarriorAvailable: taskwarriorTasks !== null,
            taskwarriorReason: taskwarriorResult.status === 'fulfilled' ? taskwarriorResult.value.reason || null : null,
            taskwarriorTaskCount: taskwarriorTasks?.length ?? null,
            taskwarriorPendingCount: taskwarriorTasks?.filter((task) => task.status === 'pending').length ?? null,
            taskwarriorCompletedCount: taskwarriorTasks?.filter((task) => task.status === 'completed').length ?? null,
            overdueTaskCount: taskwarriorTasks?.filter((task) => isOverdueWorkoutTask(task, today)).length ?? null,
            feedbackAvailable: planFeedback?.available === true,
            feedbackDeliveredPlanCount: planFeedback?.deliveredPlans ?? null,
            feedbackAwaitingReplyCount: planFeedback?.awaitingReply ?? null,
            feedbackAwaitingReceiptCount: planFeedback?.awaitingReceipt ?? null,
            feedbackTruncated: planFeedback?.truncated === true,
            feedbackReason: planFeedback?.reason || null,
            feedbackErrorCode: feedbackResult.status === 'rejected' ? feedbackResult.reason?.code || '' : '',
          }
        }),
      )
      if (request === summarySequence.current) setClientSummaries(summaries)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
      setSummariesLoading(false)
    }
  }
  async function loadFirebaseUsers() {
    setFirebaseUsersLoading(true)
    setError('')
    try {
      const data = await api('coach/local/users')
      setFirebaseUsers(Array.isArray(data.users) ? data.users : [])
    } catch (err) {
      setError(err.message)
    } finally {
      setFirebaseUsersLoading(false)
    }
  }
  async function updateFirebaseMembership(user) {
    const included = !user.coachVisible
    const role = user.knownClient
      ? user.role === 'contact'
        ? 'friend'
        : 'client'
      : firebaseUserRoles[user.uid] || 'friend'
    if (
      included &&
      !user.knownClient &&
      !confirm(
        `Einen lokalen Workspace für ${user.displayName || user.email || user.uid} als ${role === 'friend' ? 'Freund' : 'Klient'} anlegen? Das verändert nur ~/.local/Klienten; Freund-Workspaces erhalten keinen Praxis-Klientendatensatz. Firebase wird nicht verändert.`,
      )
    )
      return
    setSavingFirebaseUid(user.uid)
    setError('')
    setNotice('')
    try {
      await api(`coach/local/users/${encodeURIComponent(user.uid)}/membership`, 'PATCH', { included, role })
      await Promise.all([loadClients(), loadFirebaseUsers()])
      setNotice(
        included
          ? `${user.displayName || user.uid} ist jetzt in deiner Coach-Liste.`
          : `${user.displayName || user.uid} ist aus der Coach-Liste ausgeblendet. Workspace und Daten bleiben erhalten.`,
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setSavingFirebaseUid('')
    }
  }
  async function saveFirebaseRole(user) {
    const role = firebaseUserRoles[user.uid] || (user.role === 'contact' ? 'friend' : 'client')
    setSavingFirebaseUid(user.uid)
    setError('')
    setNotice('')
    try {
      await api(`coach/local/users/${encodeURIComponent(user.uid)}/membership`, 'PATCH', {
        included: user.coachVisible,
        role,
      })
      await Promise.all([loadClients(), loadFirebaseUsers()])
      setNotice(`${user.displayName || user.uid} ist jetzt als ${role === 'friend' ? 'Freund' : 'Klient'} eingeordnet.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSavingFirebaseUid('')
    }
  }
  useEffect(() => {
    loadClients()
  }, [])
  // Modul-Workouts (6Pack, Skills) für 'Modul anhängen' im Planstudio; fehlt der Endpunkt, bleibt die Liste leer.
  useEffect(() => {
    api('coach/local/modules')
      .then((data) => setModules(data.modules || []))
      .catch(() => setModules([]))
  }, [])
  useEffect(() => {
    const mine = ++sequence.current
    setPlans([])
    setShareCard(null)
    setViewing(null)
    setHistory(null)
    setReleasing(null)
    setCreating(false)
    setError('')
    setNotice('')
    setCoachNotes([])
    setNoteDate(todayISO())
    setNoteDraft('')
    setNoteDirty(false)
    setNoteEditingDate('')
    setTaskwarriorTasks([])
    setTaskwarriorDbStatus('unknown')
    setTaskwarriorPlanId('')
    setTaskwarriorReport(null)
    setWorkoutHistory({ available: null, reason: null, workouts: [] })
    if (!clientId) return
    setLoading(true)
    api(`${clientPath}/plans`)
      .then((data) => {
        if (mine === sequence.current) setPlans(data.plans)
      })
      .catch((err) => {
        if (mine === sequence.current) setError(err.message)
      })
      .finally(() => {
        if (mine === sequence.current) setLoading(false)
      })
  }, [clientId])
  useEffect(() => {
    if (!clientId || workspaceTab !== 'notes') return undefined
    const request = ++notesSequence.current
    setNotesLoading(true)
    api(`${clientPath}/coaching-notes?limit=50`)
      .then((data) => {
        if (request === notesSequence.current) setCoachNotes(Array.isArray(data.notes) ? data.notes : [])
      })
      .catch((err) => {
        if (request === notesSequence.current) setError(err.message)
      })
      .finally(() => {
        if (request === notesSequence.current) setNotesLoading(false)
      })
    return () => {
      notesSequence.current += 1
    }
  }, [clientId, workspaceTab])
  useEffect(() => {
    if (!clientId || workspaceTab !== 'taskwarrior') return undefined
    const request = ++taskwarriorSequence.current
    setTaskwarriorLoading(true)
    api(`${clientPath}/taskwarrior`)
      .then((data) => {
        if (request === taskwarriorSequence.current) {
          setTaskwarriorTasks(Array.isArray(data.tasks) ? data.tasks : [])
          setTaskwarriorDbStatus(data.available === false ? 'not-configured' : 'available')
        }
      })
      .catch((err) => {
        if (request === taskwarriorSequence.current) {
          setTaskwarriorDbStatus('unreadable')
          setError(err.message)
        }
      })
      .finally(() => {
        if (request === taskwarriorSequence.current) setTaskwarriorLoading(false)
      })
    return () => {
      taskwarriorSequence.current += 1
    }
  }, [clientId, workspaceTab])
  useEffect(() => {
    if (!clientId || workspaceTab !== 'history') return undefined
    const request = ++workoutHistorySequence.current
    setWorkoutHistoryLoading(true)
    api(`${clientPath}/workout/logs?days=90`)
      .then((data) => {
        if (request === workoutHistorySequence.current) {
          setWorkoutHistory({
            available: data.available !== false,
            reason: data.reason || null,
            workouts: Array.isArray(data.workouts) ? data.workouts : [],
          })
        }
      })
      .catch((err) => {
        if (request === workoutHistorySequence.current) setError(err.message)
      })
      .finally(() => {
        if (request === workoutHistorySequence.current) setWorkoutHistoryLoading(false)
      })
    return () => {
      workoutHistorySequence.current += 1
    }
  }, [clientId, workspaceTab])
  useEffect(() => {
    if (!taskwarriorAutoSyncKey) {
      setTaskwarriorAutoSyncSetting({ key: '', enabled: false })
      return
    }
    let active = true
    setTaskwarriorAutoSyncSetting({ key: taskwarriorAutoSyncKey, enabled: false, loading: true })
    api(`${clientPath}/taskwarrior/automation`)
      .then((data) => {
        if (active)
          setTaskwarriorAutoSyncSetting({
            key: taskwarriorAutoSyncKey,
            enabled: data.enabledPlanIds?.includes(taskwarriorPlanId) === true,
            loading: false,
          })
      })
      .catch((err) => {
        if (active) {
          setTaskwarriorAutoSyncSetting({ key: taskwarriorAutoSyncKey, enabled: false, loading: false })
          setError(err.message)
        }
      })
    return () => {
      active = false
    }
  }, [taskwarriorAutoSyncKey, clientPath, taskwarriorPlanId])
  useEffect(() => {
    if (
      !clientId ||
      workspaceTab !== 'taskwarrior' ||
      !taskwarriorAutoSyncSetting.enabled ||
      taskwarriorAutoSyncSetting.key !== taskwarriorAutoSyncKey
    )
      return undefined
    let active = true
    const refresh = async () => {
      try {
        const data = await api(`${clientPath}/taskwarrior`)
        if (active) setTaskwarriorTasks(Array.isArray(data.tasks) ? data.tasks : [])
        setTaskwarriorDbStatus(data.available === false ? 'not-configured' : 'available')
      } catch (err) {
        if (active) setError(err.message)
      }
    }
    const timer = window.setInterval(refresh, 60_000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [clientId, clientPath, workspaceTab, taskwarriorAutoSyncSetting, taskwarriorAutoSyncKey])
  async function reload() {
    setPlans((await api(`${clientPath}/plans`)).plans)
  }
  async function act(fn) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await fn()
    } catch (err) {
      setError(err.message)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  async function syncTaskwarriorPlan(plan) {
    await act(async () => {
      const result = await api(`${clientPath}/taskwarrior/sync`, 'POST', { planId: plan.id })
      setTaskwarriorReport({
        ...result.report,
        planId: plan.id,
        workoutSourceAvailable: result.workoutSourceAvailable,
        workoutSourceUpdatedAt: result.workoutSourceUpdatedAt,
        deliveredCurrent: result.deliveredCurrent,
        matchedWorkouts: result.matchedWorkouts,
      })
      const data = await api(`${clientPath}/taskwarrior`)
      setTaskwarriorTasks(Array.isArray(data.tasks) ? data.tasks : [])
      setTaskwarriorDbStatus(data.available === false ? 'not-configured' : 'available')
      setNotice(
        `Trainingsvorkommen abgeglichen; ${result.report?.completed || 0} durch Fitness-Logs erledigt markiert.`,
      )
    })
  }
  async function syncTaskwarrior() {
    const plan = trackablePlans.find((item) => item.id === taskwarriorPlanId)
    if (!plan) throw new Error('Wähle einen lokalen Plan mit festgelegten Trainingstagen.')
    const trackedRoutines = routinesForTracking(plan)
    const scheduledCount = trackedRoutines.reduce(
      (total, routine) =>
        total + (routine.weekdays?.length || 0) * (Number(plan.published?.totalWeeks || plan.totalWeeks) || 10),
      0,
    )
    if (
      !confirm(
        `${scheduledCount} Trainingstermine aus „${plan.name}“ mit der lokalen Taskwarrior-Datenbank abgleichen? Bereits in Fitness abgeschlossene Einheiten dieses übergebenen Plans werden dabei automatisch erledigt markiert. Es werden keine Daten an Firebase gesendet.`,
      )
    )
      return
    await syncTaskwarriorPlan(plan)
  }
  async function completeTaskwarriorTask(occurrenceKey) {
    await act(async () => {
      await api(`${clientPath}/taskwarrior/complete`, 'POST', { occurrenceKey })
      const data = await api(`${clientPath}/taskwarrior`)
      setTaskwarriorTasks(Array.isArray(data.tasks) ? data.tasks : [])
      setTaskwarriorDbStatus(data.available === false ? 'not-configured' : 'available')
      setNotice('Workout in der lokalen Taskwarrior-Datenbank abgehakt.')
    })
  }
  async function refreshWorkoutHistory() {
    if (!clientId) return
    setWorkoutPulling(true)
    setError('')
    setNotice('')
    try {
      const pulled = await api(`${clientPath}/workout/pull`, 'POST')
      const data = await api(`${clientPath}/workout/logs?days=90`)
      setWorkoutHistory({
        available: data.available !== false,
        reason: data.reason || null,
        workouts: Array.isArray(data.workouts) ? data.workouts : [],
      })
      const addedTasks = pulled.taskwarrior?.created || 0
      setNotice(
        `${pulled.workoutLogs} Fitness-Logs lokal aktualisiert; ${addedTasks} neue Workout-Tasks im Klienten-Taskwarrior.`,
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setWorkoutPulling(false)
    }
  }
  async function create(body) {
    const plan = await api(`${clientPath}/plans`, 'POST', body)
    setCreating(false)
    setName('')
    setEditing(plan)
    await reload()
  }
  async function release(plan) {
    const fresh = await api(planPath(plan.id))
    if (fresh.updatedAt !== plan.updatedAt) {
      await reload()
      throw new Error('Ein neuerer Planstand wurde geladen. Bitte prüfe ihn und gib die Version erneut frei.')
    }
    const issues = planReleaseIssues(fresh)
    if (issues.length) throw new Error(issues.join(' '))
    try {
      await api(`${planPath(plan.id)}/versions`, 'POST', { expectedUpdatedAt: fresh.updatedAt, message })
    } catch (err) {
      if (err.status === 409) await reload()
      throw err
    }
    setReleasing(null)
    await reload()
    setNotice('Version lokal freigegeben. Du kannst sie jetzt übergeben.')
  }
  function returnToPlans() {
    setEditing(null)
    act(reload)
  }
  function selectClient(id, tab = 'plans') {
    if (noteDirty && !confirm('Die ungespeicherte Betreuungsnotiz verwerfen?')) return false
    setNoteDirty(false)
    setRosterOpen(false)
    setWorkspaceTab(tab)
    setClientId(id)
    return true
  }
  // ── Zurück ───────────────────────────────────────────────────────────────
  // Die Oberfläche hat Ebenen (Klient → Tab → Ansicht/Bearbeiten/Verlauf …), aber bisher keinen Weg
  // zurück: weder Escape noch Alt+← noch Browser-Zurück. closeTopLayer() schließt die oberste Ebene;
  // der Verlauf (pushState je Ebene) hängt Browser-Zurück und die Zurück-Taste der Maus daran.
  function closeTopLayer() {
    if (shareCard) {
      setShareCard(null)
      return true
    }
    if (history) {
      setHistory(null)
      return true
    }
    if (viewing) {
      setViewing(null)
      return true
    }
    if (editing) {
      returnToPlans()
      return true
    }
    if (tractionOpen) {
      setTractionOpen(false)
      return true
    }
    if (rosterOpen) {
      setRosterOpen(false)
      return true
    }
    if (clientId && workspaceTab !== 'plans') {
      selectClient(clientId, 'plans')
      return true
    }
    if (clientId) {
      selectClient('', 'plans')
      return true
    }
    return false
  }
  const layerDepth =
    (shareCard ? 1 : 0) +
    (history ? 1 : 0) +
    (viewing ? 1 : 0) +
    (editing ? 1 : 0) +
    (tractionOpen ? 1 : 0) +
    (rosterOpen ? 1 : 0) +
    (clientId ? 1 : 0) +
    (clientId && workspaceTab !== 'plans' ? 1 : 0)
  const closeRef = useRef(closeTopLayer)
  closeRef.current = closeTopLayer
  const pushedLayers = useRef(0)
  const skipPop = useRef(0)
  function goBack() {
    if (pushedLayers.current > 0) window.history.back()
    else closeRef.current()
  }
  // Verlauf an die Ebenen koppeln: je neue Ebene ein Eintrag; wird per Klick eine Ebene geschlossen,
  // den Eintrag wieder zurücknehmen.
  useEffect(() => {
    const have = pushedLayers.current
    if (layerDepth > have) {
      for (let i = have; i < layerDepth; i += 1) window.history.pushState({ coachLayer: i + 1 }, '')
      pushedLayers.current = layerDepth
    } else if (layerDepth < have) {
      skipPop.current = 1
      pushedLayers.current = layerDepth
      window.history.go(-(have - layerDepth))
    }
  }, [layerDepth])
  useEffect(() => {
    function onPop() {
      if (skipPop.current > 0) {
        skipPop.current = 0
        return
      }
      if (pushedLayers.current <= 0) return
      pushedLayers.current -= 1
      if (!closeRef.current()) pushedLayers.current += 1
    }
    function onKey(e) {
      if (e.defaultPrevented) return
      const t = e.target
      const typing = t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
      if (e.key === 'Escape') {
        if (typing) {
          t.blur?.()
          return
        } // erst das Feld verlassen, dann zurück
        if (layerDepth > 0) {
          e.preventDefault()
          goBack()
        }
      } else if (e.altKey && e.key === 'ArrowLeft' && layerDepth > 0) {
        e.preventDefault() // im Tauri-Fenster gibt es kein Browser-Zurück
        goBack()
      }
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('keydown', onKey)
    }
  }, [layerDepth])
  function editNote(note) {
    if (noteDirty && !confirm('Die ungespeicherte Änderung verwerfen und diese Notiz laden?')) return
    setNoteDate(note.date)
    setNoteDraft(note.note || '')
    setNoteEditingDate(note.date)
    setNoteDirty(false)
  }
  async function saveNote() {
    const existing = coachNotes.find((note) => note.date === noteDate)
    if (
      existing &&
      noteEditingDate !== noteDate &&
      !confirm(
        `Für ${new Date(`${noteDate}T12:00:00`).toLocaleDateString('de-AT')} existiert bereits eine Betreuungsnotiz. Diesen Tageseintrag ersetzen?`,
      )
    )
      return
    await act(async () => {
      await api(`${clientPath}/coaching-note`, 'POST', { date: noteDate, note: noteDraft.trim() })
      const data = await api(`${clientPath}/coaching-notes?limit=50`)
      setCoachNotes(Array.isArray(data.notes) ? data.notes : [])
      setNoteEditingDate(noteDate)
      setNoteDirty(false)
      setNotice('Betreuungsnotiz lokal gesichert.')
    })
  }
  const filtered = clients.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()))
  const filteredFirebaseUsers = firebaseUsers.filter((user) =>
    `${user.displayName} ${user.email} ${user.clientId || ''}`.toLowerCase().includes(firebaseUserSearch.toLowerCase()),
  )
  const overviewClients = [...clients].sort((a, b) => {
    if (overviewSort === 'name') return a.name.localeCompare(b.name, 'de')
    const summaryA = clientSummaries.find((item) => item.id === a.id)
    const summaryB = clientSummaries.find((item) => item.id === b.id)
    const overdueDifference = (summaryB?.overdueTaskCount || 0) - (summaryA?.overdueTaskCount || 0)
    if (overdueDifference) return overdueDifference
    const inactiveDifference = Number(summaryB?.workoutsCount === 0) - Number(summaryA?.workoutsCount === 0)
    if (inactiveDifference) return inactiveDifference
    const lastA = summaryA?.lastWorkoutAt ? Date.parse(summaryA.lastWorkoutAt) : Infinity
    const lastB = summaryB?.lastWorkoutAt ? Date.parse(summaryB.lastWorkoutAt) : Infinity
    return lastA - lastB || a.name.localeCompare(b.name, 'de')
  })

  return (
    <div className="min-h-screen bg-fit-bg text-fit-ink">
      {!embedded && (
        <header className="border-b border-fit-line px-4 py-5 sm:px-8">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
            <div>
              <a href="./" className="text-xs font-semibold uppercase tracking-widest text-fit-accent">
                VitalOS · Coach
              </a>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">Coach-Konsole</h1>
              <p className="mt-2 text-sm text-fit-muted">
                Klienten öffnen, Trainingspläne bearbeiten und freigegebene Versionen übergeben.
              </p>
            </div>
            <span className="flex items-center gap-2 rounded-full border border-fit-line px-3 py-2 text-xs text-fit-muted">
              <CheckCircle2 size={15} className="text-fit-accent" /> Lokale Klientendaten
            </span>
          </div>
        </header>
      )}
      <div
        className={`mx-auto grid max-w-7xl gap-6 p-4 pb-20 sm:p-8 ${embedded ? '' : 'lg:grid-cols-[260px_minmax(0,1fr)]'}`}
      >
        {!embedded && (
          <aside className="min-w-0">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold">
                <Users size={17} /> Klienten
              </h2>
              <button
                disabled={busy || !!editing || loading || summariesLoading}
                aria-label="Klienten aktualisieren"
                onClick={loadClients}
                className="min-h-[44px] p-3"
              >
                <RefreshCw size={16} />
              </button>
            </div>
            <input
              aria-label="Klienten suchen"
              placeholder="Klienten suchen…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={input}
            />
            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto lg:max-h-[65vh]">
              {filtered.map((item) => (
                <button
                  key={item.id}
                  disabled={busy || !!editing}
                  aria-pressed={!rosterOpen && clientId === item.id}
                  onClick={() => selectClient(item.id)}
                  className={`min-h-[64px] w-full rounded-xl border p-3 text-left disabled:opacity-50 ${!rosterOpen && clientId === item.id ? 'border-fit-accent bg-fit-accent/10' : 'border-fit-line bg-fit-card'}`}
                >
                  <span className="block font-semibold">{item.name}</span>
                  <span className="mt-1 block text-xs text-fit-muted">
                    {item.role === 'contact'
                      ? 'Freund / Kontakt'
                      : item.canDeliver
                        ? 'Klient · App zugeordnet'
                        : 'Klient · lokale Betreuung'}
                  </span>
                </button>
              ))}
            </div>
            {!loading && !filtered.length && (
              <p className="mt-4 text-sm text-fit-muted">
                {clients.length ? 'Kein Treffer.' : 'Noch keine Klienten in der bestehenden Klientenverwaltung.'}
              </p>
            )}
            <button
              className={`${button} mt-4 w-full`}
              onClick={() => {
                setRosterOpen(true)
                loadFirebaseUsers()
              }}
            >
              Nutzer für Coach-Liste auswählen
            </button>
          </aside>
        )}
        <main className="min-w-0 space-y-5">
          {error && (
            <div role="alert" className="rounded-xl border border-fit-red/40 bg-fit-card p-4 text-sm text-fit-red">
              {error}
              <button
                className="ml-3 underline"
                disabled={busy || !!editing}
                onClick={() => (clientId ? act(reload) : loadClients())}
              >
                Erneut versuchen
              </button>
            </div>
          )}
          {notice && (
            <p role="status" className="rounded-xl border border-fit-accent/30 bg-fit-accent/10 p-4 text-sm">
              {notice}
            </p>
          )}
          {shareCard && <ClientShareCard card={shareCard} onClose={() => setShareCard(null)} />}
          {rosterOpen && (
            <section className="space-y-5">
              <header className="rounded-2xl border border-fit-line bg-fit-card p-6">
                <p className="text-sm text-fit-muted">Lokale Sichtbarkeit verwalten</p>
                <h2 className="mt-1 text-2xl font-semibold">Nutzer für die Coach-Liste</h2>
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-fit-muted">
                  Firebase-Konten werden nur hier lokal angezeigt. Rolle (Freund oder Klient) und Sichtbarkeit lassen
                  sich unabhängig ändern; die Rolle ist eine Coach-Kategorisierung und kein Zahlungsstatus. Neue
                  Freund-Workspaces bleiben privat ohne Praxis-Klientendatensatz; neue Klienten werden über die
                  vorhandene Klientenverwaltung angelegt. Ausblenden entfernt nichts und löscht keine Daten.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    className={button}
                    onClick={() => {
                      setRosterOpen(false)
                      setClientId('')
                    }}
                  >
                    Zur Coach-Übersicht
                  </button>
                  <button className={button} disabled={firebaseUsersLoading} onClick={loadFirebaseUsers}>
                    <RefreshCw size={15} className="mr-2 inline" /> Aktualisieren
                  </button>
                </div>
              </header>
              <input
                aria-label="Firebase-Nutzer suchen"
                placeholder="Name oder E-Mail suchen…"
                value={firebaseUserSearch}
                onChange={(event) => setFirebaseUserSearch(event.target.value)}
                className={input}
              />
              {firebaseUsersLoading && (
                <p role="status" className="text-sm text-fit-muted">
                  Firebase-Nutzer werden geladen…
                </p>
              )}
              {!firebaseUsersLoading && !firebaseUsers.length && (
                <p className="rounded-xl border border-dashed border-fit-line p-5 text-sm text-fit-muted">
                  Keine Firebase-Nutzer geladen. Prüfe die lokale Firebase-Admin-Konfiguration und lade erneut.
                </p>
              )}
              <div className="space-y-3">
                {filteredFirebaseUsers.map((user) => {
                  const role = firebaseUserRoles[user.uid] || (user.role === 'client' ? 'client' : 'friend')
                  const savedRole = user.role === 'client' ? 'client' : user.role === 'contact' ? 'friend' : null
                  const saving = savingFirebaseUid === user.uid
                  return (
                    <article
                      key={user.uid}
                      className="flex flex-col gap-4 rounded-2xl border border-fit-line bg-fit-card p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <h3 className="font-semibold">
                          {user.displayName || user.email || `Firebase ${user.uid.slice(0, 8)}`}
                        </h3>
                        <p className="mt-1 truncate text-xs text-fit-muted">
                          {user.email || 'Keine E-Mail'}
                          {user.clientId ? ` · ${user.clientId}` : ''}
                        </p>
                        <p className="mt-1 text-xs text-fit-muted">
                          {user.duplicateProfiles
                            ? 'Mehrere lokale Workspaces mit dieser UID — manuelle Klärung nötig.'
                            : user.selectable === false
                              ? `${user.role || 'Admin'}-Konto · bleibt aus der Klientenliste ausgeschlossen`
                              : user.coachVisible
                                ? `In Coach-Liste · ${user.role === 'contact' ? 'Freund / Kontakt' : 'Klient'}`
                                : user.knownClient
                                  ? 'Workspace vorhanden · ausgeblendet'
                                  : 'Noch kein lokaler Klienten-Workspace'}
                        </p>
                      </div>
                      {user.selectable === false || user.duplicateProfiles ? null : (
                        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                          <label className="text-xs text-fit-muted">
                            {user.knownClient ? 'Coach-Rolle' : 'Aufnehmen als'}
                            <select
                              aria-label={`${user.displayName || user.email || user.uid}: Rolle`}
                              className="ml-2 min-h-[44px] rounded-xl border border-fit-line bg-fit-bg px-3 text-sm text-fit-ink"
                              value={role}
                              onChange={(event) =>
                                setFirebaseUserRoles((current) => ({ ...current, [user.uid]: event.target.value }))
                              }
                            >
                              <option value="friend">Freund</option>
                              <option value="client">Klient</option>
                            </select>
                          </label>
                          {user.knownClient && savedRole && role !== savedRole && (
                            <button
                              className={button}
                              disabled={!!savingFirebaseUid || busy}
                              onClick={() => saveFirebaseRole(user)}
                            >
                              {saving ? 'Speichere…' : 'Rolle speichern'}
                            </button>
                          )}
                          <button
                            className={`${button} ${user.coachVisible ? 'text-fit-red' : 'bg-fit-accent text-fit-bg'}`}
                            disabled={!!savingFirebaseUid || busy}
                            onClick={() => updateFirebaseMembership(user)}
                          >
                            {saving
                              ? 'Speichere…'
                              : user.coachVisible
                                ? 'Aus Coach-Liste nehmen'
                                : user.knownClient
                                  ? 'Wieder aufnehmen'
                                  : `Als ${role === 'client' ? 'Klient' : 'Freund'} aufnehmen`}
                          </button>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
              {!firebaseUsersLoading && firebaseUsers.length > 0 && !filteredFirebaseUsers.length && (
                <p className="text-sm text-fit-muted">Keine Nutzer passen zur Suche.</p>
              )}
            </section>
          )}
          {!rosterOpen && !client && (
            <section className="space-y-5">
              <header className="rounded-2xl border border-fit-line bg-fit-card p-6 sm:p-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="text-sm text-fit-muted">Deine lokale Übersicht</p>
                    <h2 className="mt-1 text-2xl font-semibold">Klientenarbeitsplatz</h2>
                    <p className="mt-2 max-w-xl text-sm leading-relaxed text-fit-muted">
                      Öffne die Trainingsplanung oder springe direkt in die bestehende Klientenakte. Die Aktivität
                      bezieht sich auf die letzten 28 Tage.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      className={`${button} ${tractionOpen ? 'border-fit-accent bg-fit-accent/10' : ''}`}
                      onClick={() => {
                        if (tractionOpen) setTractionOpen(false)
                        else {
                          setTractionOpen(true)
                          loadTraction()
                        }
                      }}
                    >
                      {tractionOpen ? 'Nutzung schließen' : 'Fitness-Nutzung'}
                    </button>
                    <label className="text-xs text-fit-muted">
                      Sortierung
                      <select
                        aria-label="Klientenübersicht sortieren"
                        value={overviewSort}
                        onChange={(event) => setOverviewSort(event.target.value)}
                        className="ml-2 min-h-[44px] rounded-xl border border-fit-line bg-fit-bg px-3 text-sm text-fit-ink"
                      >
                        <option value="attention">Handlungsbedarf</option>
                        <option value="name">Name</option>
                      </select>
                    </label>
                    <button className={button} disabled={loading || summariesLoading} onClick={loadClients}>
                      <RefreshCw size={15} className="mr-2 inline" /> Übersicht aktualisieren
                    </button>
                  </div>
                </div>
                <div className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-6">
                  <div className="rounded-xl border border-fit-line p-4">
                    <p className="text-xs text-fit-muted">Klienten</p>
                    <p className="mt-1 text-2xl font-semibold">{clients.length}</p>
                  </div>
                  <div className="rounded-xl border border-fit-line p-4">
                    <p className="text-xs text-fit-muted">App-Zuordnung</p>
                    <p className="mt-1 text-2xl font-semibold">{clients.filter((item) => item.canDeliver).length}</p>
                  </div>
                  <div className="rounded-xl border border-fit-line p-4">
                    <p className="text-xs text-fit-muted">Trainingseinträge · 28 Tage</p>
                    <p className="mt-1 text-2xl font-semibold">
                      {clientSummaries.reduce((total, item) => total + (item.workoutsCount || 0), 0)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-fit-line p-4">
                    <p className="text-xs text-fit-muted">Ohne Eintrag · 28 Tage</p>
                    <p className="mt-1 text-2xl font-semibold">
                      {clientSummaries.filter((item) => item.workoutsCount === 0).length}
                    </p>
                  </div>
                  <div className="rounded-xl border border-fit-line p-4">
                    <p className="text-xs text-fit-muted">Überfällige Workout-Tasks</p>
                    <p className="mt-1 text-2xl font-semibold text-fit-red">
                      {summariesLoading
                        ? '…'
                        : clientSummaries.reduce((total, item) => total + (item.overdueTaskCount || 0), 0)}
                    </p>
                    <p className="mt-1 text-xs text-fit-muted">
                      Taskwarrior-Datenbanken:{' '}
                      {summariesLoading
                        ? '…'
                        : `${clientSummaries.filter((item) => item.taskwarriorAvailable).length}/${clients.length}`}
                    </p>
                  </div>
                  <div className="rounded-xl border border-fit-line p-4">
                    <p className="text-xs text-fit-muted">Coach-Antworten offen</p>
                    <p className="mt-1 text-2xl font-semibold text-fit-accent">
                      {summariesLoading
                        ? '…'
                        : clientSummaries.reduce((total, item) => total + (item.feedbackAwaitingReplyCount || 0), 0)}
                    </p>
                    <p className="mt-1 text-xs text-fit-muted">
                      Empfang offen:{' '}
                      {summariesLoading
                        ? '…'
                        : clientSummaries.reduce(
                            (total, item) => total + (item.feedbackAwaitingReceiptCount || 0),
                            0,
                          )}{' '}
                      · Cloud-Status:{' '}
                      {summariesLoading
                        ? '…'
                        : `${clientSummaries.filter((item) => item.feedbackAvailable).length}/${clients.length}`}
                    </p>
                  </div>
                </div>
              </header>
              {tractionOpen && (
                <section
                  aria-label="Fitness-Nutzung"
                  className="space-y-4 rounded-2xl border border-fit-accent/30 bg-fit-card p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-fit-accent">
                        Fitness · Nutzung der Coach-Liste
                      </p>
                      <h3 className="mt-1 text-lg font-semibold">App-Traction · letzte 7 Tage</h3>
                      <p className="mt-1 text-xs text-fit-muted">
                        Nur ausgewählte Klienten und Freunde. Seitenaufrufe und App-Öffnungen aus der Firebase-App;
                        keine Workout-Inhalte.
                      </p>
                      {tractionData?.queriedAt && (
                        <p className="mt-1 text-xs text-fit-dim">
                          Abgerufen {fmt(tractionData.queriedAt)} · {tractionData.from} bis {tractionData.to}
                        </p>
                      )}
                    </div>
                    <button
                      className={`${button} inline-flex items-center gap-2`}
                      disabled={tractionLoading}
                      onClick={loadTraction}
                    >
                      <RefreshCw size={15} className={tractionLoading ? 'animate-spin' : ''} />
                      {tractionLoading ? 'Lädt…' : 'Nutzung aktualisieren'}
                    </button>
                  </div>
                  {tractionError && (
                    <p
                      role="alert"
                      className="rounded-xl border border-fit-red/30 bg-fit-red/5 p-3 text-sm text-fit-red"
                    >
                      {tractionError}
                    </p>
                  )}
                  {tractionLoading && !tractionData && (
                    <p role="status" className="text-sm text-fit-muted">
                      Nutzungsdaten werden geladen…
                    </p>
                  )}
                  {tractionData?.available && (
                    <>
                      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                        <div className="rounded-xl border border-fit-line p-3">
                          <p className="text-xs text-fit-muted">Aktiv · letzte 10 Min.</p>
                          <p className="mt-1 text-xl font-semibold">
                            {tractionData.activeNow} / {tractionData.clientsWithEvents}
                          </p>
                        </div>
                        <div className="rounded-xl border border-fit-line p-3">
                          <p className="text-xs text-fit-muted">App-Öffnungen</p>
                          <p className="mt-1 text-xl font-semibold">{tractionData.appOpens}</p>
                        </div>
                        <div className="rounded-xl border border-fit-line p-3">
                          <p className="text-xs text-fit-muted">Seitenaufrufe</p>
                          <p className="mt-1 text-xl font-semibold">{tractionData.views}</p>
                        </div>
                        <div className="rounded-xl border border-fit-line p-3">
                          <p className="text-xs text-fit-muted">Roster mit Aktivität</p>
                          <p className="mt-1 text-xl font-semibold">
                            {tractionData.clientsWithEvents} / {tractionData.selectedClients}
                          </p>
                        </div>
                      </div>
                      <div className="grid gap-4 lg:grid-cols-2">
                        <div className="space-y-2">
                          <h4 className="text-sm font-semibold">Klientenaktivität</h4>
                          {!tractionData.users.length && (
                            <p className="rounded-xl border border-dashed border-fit-line p-4 text-sm text-fit-muted">
                              Keine Traction-Events für die sichtbare Coach-Liste in diesem Zeitraum.
                            </p>
                          )}
                          {tractionData.users.map((user) => (
                            <div
                              key={user.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-fit-line p-3"
                            >
                              <div>
                                <p className="font-medium">{user.name}</p>
                                <p className="text-xs text-fit-muted">
                                  {user.status || 'Klient'}
                                  {user.lastSection ? ` · zuletzt: ${user.lastSection}` : ''}
                                </p>
                              </div>
                              <div className="text-right text-xs text-fit-muted">
                                <p className={user.activeNow ? 'font-semibold text-fit-green' : ''}>
                                  {user.activeNow
                                    ? 'gerade aktiv'
                                    : user.lastSeenAt
                                      ? `Zuletzt ${fmt(user.lastSeenAt)}`
                                      : 'Zeit unbekannt'}
                                </p>
                                <p>
                                  {user.appOpens} Öffnungen · {user.views} Seiten
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="space-y-4">
                          <div className="space-y-2">
                            <h4 className="text-sm font-semibold">Bereiche</h4>
                            {tractionData.sections.length ? (
                              tractionData.sections.slice(0, 8).map((section) => (
                                <div
                                  key={section.id}
                                  className="flex items-center justify-between rounded-lg bg-fit-bg px-3 py-2 text-sm"
                                >
                                  <span>{section.id}</span>
                                  <strong>{section.views}</strong>
                                </div>
                              ))
                            ) : (
                              <p className="text-sm text-fit-muted">Noch keine Seitenwechsel erfasst.</p>
                            )}
                          </div>
                          <div className="space-y-2">
                            <h4 className="text-sm font-semibold">Aktive Klienten pro Tag</h4>
                            <div className="grid grid-cols-7 gap-2">
                              {tractionData.daily.map((day) => (
                                <div
                                  key={day.date}
                                  className="min-w-0 rounded-lg border border-fit-line p-2 text-center"
                                >
                                  <div className="mx-auto mb-2 flex h-12 items-end">
                                    <div
                                      className="w-full rounded-t bg-fit-accent"
                                      style={{
                                        height: `${Math.max(day.clients ? 15 : 0, tractionData.selectedClients ? (day.clients / tractionData.selectedClients) * 100 : 0)}%`,
                                      }}
                                    />
                                  </div>
                                  <p className="text-[10px] text-fit-muted">{day.date.slice(5)}</p>
                                  <p className="text-xs font-semibold">{day.clients}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </section>
              )}
              {loading && (
                <p role="status" className="text-sm text-fit-muted">
                  Klienten werden geladen…
                </p>
              )}
              {!loading && !clients.length && (
                <div className="rounded-2xl border border-dashed border-fit-line p-8 text-sm text-fit-muted">
                  Die bestehende Klientenverwaltung enthält noch keine Klienten.
                </div>
              )}
              <div className="grid gap-3 xl:grid-cols-2">
                {overviewClients.map((item) => {
                  const summary = clientSummaries.find((candidate) => candidate.id === item.id)
                  const feedbackStatus = summariesLoading
                    ? 'lädt…'
                    : summary?.feedbackAvailable
                      ? summary.feedbackDeliveredPlanCount === 0
                        ? 'keine freigegebenen Pläne'
                        : `${summary.feedbackAwaitingReplyCount} Antwort(en) offen · ${summary.feedbackAwaitingReceiptCount} Empfang(e) offen${summary.feedbackTruncated ? ' · teilweise' : ''}`
                      : summary?.feedbackReason === 'no-firebase-uid'
                        ? 'keine UID'
                        : summary?.feedbackReason === 'ambiguous-firebase-uid' ||
                            summary?.feedbackReason === 'duplicate-workspace-uid'
                          ? 'UID-Zuordnung prüfen'
                          : summary?.feedbackErrorCode === 'non_json_api_response'
                            ? 'Coach-API-Route nicht geladen'
                            : 'Cloud-Status nicht lesbar'
                  return (
                    <article key={item.id} className="rounded-2xl border border-fit-line bg-fit-card p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-lg font-semibold">{item.name}</h3>
                          <p className="mt-1 text-xs text-fit-muted">
                            {item.status || 'Aktiver Klient'} ·{' '}
                            {item.canDeliver ? 'App zugeordnet' : 'Lokale Betreuung'}
                          </p>
                        </div>
                        <a className={button} href={`/${encodeURIComponent(item.id)}/`}>
                          Klientenakte öffnen
                        </a>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                        <span className="text-fit-muted">
                          Pläne:{' '}
                          <strong className="text-fit-ink">
                            {summariesLoading ? '…' : (summary?.plansCount ?? '—')}
                          </strong>
                        </span>
                        <span className="text-fit-muted">
                          Trainingseinträge:{' '}
                          <strong className="text-fit-ink">
                            {summariesLoading ? '…' : (summary?.workoutsCount ?? '—')}
                          </strong>
                        </span>
                        <span className="text-fit-muted">
                          Zuletzt:{' '}
                          <strong className="text-fit-ink">
                            {summary?.lastWorkoutAt
                              ? new Date(summary.lastWorkoutAt).toLocaleDateString('de-AT')
                              : summary?.workoutsCount === 0
                                ? 'kein Eintrag in 28 Tagen'
                                : '—'}
                          </strong>
                        </span>
                        <span className="text-fit-muted">
                          Workout-Tasks:{' '}
                          <strong className={summary?.overdueTaskCount > 0 ? 'text-fit-red' : 'text-fit-ink'}>
                            {summariesLoading
                              ? '…'
                              : !summary?.taskwarriorAvailable
                                ? summary?.taskwarriorReason === 'not-configured'
                                  ? 'nicht eingerichtet'
                                  : 'nicht lesbar'
                                : summary.taskwarriorTaskCount === 0
                                  ? 'keine Tasks'
                                  : summary.taskwarriorPendingCount === 0
                                    ? `keine offen · ${summary.taskwarriorCompletedCount} erledigt`
                                    : `${summary.taskwarriorPendingCount} offen · ${summary.overdueTaskCount} überfällig`}
                          </strong>
                        </span>
                        <span className="text-fit-muted">
                          Planfeedback:{' '}
                          <strong
                            className={summary?.feedbackAwaitingReplyCount > 0 ? 'text-fit-accent' : 'text-fit-ink'}
                          >
                            {feedbackStatus}
                          </strong>
                        </span>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button className={`${button} bg-fit-accent text-fit-bg`} onClick={() => selectClient(item.id)}>
                          Trainingsplanung öffnen
                        </button>
                        <button className={button} onClick={() => selectClient(item.id, 'notes')}>
                          Betreuungsnotizen
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          )}
          {!rosterOpen && client && (
            <>
              <header className="flex flex-wrap items-center justify-between gap-3">
                <button
                  className={button}
                  onClick={goBack}
                  title="Zurück (Esc oder Alt+←)"
                  aria-keyshortcuts="Escape Alt+ArrowLeft"
                >
                  ← Zurück
                </button>
                <div className="mr-auto">
                  <p className="text-xs font-semibold uppercase tracking-widest text-fit-accent">
                    Vital Coach ·{' '}
                    {workspaceTab === 'plans'
                      ? 'Trainingsplanung'
                      : workspaceTab === 'history'
                        ? 'Trainingstagebuch'
                        : workspaceTab === 'notes'
                          ? 'Betreuung'
                          : 'Premium-Tracking'}
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold">{client.name}</h2>
                </div>
                <a className={button} href={`/${encodeURIComponent(clientId)}/`}>
                  Klientenakte öffnen
                </a>
              </header>
              <nav aria-label="Klientenarbeitsbereich" className="flex flex-wrap gap-2 border-b border-fit-line pb-3">
                <button
                  className={`${button} ${workspaceTab === 'plans' ? 'border-fit-accent bg-fit-accent/10' : ''}`}
                  aria-current={workspaceTab === 'plans' ? 'page' : undefined}
                  onClick={() => setWorkspaceTab('plans')}
                >
                  Trainingspläne
                </button>
                <button
                  className={`${button} ${workspaceTab === 'history' ? 'border-fit-accent bg-fit-accent/10' : ''}`}
                  aria-current={workspaceTab === 'history' ? 'page' : undefined}
                  onClick={() => setWorkspaceTab('history')}
                >
                  Trainingstagebuch
                </button>
                <button
                  className={`${button} ${workspaceTab === 'notes' ? 'border-fit-accent bg-fit-accent/10' : ''}`}
                  aria-current={workspaceTab === 'notes' ? 'page' : undefined}
                  onClick={() => {
                    if (workspaceTab === 'notes') return
                    setWorkspaceTab('notes')
                  }}
                >
                  Betreuungsnotizen <span className="ml-1 text-xs text-fit-muted">{coachNotes.length}</span>
                </button>
                <button
                  className={`${button} ${workspaceTab === 'taskwarrior' ? 'border-fit-accent bg-fit-accent/10' : ''}`}
                  aria-current={workspaceTab === 'taskwarrior' ? 'page' : undefined}
                  onClick={() => setWorkspaceTab('taskwarrior')}
                >
                  Premium-Tracking
                </button>
              </nav>
              {workspaceTab === 'history' ? (
                <section className="space-y-5">
                  <header className="rounded-2xl border border-fit-line bg-fit-card p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <h3 className="flex items-center gap-2 text-lg font-semibold">
                          <ClipboardList size={19} /> Trainingstagebuch
                        </h3>
                        <p className="mt-2 max-w-2xl text-sm text-fit-muted">
                          Gespeicherte Fitness-Sessions und abgeschlossene Plan-Workouts aus der lokalen Runtime der
                          verknüpften UID. Übungs- und Satzdetails bleiben bei Fitness.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          className={button}
                          disabled={workoutPulling || workoutHistoryLoading}
                          onClick={refreshWorkoutHistory}
                        >
                          <RefreshCw size={15} className="mr-2 inline" />{' '}
                          {workoutPulling ? 'Fitness wird aktualisiert…' : 'Fitness-Logs aktualisieren'}
                        </button>
                        <button
                          className={button}
                          disabled={workoutHistoryLoading}
                          onClick={() => setWorkspaceTab('plans')}
                        >
                          <ArrowLeft size={15} className="mr-2 inline" /> Zurück
                        </button>
                      </div>
                    </div>
                    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-fit-line p-3">
                        <p className="text-xs text-fit-muted">Einheiten · 90 Tage</p>
                        <p className="mt-1 text-xl font-semibold">
                          {workoutHistoryLoading
                            ? '…'
                            : workoutHistory.available
                              ? workoutHistory.workouts.length
                              : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-fit-line p-3">
                        <p className="text-xs text-fit-muted">Erfasste Sätze</p>
                        <p className="mt-1 text-xl font-semibold">
                          {workoutHistory.available
                            ? workoutHistory.workouts.reduce(
                                (total, workout) => total + (workout.completedSetCount || 0),
                                0,
                              )
                            : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-fit-line p-3">
                        <p className="text-xs text-fit-muted">Quelle</p>
                        <p className="mt-1 text-sm font-semibold">
                          {workoutHistoryLoading
                            ? '…'
                            : workoutHistory.available
                              ? 'Fitness Runtime · lokal'
                              : workoutHistory.reason === 'no-firebase-uid'
                                ? 'Keine UID-Zuordnung'
                                : 'Lokaler Spiegel fehlt'}
                        </p>
                      </div>
                    </div>
                  </header>
                  {workoutHistoryLoading && (
                    <p role="status" className="text-sm text-fit-muted">
                      Trainingseinträge werden geladen…
                    </p>
                  )}
                  {!workoutHistoryLoading && workoutHistory.available === false && (
                    <p className="rounded-2xl border border-dashed border-fit-line p-6 text-sm text-fit-muted">
                      {workoutHistory.reason === 'no-firebase-uid'
                        ? 'Für diesen Workspace ist keine Firebase-UID hinterlegt. Eine Fitness-Historie kann deshalb nicht zugeordnet werden.'
                        : 'Die lokale Fitness-Workoutdatei ist derzeit nicht verfügbar. Der Coach zeigt keine ersatzweise geratenen Trainingswerte.'}
                    </p>
                  )}
                  {!workoutHistoryLoading && workoutHistory.available && !workoutHistory.workouts.length && (
                    <p className="rounded-2xl border border-dashed border-fit-line p-6 text-sm text-fit-muted">
                      Keine gespeicherten Trainingseinheiten der letzten 90 Tage.
                    </p>
                  )}
                  <div className="space-y-3">
                    {workoutHistory.workouts.map((workout) => {
                      const sourcePlan = plans.find(
                        (plan) => plan.delivery?.remotePlanId && plan.delivery.remotePlanId === workout.sourcePlanId,
                      )
                      const sourceRoutine = sourcePlan?.published?.routines?.find(
                        (routine) => routine.id === workout.sourcePlanRoutineId,
                      )
                      const duration =
                        workout.durationSeconds == null ? '—' : Math.round(workout.durationSeconds / 60) + ' min'
                      const sourceLabel =
                        workout.sourceType === 'fitness-session'
                          ? ' · Fitness-Session'
                          : sourcePlan
                            ? ' · ' +
                              (sourcePlan.published?.name || sourcePlan.name) +
                              (sourceRoutine ? ' · ' + sourceRoutine.label : '')
                            : workout.sourcePlanId
                              ? ' · Plan-Workout'
                              : ' · Freies Workout'
                      return (
                        <article key={workout.id} className="rounded-2xl border border-fit-line bg-fit-card p-4 sm:p-5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h4 className="font-semibold">{workout.name || 'Trainingseinheit'}</h4>
                              <p className="mt-1 text-xs text-fit-muted">{fmt(workout.finished_at) + sourceLabel}</p>
                            </div>
                            <span className="rounded-full border border-fit-accent/30 px-3 py-1 text-xs text-fit-accent">
                              {workout.sourceType === 'fitness-session' ? 'Gespeichert' : 'Abgeschlossen'}
                            </span>
                          </div>
                          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                            <span>{duration}</span>
                            <span>{workout.exerciseCount} Übungen</span>
                            <span>
                              {workout.completedSetCount == null
                                ? 'Satzwerte nicht erfasst'
                                : `${workout.completedSetCount} erfasste Sätze`}
                            </span>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                </section>
              ) : workspaceTab === 'notes' ? (
                <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                  <form
                    className="h-fit space-y-4 rounded-2xl border border-fit-line bg-fit-card p-5"
                    onSubmit={(event) => {
                      event.preventDefault()
                      saveNote()
                    }}
                  >
                    <div>
                      <h3 className="text-lg font-semibold">
                        {noteEditingDate ? 'Betreuungsnotiz bearbeiten' : 'Neue Betreuungsnotiz'}
                      </h3>
                      <p className="mt-1 text-sm text-fit-muted">
                        Private Notizen in der lokalen Klientenablage. Eine Notiz pro Klient und Tag.
                      </p>
                    </div>
                    <label className="block text-sm">
                      Datum
                      <input
                        className={`${input} mt-1`}
                        type="date"
                        max={todayISO()}
                        required
                        value={noteDate}
                        onChange={(event) => {
                          setNoteDate(event.target.value)
                          setNoteDirty(true)
                        }}
                      />
                    </label>
                    <label className="block text-sm">
                      Notiz
                      <textarea
                        className={`${input} mt-1 min-h-48 resize-y`}
                        maxLength={10000}
                        required
                        value={noteDraft}
                        onChange={(event) => {
                          setNoteDraft(event.target.value)
                          setNoteDirty(true)
                        }}
                        placeholder="Beobachtung, nächster Schritt oder Gesprächsvorbereitung…"
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        className={`${button} bg-fit-accent text-fit-bg`}
                        disabled={busy || !noteDraft.trim() || !noteDate}
                      >
                        {busy ? 'Speichert…' : noteEditingDate ? 'Änderung speichern' : 'Notiz sichern'}
                      </button>
                      <button
                        type="button"
                        className={button}
                        disabled={busy}
                        onClick={() => {
                          if (noteDirty && !confirm('Die ungespeicherte Änderung verwerfen?')) return
                          setNoteDate(todayISO())
                          setNoteDraft('')
                          setNoteEditingDate('')
                          setNoteDirty(false)
                        }}
                      >
                        Neue Notiz
                      </button>
                    </div>
                  </form>
                  <section aria-label="Gespeicherte Betreuungsnotizen" className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold">Gespeicherte Notizen</h3>
                      <button className={button} disabled={notesLoading} onClick={() => setWorkspaceTab('plans')}>
                        Zur Planung
                      </button>
                    </div>
                    {notesLoading && (
                      <p role="status" className="text-sm text-fit-muted">
                        Notizen werden geladen…
                      </p>
                    )}
                    {!notesLoading && !coachNotes.length && (
                      <p className="rounded-xl border border-dashed border-fit-line p-5 text-sm text-fit-muted">
                        Noch keine Betreuungsnotizen für diesen Klienten.
                      </p>
                    )}
                    {coachNotes.map((note) => (
                      <article key={note.date} className="rounded-xl border border-fit-line bg-fit-card p-4">
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-semibold">
                            {new Date(`${note.date}T12:00:00`).toLocaleDateString('de-AT')}
                          </p>
                          <button
                            className="min-h-10 text-sm text-fit-accent underline"
                            disabled={busy}
                            onClick={() => editNote(note)}
                          >
                            Bearbeiten
                          </button>
                        </div>
                        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">
                          {note.note || 'Leerer Eintrag'}
                        </p>
                        <p className="mt-3 text-xs text-fit-dim">Geändert {fmt(note.updated_at)}</p>
                      </article>
                    ))}
                  </section>
                </section>
              ) : workspaceTab === 'taskwarrior' ? (
                <section className="space-y-5">
                  <header className="rounded-2xl border border-fit-line bg-fit-card p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <h3 className="flex items-center gap-2 text-lg font-semibold">
                          <ClipboardList size={19} /> Workout-Tracking in Taskwarrior
                        </h3>
                        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-fit-muted">
                          Geplante Einzeltrainings werden in der vorhandenen Taskwarrior-Datenbank im privaten
                          Klienten-Workspace geführt. Änderungen bleiben lokal; dieser Abgleich sendet keine
                          Klientenakte und keine Tasks an Firebase.
                        </p>
                      </div>
                      <button
                        className={button}
                        disabled={taskwarriorLoading || busy}
                        onClick={() =>
                          act(async () => {
                            const data = await api(`${clientPath}/taskwarrior`)
                            setTaskwarriorTasks(Array.isArray(data.tasks) ? data.tasks : [])
                            setTaskwarriorDbStatus(data.available === false ? 'not-configured' : 'available')
                          })
                        }
                      >
                        <RefreshCw size={15} className="mr-2 inline" /> Aktualisieren
                      </button>
                    </div>
                    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-xl border border-fit-line p-3">
                        <p className="text-xs text-fit-muted">Offene Workouts</p>
                        <p className="mt-1 text-xl font-semibold">
                          {taskwarriorTasks.filter((task) => task.status === 'pending').length}
                        </p>
                      </div>
                      <div className="rounded-xl border border-fit-line p-3">
                        <p className="text-xs text-fit-muted">Überfällig</p>
                        <p className="mt-1 text-xl font-semibold text-fit-red">
                          {
                            taskwarriorTasks.filter(
                              (task) => task.status === 'pending' && task.due?.slice(0, 10) < todayISO(),
                            ).length
                          }
                        </p>
                      </div>
                      <div className="rounded-xl border border-fit-line p-3">
                        <p className="text-xs text-fit-muted">Heute fällig</p>
                        <p className="mt-1 text-xl font-semibold text-fit-accent">
                          {
                            taskwarriorTasks.filter(
                              (task) => task.status === 'pending' && task.due?.slice(0, 10) === todayISO(),
                            ).length
                          }
                        </p>
                      </div>
                      <div className="rounded-xl border border-fit-line p-3">
                        <p className="text-xs text-fit-muted">Erledigt</p>
                        <p className="mt-1 text-xl font-semibold">
                          {taskwarriorTasks.filter((task) => task.status === 'completed').length}
                        </p>
                      </div>
                    </div>
                  </header>
                  <div className="grid gap-4 xl:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.2fr)]">
                    <section className="h-fit space-y-4 rounded-2xl border border-fit-line bg-fit-card p-5">
                      <div>
                        <h4 className="font-semibold">Lokalen Plan verfolgen</h4>
                        <p className="mt-1 text-sm text-fit-muted">
                          Erzeugt alle Wochentermine des gewählten Plans bis zum Ende seiner Laufzeit.
                        </p>
                      </div>
                      <label className="block text-sm">
                        Plan
                        <select
                          className={`${input} mt-1`}
                          value={taskwarriorPlanId}
                          onChange={(event) => setTaskwarriorPlanId(event.target.value)}
                        >
                          <option value="">Plan auswählen…</option>
                          {trackablePlans.map((plan) => (
                            <option key={plan.id} value={plan.id}>
                              {plan.published?.name || plan.name} ·{' '}
                              {plan.published?.totalWeeks || plan.totalWeeks || 10} Wochen
                            </option>
                          ))}
                        </select>
                      </label>
                      {taskwarriorPlanId && (
                        <>
                          <p className="text-xs text-fit-muted">
                            {trackedRoutinesCount(taskwarriorPlanId, trackablePlans)} Trainingstage mit festem
                            Wochenrhythmus aus dem freigegebenen Planstand.
                          </p>
                          <label className="flex items-start gap-3 rounded-xl border border-fit-line p-3 text-sm">
                            <input
                              type="checkbox"
                              className="mt-1 size-4 accent-fit-accent"
                              disabled={
                                busy ||
                                taskwarriorAutoSyncSetting.loading ||
                                taskwarriorAutoSyncSetting.key !== taskwarriorAutoSyncKey
                              }
                              checked={
                                taskwarriorAutoSyncSetting.key === taskwarriorAutoSyncKey &&
                                taskwarriorAutoSyncSetting.enabled
                              }
                              onChange={(event) => {
                                const enabled = event.target.checked
                                act(async () => {
                                  const data = await api(`${clientPath}/taskwarrior/automation`, 'PATCH', {
                                    planId: taskwarriorPlanId,
                                    enabled,
                                  })
                                  setTaskwarriorAutoSyncSetting({
                                    key: taskwarriorAutoSyncKey,
                                    enabled: data.enabled,
                                    loading: false,
                                  })
                                  setNotice(
                                    enabled
                                      ? 'Lokaler Hintergrundabgleich aktiviert. Der erste Abgleich läuft spätestens in einer Minute.'
                                      : 'Lokaler Hintergrundabgleich für diesen Plan beendet.',
                                  )
                                })
                              }}
                            />
                            <span>
                              <strong>Fitness-Logs automatisch abgleichen</strong>
                              <span className="mt-1 block text-xs text-fit-muted">
                                Der Coach-Server gleicht diesen Klienten und Plan alle 60 Sekunden ab und aktualisiert
                                Fitness-Logs höchstens alle 5 Minuten über den lokalen Fitness-Dienst. Das gilt auch bei
                                geschlossenem Browser. Die Auswahl wird lokal im Klienten-Workspace gespeichert.
                              </span>
                            </span>
                          </label>
                        </>
                      )}
                      <button
                        className={`${button} w-full bg-fit-accent text-fit-bg`}
                        disabled={busy || !trackablePlans.length || !taskwarriorPlanId}
                        onClick={syncTaskwarrior}
                      >
                        {busy ? 'Gleicht ab…' : 'In Klienten-Taskwarrior abgleichen'}
                      </button>
                      {!trackablePlans.length && (
                        <p className="rounded-xl border border-dashed border-fit-line p-4 text-sm text-fit-muted">
                          Kein lokaler Trainingsplan mit festen Wochentagen. Lege im Planeditor die Trainingstage fest,
                          um Überfälligkeiten berechnen zu können.
                        </p>
                      )}
                      {taskwarriorReport?.planId === taskwarriorPlanId && (
                        <div role="status" className="space-y-1 text-sm text-fit-muted">
                          <p>
                            Neu {taskwarriorReport.created} · aktualisiert {taskwarriorReport.updated} · abgeschlossen{' '}
                            {taskwarriorReport.completed} · entfernt {taskwarriorReport.deleted}
                          </p>
                          <p>
                            Fitness-Logquelle:{' '}
                            {taskwarriorReport.workoutSourceAvailable
                              ? `vorhanden${taskwarriorReport.workoutSourceUpdatedAt ? ` · aktualisiert ${fmt(taskwarriorReport.workoutSourceUpdatedAt)}` : ''}`
                              : 'lokale workouts.json fehlt'}
                            .{' '}
                            {taskwarriorReport.deliveredCurrent
                              ? `${taskwarriorReport.matchedWorkouts} Sessions gehören zur aktuell übergebenen Planversion.`
                              : 'Automatischer Workout-Abgleich wartet auf die Übergabe der aktuellen Planversion.'}
                          </p>
                        </div>
                      )}
                      <p className="border-t border-fit-line pt-3 text-xs text-fit-muted">
                        Speicherort: Klienten-Workspace · tw-data. Taskwarrior bleibt die bearbeitbare Datenbank.
                      </p>
                    </section>
                    <section aria-label="Geplante Workout-Tasks" className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold">Einzelne Workouts</h4>
                        <button
                          className="min-h-10 text-sm text-fit-accent underline"
                          onClick={() => setWorkspaceTab('plans')}
                        >
                          Zur Planung
                        </button>
                      </div>
                      {taskwarriorLoading && (
                        <p role="status" className="text-sm text-fit-muted">
                          Taskwarrior-Aufgaben werden geladen…
                        </p>
                      )}
                      {!taskwarriorLoading && taskwarriorDbStatus === 'not-configured' && (
                        <p className="rounded-xl border border-dashed border-fit-line p-5 text-sm text-fit-muted">
                          Taskwarrior ist für diesen Workspace noch nicht eingerichtet. Wähle oben einen lokalen Plan
                          und gleiche ihn ab; dabei wird die lokale Datenbank angelegt.
                        </p>
                      )}
                      {!taskwarriorLoading && taskwarriorDbStatus === 'available' && !taskwarriorTasks.length && (
                        <p className="rounded-xl border border-dashed border-fit-line p-5 text-sm text-fit-muted">
                          Noch keine Workout-Tasks. Wähle links einen lokalen Plan und gleiche ihn ab.
                        </p>
                      )}
                      {taskwarriorTasks.map((task) => {
                        const day = task.due?.slice(0, 10) || ''
                        const overdue = Boolean(day && day < todayISO())
                        const dueToday = Boolean(day && day === todayISO())
                        const status =
                          task.status === 'completed'
                            ? task.workoutid
                              ? 'Erledigt · Fitness-Log'
                              : 'Erledigt · manuell / ohne Log-Link'
                            : overdue
                              ? 'Überfällig'
                              : dueToday
                                ? 'Heute fällig'
                                : 'Geplant'
                        const statusClass =
                          task.status === 'completed' || dueToday
                            ? 'text-fit-accent'
                            : overdue
                              ? 'text-fit-red'
                              : 'text-fit-muted'
                        return (
                          <article
                            key={task.uuid}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-fit-line bg-fit-card p-4"
                          >
                            <div>
                              <p className="font-semibold">{task.description}</p>
                              <p className={`mt-1 text-xs ${statusClass}`}>
                                {status}
                                {day ? ` · ${new Date(`${day}T12:00:00`).toLocaleDateString('de-AT')}` : ''}
                              </p>
                              {task.workoutid && (
                                <p className="mt-1 text-xs text-fit-dim">
                                  Fitness-Workout <code>{task.workoutid}</code>
                                </p>
                              )}
                            </div>
                            {task.status === 'pending' && (
                              <button
                                className="min-h-[44px] rounded-full border border-fit-accent/50 px-4 text-sm font-semibold text-fit-accent disabled:opacity-40"
                                disabled={busy}
                                onClick={() => completeTaskwarriorTask(task.occkey)}
                              >
                                Workout erledigt
                              </button>
                            )}
                          </article>
                        )
                      })}
                    </section>
                  </div>
                </section>
              ) : (
                <>
                  {viewing ? (
                    <section className="space-y-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <button className={button} onClick={() => setViewing(null)}>
                          <ArrowLeft size={15} className="mr-1 inline" /> Alle Pläne
                        </button>
                        <button
                          className={button}
                          onClick={() => {
                            setEditing(viewing)
                            setViewing(null)
                          }}
                        >
                          Plan bearbeiten
                        </button>
                      </div>
                      <PlanDocument plan={viewing} clientName={client.name} />
                    </section>
                  ) : editing ? (
                    <PlanEditor
                      key={`${clientId}:${editing.id}`}
                      plan={editing}
                      clientName={client.name}
                      uid={clientId}
                      actorUid="local-coach"
                      draftNamespace="laptop"
                      catalogSearch={searchCatalog}
                      templates={modules}
                      apiClient={{
                        get: (suffix) =>
                          api(`coach/local/modules/${encodeURIComponent(suffix.replace(/^\/routines\//, ''))}`),
                      }}
                      saveDraft={(draft) => api(planPath(editing.id), 'PUT', draft)}
                      onClose={returnToPlans}
                      onSaved={async () => {
                        setEditing(null)
                        setNotice('Entwurf lokal gesichert. Noch nicht an den Klienten gesendet.')
                        await reload()
                      }}
                    />
                  ) : (
                    <>
                      <section className="rounded-2xl border border-fit-line bg-fit-card p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h3 className="flex items-center gap-2 font-semibold">
                              <ClipboardList size={19} /> Trainingspläne
                            </h3>
                            <p className="mt-1 text-sm text-fit-muted">
                              Erstellen → lokal sichern → Version freigeben → übergeben
                            </p>
                          </div>
                          <button
                            className={`${button} bg-fit-accent text-fit-bg`}
                            disabled={busy}
                            onClick={() => setCreating(!creating)}
                          >
                            <Plus size={15} className="mr-1 inline" /> Neuen Plan schmieden
                          </button>
                        </div>
                        {creating && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault()
                              act(() =>
                                create({
                                  name: name.trim(),
                                  totalWeeks: 4,
                                  routines: [
                                    {
                                      id: `day-${Date.now().toString(36)}`,
                                      label: 'Training 1',
                                      weekdays: [0],
                                      exercises: [],
                                    },
                                  ],
                                }),
                              )
                            }}
                            className="mt-4 space-y-3"
                          >
                            <label className="block text-sm">
                              Planname
                              <input
                                aria-label="Neuer Planname"
                                autoFocus
                                maxLength={80}
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className={`${input} mt-1`}
                                placeholder="z. B. Raphael · Einstieg"
                              />
                            </label>
                            <button disabled={busy || !name.trim()} className={`${button} bg-fit-accent text-fit-bg`}>
                              {busy ? 'Öffnet Editor…' : 'Anlegen & gestalten'}
                            </button>
                          </form>
                        )}
                        {client.hasLegacyPlan && (
                          <button
                            disabled={busy}
                            className="mt-4 min-h-[44px] text-left text-sm text-fit-accent underline"
                            onClick={() =>
                              act(async () => {
                                const old = await api(`${clientPath}/legacy`)
                                const body = importClientForge(old)
                                if (!body.routines.length)
                                  throw new Error('Der bestehende ClientForge-Plan enthält keine Einheiten.')
                                await create(body)
                              })
                            }
                          >
                            Bestehenden ClientForge-Plan übernehmen
                          </button>
                        )}
                      </section>
                      {loading && (
                        <p role="status" className="text-sm text-fit-muted">
                          Pläne werden geladen…
                        </p>
                      )}
                      {!loading && !plans.length && (
                        <p className="rounded-xl border border-dashed border-fit-line p-6 text-sm text-fit-muted">
                          Noch kein Trainingsplan. Starte leer oder übernimm den vorhandenen Plan.
                        </p>
                      )}
                      {plans.map((plan) => {
                        const unpublished =
                          !!plan.published &&
                          JSON.stringify({
                            name: plan.name,
                            description: plan.description,
                            totalWeeks: plan.totalWeeks,
                            routines: plan.routines,
                            microcycles: plan.microcycles || plan.phases || [],
                          }) !==
                            JSON.stringify(
                              (({ phases, ...rest }) => ({ ...rest, microcycles: rest.microcycles || phases || [] }))(
                                plan.published,
                              ),
                            )
                        const delivered = plan.delivery?.localVersion === plan.headVersion
                        const issues = planReleaseIssues(plan)
                        return (
                          <article
                            key={plan.id}
                            className="space-y-4 rounded-2xl border border-fit-line bg-fit-card p-5"
                          >
                            <div>
                              <p className="text-xs font-semibold text-fit-accent">
                                {plan.headVersion ? `Freigegeben · Version ${plan.headVersion}` : 'Lokaler Entwurf'}
                                {unpublished ? ' · neue Änderungen im Entwurf' : ''}
                              </p>
                              <h3 className="mt-1 text-xl font-semibold">{plan.name}</h3>
                              <p className="mt-2 text-xs text-fit-muted">
                                {plan.totalWeeks} Wochen · {plan.routines.length} Trainingstage ·{' '}
                                {plan.routines.reduce((n, d) => n + d.exercises.length, 0)} Übungen
                              </p>
                              {plan.description && (
                                <details className="mt-3 text-sm text-fit-muted">
                                  <summary className="min-h-[32px] cursor-pointer">
                                    Programmhinweise und Herkunft
                                  </summary>
                                  <p className="mt-2 whitespace-pre-wrap">{plan.description}</p>
                                </details>
                              )}
                              <p className="mt-3 text-xs text-fit-dim">Gesichert {fmt(plan.updatedAt)}</p>
                            </div>
                            {!!issues.length && (
                              <aside className="rounded-xl border border-amber-400/40 bg-amber-400/5 p-4">
                                <h4 className="font-semibold">Vor der Freigabe ergänzen</h4>
                                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                                  {issues.map((issue) => (
                                    <li key={issue}>{issue}</li>
                                  ))}
                                </ul>
                                <button
                                  className={`${button} mt-3`}
                                  disabled={busy}
                                  onClick={() =>
                                    act(async () => {
                                      setReleasing(null)
                                      setEditing(await api(planPath(plan.id)))
                                    })
                                  }
                                >
                                  Vorgaben ergänzen
                                </button>
                              </aside>
                            )}
                            <div className="flex flex-wrap gap-2">
                              <button
                                className={`${button} bg-fit-accent text-fit-bg`}
                                disabled={busy}
                                onClick={() => act(async () => setViewing(await api(planPath(plan.id))))}
                              >
                                Plan ansehen
                              </button>
                              <button
                                className={button}
                                disabled={busy}
                                onClick={() => act(async () => setEditing(await api(planPath(plan.id))))}
                              >
                                Bearbeiten
                              </button>
                              <button
                                className={button}
                                disabled={busy || !!issues.length || (!!plan.published && !unpublished)}
                                onClick={() => {
                                  setReleasing(plan)
                                  setMessage('')
                                }}
                              >
                                Version freigeben
                              </button>
                              <button
                                className={button}
                                disabled={busy}
                                onClick={() =>
                                  act(async () =>
                                    setHistory({
                                      plan,
                                      versions: (await api(`${planPath(plan.id)}/versions`)).versions,
                                    }),
                                  )
                                }
                              >
                                Versionen
                              </button>
                              {plan.delivery?.remotePlanId && (
                                <button
                                  className={`${button} inline-flex items-center gap-2`}
                                  disabled={busy || openingFeedbackPlanId === plan.id}
                                  onClick={() => openCloudPlanFeedback(plan)}
                                >
                                  <ExternalLink size={14} />
                                  {openingFeedbackPlanId === plan.id ? 'Öffne…' : 'Rückmeldungen im Cloud-Coach'}
                                </button>
                              )}
                              <a
                                className={`${button} inline-flex items-center gap-1`}
                                href={path(`${planPath(plan.id)}/export/md`)}
                              >
                                <Download size={14} /> Markdown
                              </a>
                              <a
                                className={`${button} inline-flex items-center`}
                                href={path(`${planPath(plan.id)}/export/json`)}
                              >
                                JSON
                              </a>
                            </div>
                            {!!plan.headVersion && (
                              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-fit-line pt-4">
                                <p className="text-xs text-fit-muted">
                                  {delivered
                                    ? `Version ${plan.headVersion} an die App übergeben · ${fmt(plan.delivery.at)}`
                                    : client.canDeliver
                                      ? `Version ${plan.headVersion} bereit zur Übergabe`
                                      : 'Für App-Versand fehlt noch die UID-Zuordnung in der Klientenverwaltung.'}
                                  {unpublished && ' Versand verwendet die freigegebene Version.'}
                                </p>
                                <button
                                  className={`${button} flex items-center gap-2`}
                                  disabled={busy || !client.canDeliver || delivered}
                                  onClick={() => {
                                    if (
                                      !confirm(
                                        `Freigegebene Version ${plan.headVersion} von „${plan.published.name}“ an ${client.name} senden?`,
                                      )
                                    )
                                      return
                                    act(async () => {
                                      await api(`${planPath(plan.id)}/deliver`, 'POST', { version: plan.headVersion })
                                      await reload()
                                      setNotice('Plan an die Klienten-App übergeben.')
                                      setShareCard({
                                        planName: plan.published.name,
                                        weeks: plan.published.totalWeeks,
                                        clientName: client.name,
                                      })
                                    })
                                  }}
                                >
                                  <Send size={14} /> An Klienten senden
                                </button>
                              </div>
                            )}
                            {releasing?.id === plan.id && (
                              <form
                                className="space-y-3 border-t border-fit-line pt-4"
                                onSubmit={(e) => {
                                  e.preventDefault()
                                  act(() => release(plan))
                                }}
                              >
                                <label className="block text-sm">
                                  Was ist neu?
                                  <input
                                    aria-label="Versionshinweis"
                                    className={`${input} mt-1`}
                                    value={message}
                                    maxLength={200}
                                    onChange={(e) => setMessage(e.target.value)}
                                    placeholder="z. B. Woche 3: mehr Volumen"
                                  />
                                </label>
                                <button disabled={busy} className={`${button} bg-fit-accent text-fit-bg`}>
                                  Lokale Version freigeben
                                </button>
                                <button type="button" className={button} onClick={() => setReleasing(null)}>
                                  Abbrechen
                                </button>
                              </form>
                            )}
                          </article>
                        )
                      })}
                      {history && (
                        <section
                          aria-label="Planversionen"
                          className="space-y-3 rounded-2xl border border-fit-accent/30 bg-fit-card p-5"
                        >
                          <div className="flex items-center justify-between">
                            <h3 className="font-semibold">Versionen · {history.plan.name}</h3>
                            <button className={button} onClick={() => setHistory(null)}>
                              Schließen
                            </button>
                          </div>
                          {!history.versions.length && (
                            <p className="text-sm text-fit-muted">Noch keine Version freigegeben.</p>
                          )}
                          {history.versions.map((v) => (
                            <div key={v.number} className="rounded-xl border border-fit-line p-3">
                              <p className="font-semibold">
                                Version {v.number} · {v.message}
                              </p>
                              <p className="mt-1 text-xs text-fit-muted">
                                {fmt(v.createdAt)} · {v.snapshot.routines.length} Trainingstage
                              </p>
                              <button
                                className="mt-2 min-h-[44px] text-sm text-fit-accent underline"
                                disabled={busy}
                                onClick={() => {
                                  if (!confirm(`Version ${v.number} als neuen Arbeitsstand übernehmen?`)) return
                                  act(async () => {
                                    const restored = await api(planPath(history.plan.id), 'PUT', {
                                      ...v.snapshot,
                                      expectedUpdatedAt: history.plan.updatedAt,
                                    })
                                    setHistory(null)
                                    setEditing(restored)
                                    await reload()
                                  })
                                }}
                              >
                                Als Entwurf wiederherstellen
                              </button>
                            </div>
                          ))}
                        </section>
                      )}
                    </>
                  )}
                </>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  )
}
