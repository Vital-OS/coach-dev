#!/usr/bin/env node
// Schreibt die festgeschriebenen Theme-Farben (theme-reference.json) aus den
// aktuellen CSS-Dateien neu. NUR nach einer bewussten Farbänderung ausführen:
//   node scripts/themes/theme-reference.mjs --write
// Ohne --write zeigt es nur die Abweichungen. Quellenangaben ("source") bleiben erhalten.
import { writeFileSync } from 'node:fs'
import { readThemeFiles, readReference, REFERENCE_FILE } from './read-themes.mjs'

const write = process.argv.includes('--write')
let old = { themes: {} }
try {
  old = readReference()
} catch {}

const themes = {}
let diffs = 0
for (const t of readThemeFiles()) {
  const prev = old.themes?.[t.id]
  themes[t.id] = { ...(prev?.source ? { source: prev.source } : {}), vars: t.vars }
  for (const [k, v] of Object.entries(t.vars)) {
    if (prev?.vars?.[k] !== v) {
      diffs++
      console.log(`${t.id} ${k}: ${prev?.vars?.[k] ?? '(neu)'} -> ${v}`)
    }
  }
}
for (const id of Object.keys(old.themes || {})) {
  if (!themes[id]) {
    diffs++
    console.log(`${id}: ENTFERNT`)
  }
}
if (write) {
  writeFileSync(
    REFERENCE_FILE,
    JSON.stringify(
      {
        _note:
          'Festgeschriebene Theme-Farben. Geprüft von src/app/src/shell/themes.test.mjs. Nur bewusst ändern: node scripts/themes/theme-reference.mjs --write',
        themes,
      },
      null,
      2,
    ) + '\n',
  )
  console.log(`theme-reference.json geschrieben (${diffs} Änderungen).`)
} else {
  console.log(diffs ? `${diffs} Abweichungen (mit --write übernehmen).` : 'Keine Abweichungen.')
}
