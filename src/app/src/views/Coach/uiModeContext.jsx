import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { DEFAULT_UI_MODE, UI_MODES, resolveUiMode } from './uiModes.js'

const UiModeContext = createContext(null)
const STORAGE_KEY = 'coach:uiMode'

// Wrapper-Provider: hält den aktiven UI-Mode, persistiert ihn lokal.
// Anpassung läuft über UI_MODES (uiModes.js) — nicht über Code-Patches.
export function UiModeProvider({ children }) {
  const [mode, setMode] = useState(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      return UI_MODES[saved] ? saved : DEFAULT_UI_MODE
    } catch {
      return DEFAULT_UI_MODE
    }
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode)
    } catch {
      // localStorage nicht verfügbar — Mode bleibt Session-lokal
    }
  }, [mode])

  const value = useMemo(() => {
    const cfg = resolveUiMode(mode)
    return {
      mode,
      config: cfg,
      toggle: () => setMode((m) => (m === 'zen' ? 'standard' : 'zen')),
    }
  }, [mode])

  return <UiModeContext.Provider value={value}>{children}</UiModeContext.Provider>
}

export function useUiMode() {
  const ctx = useContext(UiModeContext)
  return ctx || { mode: DEFAULT_UI_MODE, config: resolveUiMode(DEFAULT_UI_MODE), toggle: () => {} }
}

// Toggle für den Header — reiner Config-Consumer, keine eigene Logik.
export function UiModeToggle() {
  const { mode, config, toggle } = useUiMode()
  const Icon = mode === 'zen' ? Sun : Moon
  return (
    <button
      type="button"
      onClick={toggle}
      title={`UI-Modus: ${config.label} (wechseln)`}
      aria-label={`UI-Modus wechseln (aktuell ${config.label})`}
      className="flex h-9 w-9 items-center justify-center rounded-xl border border-fit-line bg-white/5 text-fit-dim transition-colors hover:text-fit-accent"
    >
      <Icon size={16} />
    </button>
  )
}
