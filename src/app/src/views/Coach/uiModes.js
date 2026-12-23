// Zentrale UI-Mode-Config (Wrapper-Prinzip, Owner-Wunsch 2026-12-12):
// Sichtbarkeit liegt hier als reine Daten — der Shell-Wrapper rendert danach.
// NICHT hartkodiert in Komponenten ausblenden. Zur Laufzeit anpassbar: Config
// editieren genügt. Neue Modi = weiterer Eintrag hier.
//
// Felder pro Mode:
//   label    — Anzeige im Toggle
//   nav      — null = alle Nav-Items; sonst Array der sichtbaren Nav-Item-IDs
//   sidebar  — false = Sidebar wird nicht gerendert (Zen)
//   compact  — kompakte Darstellung (z. B. Header ohne Subtitle)
export const UI_MODES = {
  standard: { label: 'Standard', nav: null, sidebar: true, compact: false },
  zen: { label: 'Zen', nav: ['dashboard', 'clients'], sidebar: false, compact: true },
}

export const DEFAULT_UI_MODE = 'standard'

export function resolveUiMode(mode) {
  return UI_MODES[mode] || UI_MODES[DEFAULT_UI_MODE]
}

// Nav-Items des aktiven Modus — einzige Stelle, die die Config anwendet.
export function visibleNavItems(navItems, mode) {
  const cfg = resolveUiMode(mode)
  if (!cfg.nav) return navItems
  return navItems.filter((item) => cfg.nav.includes(item.id))
}
