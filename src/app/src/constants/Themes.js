// Theme-Liste lebt nur noch in shell/themes.js (eine Quelle, siehe Theme-Wächter
// tests: lib/themes.test.mjs). Hier nur weitergereicht für bestehende Importe.
export { DARK_THEMES, LIGHT_THEMES, THEMES } from '../shell/themes.js'

export const VALID_TABS = new Set(['dash', 'session', 'review', 'learn', 'settings', 'coach', 'gate'])
