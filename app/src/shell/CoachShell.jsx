import { useCallback, useEffect, useState } from 'react'
import { Bell, Shield } from 'lucide-react'
import Coach from '../views/Coach/index.jsx'
import { useCoachRoute } from '../views/Coach/useCoachRoute.js'
import ExerciseInsightModal from '../components/ExerciseInsightModal.jsx'
import AuthGateModal from '../components/AuthGateModal.jsx'
import ErrorBoundary from '../components/common/ErrorBoundary.jsx'
import { useUser } from '../contexts/UserContext.jsx'
import { useSettingsStore } from '../store/index.js'
import { useCoachAccess } from '../hooks/useCoachAccess.js'
import { signInTailnet, watchCoachInbox } from '@db'
import { getStaticMuscleTaxonomy } from '../lib/kb/muscles.js'
import CoachSidebar from './CoachSidebar.jsx'
import CoachTabBar from './CoachTabBar.jsx'
import CoachHeader from './CoachHeader.jsx'
import WorkerChip from './WorkerChip.jsx'
import ThemeSheet from './ThemeSheet.jsx'
import { findNavItem } from './NavigationItems.js'
import { useCoachUnreadCounts } from '../views/Coach/useCoachUnreadCounts.js'
import { UiModeProvider, UiModeToggle, useUiMode } from '../views/Coach/uiModeContext.jsx'
import { visibleNavItems } from '../views/Coach/uiModes.js'
import { NAV_ITEMS } from './NavigationItems.js'
import { tailnetLoginAvailable } from '../views/Coach/tailnetLogin.js'
import { watchCoachForegroundPush } from './coachForegroundPush.js'

export default function CoachShell() {
  return (
    <UiModeProvider>
      <CoachShellInner />
    </UiModeProvider>
  )
}

function CoachShellInner() {
  const { user, authLoading, signIn, signInEmail, signUpEmail, signOut } = useUser()
  const allowed = useCoachAccess(user)
  const { sidebarPinned, setSidebarPinned } = useSettingsStore()
  const pinned = sidebarPinned !== false && sidebarPinned !== 'false'
  const [route, navigateRoute] = useCoachRoute()
  const unread = useCoachUnreadCounts(allowed && !authLoading ? user?.uid : null)
  const { mode: uiMode, config: uiModeConfig } = useUiMode()
  const navItems = visibleNavItems(NAV_ITEMS, uiMode)

  const [navExpanded, setNavExpanded] = useState(true)
  const [themeOpen, setThemeOpen] = useState(false)
  const [counts, setCounts] = useState({})
  const [inboxItems, setInboxItems] = useState([])
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [authRegistering, setAuthRegistering] = useState(false)
  const [showEmailAuth, setShowEmailAuth] = useState(false)
  const [tailnetLogin, setTailnetLogin] = useState(false)
  const [inspectorExercise, setInspectorExercise] = useState(null)
  const [taxonomy] = useState(() => getStaticMuscleTaxonomy())

  // Knopf "Mit Tailnet anmelden" nur, wenn coach-api im Tailnet des Owners bestätigt.
  useEffect(() => {
    if (allowed) return undefined
    let active = true
    tailnetLoginAvailable().then((ok) => {
      if (active) setTailnetLogin(ok)
    })
    return () => {
      active = false
    }
  }, [allowed])

  const reportInquiryCount = useCallback(
    (n) => setCounts((prev) => (prev.inquiries === n ? prev : { ...prev, inquiries: n })),
    [],
  )
  const goTo = (sub) => navigateRoute({ sub, client: '', date: '' })
  const selectClient = useCallback(
    (uid) => {
      navigateRoute({ sub: 'clients', client: uid, detail: 'overview', date: '', planId: '' })
    },
    [navigateRoute],
  )
  const selectClientChat = useCallback(
    (uid) => {
      navigateRoute({ sub: 'clients', client: uid, detail: 'messages', date: '', planId: '' })
    },
    [navigateRoute],
  )
  const selectClientDetail = useCallback(
    (detail) => {
      navigateRoute({
        sub: 'clients',
        client: route.client || '',
        detail,
        date: '',
        planId: '',
      })
    },
    [navigateRoute, route.client],
  )
  const refresh = () => window.location.reload()

  useEffect(() => {
    if (!allowed || !user) return undefined
    return watchCoachForegroundPush()
  }, [allowed, user])

  useEffect(() => {
    if (!allowed) {
      setInboxItems([])
      return undefined
    }
    let primed = false
    let prevSig = ''
    return watchCoachInbox((items) => {
      const list = Array.isArray(items) ? items : []
      const sig = list.map((item) => item.file_id || item.id || '').join('|')
      setInboxItems(list)
      setCounts((prev) => (prev.catalog === list.length ? prev : { ...prev, catalog: list.length }))
      if (primed && sig !== prevSig) window.dispatchEvent(new CustomEvent('fitness-inbox-updated'))
      primed = true
      prevSig = sig
    })
  }, [allowed])

  const inspectExercise = useCallback((exercise) => {
    if (exercise) setInspectorExercise(exercise)
  }, [])

  const selectInbox = useCallback(
    (exercise) => {
      navigateRoute({ sub: 'catalog', client: '', date: '' })
      if (!exercise) return
      const githubUrl =
        typeof exercise.html_url === 'string' && exercise.html_url.startsWith('https://') ? exercise.html_url : null
      if (
        githubUrl &&
        (/^github/.test(String(exercise.cache_source || '')) || /^(gh|pr)-/.test(String(exercise.file_id || '')))
      ) {
        window.open(githubUrl, '_blank', 'noopener')
        return
      }
      inspectExercise(exercise)
    },
    [navigateRoute, inspectExercise],
  )

  async function handleAuthSubmit(event) {
    event.preventDefault()
    setAuthError('')
    try {
      if (authRegistering) await signUpEmail(authEmail, authPassword)
      else await signInEmail(authEmail, authPassword)
      setShowEmailAuth(false)
    } catch {
      setAuthError('Anmeldung fehlgeschlagen.')
    }
  }

  if (authLoading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-fit-bg">
        <div className="spinner" />
      </div>
    )
  }

  const navCounts = { ...counts, clients: unread.total }
  const current = route.sub === 'push' ? { id: 'push', title: 'Pushes', label: 'Pushes' } : findNavItem(route.sub)
  const subtitle =
    route.sub === 'push'
      ? 'Dieses Gerät'
      : route.sub === 'dashboard'
        ? 'Aktivität & Überblick'
        : route.sub === 'inquiries'
          ? counts.inquiries > 0
            ? `${counts.inquiries} neu`
            : 'Keine neuen Anfragen'
          : route.sub === 'catalog'
            ? counts.catalog > 0
              ? `Inbox: ${counts.catalog} offen`
              : 'Katalog & Inbox'
            : route.sub === 'library'
              ? 'Programme & Vorlagen'
              : route.sub === 'traction'
                ? 'Live-Nutzung'
                : route.sub === 'clients'
                  ? 'Klienten & Betreuung'
                  : 'Verwaltung & Freigaben'

  return (
    <ErrorBoundary>
      <div
        className="min-h-[100dvh] bg-fit-bg text-fit-ink"
        style={{
          '--mobile-nav-height': `calc(var(--nav-grip-h) + var(--safe-bottom)${navExpanded ? ' + var(--tabbar-h)' : ''})`,
        }}
      >
        {allowed ? (
          <>
            {!uiModeConfig.sidebar ? null : (
              <CoachSidebar
                items={navItems}
                active={route.sub}
                onNavigate={goTo}
                counts={navCounts}
                pinned={pinned}
                setPinned={setSidebarPinned}
                user={user}
                onTheme={() => setThemeOpen(true)}
                onPush={() => goTo('push')}
                pushActive={route.sub === 'push'}
                onRefresh={refresh}
                onSignOut={signOut}
                onSelectClient={selectClient}
                onSelectClientChat={selectClientChat}
                unreadByClient={unread.byClient}
                unreadClients={unread.unreadClients}
                onSelectInbox={selectInbox}
                inboxItems={inboxItems}
                activeInboxId={inspectorExercise?.file_id || inspectorExercise?.id || null}
                clientDetail={route.detail || 'overview'}
                onSelectClientDetail={selectClientDetail}
                activeClient={route.client || ''}
              />
            )}
            <div
              className={`min-w-0 transition-all duration-500 ease-in-out ${uiModeConfig.sidebar ? (pinned ? 'lg:ml-[304px]' : 'lg:ml-[108px]') : ''}`}
            >
              <CoachHeader
                title={current.title}
                subtitle={uiModeConfig.compact ? '' : subtitle}
                actions={
                  <>
                    <button
                      type="button"
                      onClick={() => goTo('push')}
                      title="Coach-Pushes auf diesem Gerät"
                      aria-label="Coach-Pushes auf diesem Gerät"
                      aria-current={route.sub === 'push' ? 'page' : undefined}
                      className={`flex h-9 w-9 items-center justify-center rounded-xl border border-fit-line bg-white/5 transition-colors hover:text-fit-accent ${route.sub === 'push' ? 'text-fit-accent' : 'text-fit-dim'}`}
                    >
                      <Bell size={16} />
                    </button>
                    <UiModeToggle />
                    <WorkerChip />
                  </>
                }
              />
              <main
                className="mx-auto max-w-[1920px] pb-[calc(var(--mobile-nav-height)+12px)] lg:pb-6"
                style={{ paddingLeft: 'var(--safe-left)', paddingRight: 'var(--safe-right)' }}
              >
                <Coach
                  sub={route.sub}
                  user={user}
                  onInspectExercise={inspectExercise}
                  onInboxCount={reportInquiryCount}
                  unread={unread}
                />
              </main>
            </div>
            <CoachTabBar
              items={navItems}
              active={route.sub}
              onNavigate={goTo}
              counts={navCounts}
              expanded={navExpanded}
              onExpandedChange={setNavExpanded}
              user={user}
              onTheme={() => setThemeOpen(true)}
              onPush={() => goTo('push')}
              pushActive={route.sub === 'push'}
              onRefresh={refresh}
              onSignOut={signOut}
              onSelectClient={selectClient}
              onSelectClientChat={selectClientChat}
              unreadByClient={unread.byClient}
              unreadClients={unread.unreadClients}
              onSelectInbox={selectInbox}
              inboxItems={inboxItems}
              clientDetail={route.detail || 'overview'}
              onSelectClientDetail={selectClientDetail}
            />
          </>
        ) : (
          <main
            className="mx-auto flex min-h-[100dvh] max-w-lg flex-col items-center justify-center px-4 py-12 text-center"
            style={{ paddingTop: 'var(--safe-top)' }}
          >
            <div className="card w-full p-8">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-fit-accent text-black shadow-xl shadow-fit-accent/30">
                <Shield size={26} />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">Coach-Zugang</h1>
              <p className="mt-3 text-sm text-fit-dim">
                Melde dich mit einem Coach-Account an, um Klienten, Katalog und Freigaben zu verwalten.
              </p>
              {tailnetLogin && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      setAuthError('')
                      await signInTailnet()
                    } catch {
                      setAuthError('Tailnet-Anmeldung fehlgeschlagen.')
                    }
                  }}
                  className="vos-btn primary mt-6 w-full"
                >
                  Mit Tailnet anmelden
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  try {
                    setAuthError('')
                    await signIn()
                  } catch {
                    setAuthError('Anmeldung fehlgeschlagen.')
                  }
                }}
                className={`vos-btn primary ${tailnetLogin ? 'mt-2' : 'mt-6'} w-full`}
              >
                Mit Google anmelden
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthError('')
                  setShowEmailAuth(true)
                }}
                className="vos-btn mt-2 w-full"
              >
                Mit E-Mail anmelden
              </button>
              {authError && <p className="mt-3 text-xs text-fit-red">{authError}</p>}
            </div>
          </main>
        )}

        <ThemeSheet open={themeOpen} onClose={() => setThemeOpen(false)} />
        <AuthGateModal
          productName="VitalOS Coach"
          requiredAccess
          open={showEmailAuth}
          onClose={() => {
            setAuthError('')
            setShowEmailAuth(false)
          }}
          authEmail={authEmail}
          setAuthEmail={setAuthEmail}
          authPassword={authPassword}
          setAuthPassword={setAuthPassword}
          authError={authError}
          authRegistering={authRegistering}
          setAuthRegistering={setAuthRegistering}
          onSubmit={handleAuthSubmit}
          onGoogleSignIn={async () => {
            try {
              setAuthError('')
              await signIn()
              setShowEmailAuth(false)
            } catch {
              setAuthError('Anmeldung fehlgeschlagen.')
            }
          }}
        />
        <ExerciseInsightModal
          exercise={inspectorExercise}
          onClose={() => setInspectorExercise(null)}
          onExerciseChange={setInspectorExercise}
          taxonomy={taxonomy}
        />
      </div>
    </ErrorBoundary>
  )
}
