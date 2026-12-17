import { onMessage } from 'firebase/messaging'
import { getMessagingIfSupported } from '../firebase.js'

const COACH_PUSH_TYPES = new Set(['clientWorkout', 'inboxRequest', 'clientMessage'])

// Data-Messages im offenen Tab zeigt der Service Worker nicht von selbst.
// Dieselbe Registrierung wie beim Aktivieren (/fitness-push/) übernimmt die Anzeige.
export function watchCoachForegroundPush() {
  let disposed = false
  let unsubscribe = () => {}
  getMessagingIfSupported()
    .then((messaging) => {
      if (!messaging || disposed) return
      unsubscribe = onMessage(messaging, (payload) => {
        const data = payload?.data || {}
        if (data.app !== 'fitness' || !COACH_PUSH_TYPES.has(data.type)) return
        const pending = navigator.serviceWorker?.getRegistration('/fitness-push/')
        pending
          ?.then((registration) => {
            registration?.active?.postMessage({ kind: 'show-push', payload: data })
          })
          .catch(() => {})
      })
    })
    .catch(() => {})
  return () => {
    disposed = true
    unsubscribe()
  }
}
