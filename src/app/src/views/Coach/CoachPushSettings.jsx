import { usePushNotifications } from '../../hooks/usePushNotifications.js'

function iosNeedsHomeScreen() {
  if (typeof navigator === 'undefined') return false
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
  const standalone = window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true
  return ios && !standalone
}

export default function CoachPushSettings({ user }) {
  const { settings, permission, busy, notice, currentToken, enable, update, pauseDevice, sendTest } =
    usePushNotifications(user)

  const device = (settings?.devices || []).find((entry) => entry.token && entry.token === currentToken)
  const registered = Boolean(currentToken && (settings?.tokens || []).includes(currentToken))
  const activeHere = Boolean(settings?.enabled && registered && device?.paused !== true)
  const workoutsOn = settings?.types?.clientWorkout !== false

  if (permission === 'unsupported') {
    return (
      <section className="card mx-auto max-w-xl p-6">
        <h2 className="text-base font-semibold text-fit-ink">Coach-Pushes</h2>
        <p className="mt-2 text-sm text-fit-dim">Dieser Browser kann keine Push-Benachrichtigungen empfangen.</p>
      </section>
    )
  }

  return (
    <section className="card mx-auto max-w-xl space-y-4 p-6">
      <div>
        <h2 className="text-base font-semibold text-fit-ink">Coach-Pushes auf diesem Gerät</h2>
        <p className="mt-1 text-sm text-fit-dim">
          Speichert ein Klient ein Workout, kommt die Meldung auf die Geräte, die hier eingeschaltet sind. Ein Tipp
          öffnet den Klienten.
        </p>
      </div>

      {iosNeedsHomeScreen() && (
        <p className="rounded-xl border border-sky-500/20 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-600">
          Auf iPhone und iPad zuerst zum Home-Bildschirm hinzufügen und die installierte App öffnen. Ein normaler
          Safari-Tab nimmt den Push nicht zuverlässig an.
        </p>
      )}

      {permission === 'denied' && (
        <p className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-500">
          Benachrichtigungen sind für diese Seite blockiert. Erlaube sie in den Browser-Einstellungen und lade danach
          neu.
        </p>
      )}

      {notice && (
        <p
          className={`rounded-xl border px-3 py-2 text-xs font-medium ${
            notice.kind === 'ok'
              ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-500'
              : 'border-amber-500/20 bg-amber-500/10 text-amber-500'
          }`}
        >
          {notice.text}
        </p>
      )}

      <p className="text-sm font-medium text-fit-ink">
        {settings == null
          ? 'Einstellungen werden geladen…'
          : activeHere
            ? `Dieses Gerät ist an${device?.label ? ` · ${device.label}` : ''}.`
            : 'Dieses Gerät ist aus.'}
      </p>

      {activeHere ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="vos-btn" disabled={busy} onClick={() => pauseDevice(currentToken, true)}>
            Auf diesem Gerät aus
          </button>
          <button
            type="button"
            className="vos-btn"
            disabled={busy}
            onClick={() => sendTest('clientWorkout', currentToken)}
          >
            {busy ? 'Sende…' : 'Test an dieses Gerät'}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="vos-btn primary"
          disabled={busy || permission === 'denied' || !user || settings == null}
          onClick={enable}
        >
          {busy ? 'Aktiviere…' : 'Auf diesem Gerät aktivieren'}
        </button>
      )}

      {settings && (
        <label className="flex items-center justify-between gap-3 rounded-xl border border-fit-line bg-fit-bg2 px-3 py-3">
          <span>
            <span className="block text-sm font-medium text-fit-ink">Klienten-Workouts</span>
            <span className="block text-xs text-fit-dim">
              {workoutsOn
                ? 'Meldung beim Speichern und noch einmal beim Abschluss.'
                : 'Aus: auch ein aktives Gerät bekommt diese Meldungen nicht.'}
            </span>
          </span>
          <input
            type="checkbox"
            className="h-4 w-4 shrink-0 accent-[var(--accent)]"
            checked={workoutsOn}
            disabled={busy}
            onChange={(event) => update({ types: { ...(settings.types || {}), clientWorkout: event.target.checked } })}
          />
        </label>
      )}
    </section>
  )
}
