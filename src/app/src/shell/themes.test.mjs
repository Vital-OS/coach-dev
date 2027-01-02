// Theme-Wächter: verhindert, dass Themes beim Umbauen verloren gehen oder
// unbemerkt ihre Farben ändern. Läuft im CI-Check (test:coach:functional).
// Bewusste Farbänderung: node scripts/themes/theme-reference.mjs --write
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { APP_SRC, REQUIRED_VARS, readReference, readThemeFiles } from '../../../../scripts/themes/read-themes.mjs'
import { DARK_THEMES, LIGHT_THEMES, THEMES } from './themes.js'

const files = readThemeFiles()
const byId = Object.fromEntries(files.map((t) => [t.id, t]))
const listed = [...DARK_THEMES, ...LIGHT_THEMES]

test('jede Theme-Datei definiert genau ihr eigenes Theme', () => {
  for (const t of files) assert.deepEqual(t.blocks, [t.id], `${t.file}: erwartet genau [data-theme="${t.id}"]`)
})

test('Picker-Liste und CSS-Dateien decken sich', () => {
  assert.equal(new Set(listed).size, listed.length, 'Theme doppelt in DARK_THEMES/LIGHT_THEMES')
  for (const id of listed) assert.ok(byId[id], `${id} steht im Picker, aber styles/themes/${id}.css fehlt`)
  for (const t of files) assert.ok(listed.includes(t.id), `${t.file} existiert, fehlt aber im Picker (shell/themes.js)`)
  assert.deepEqual(Object.keys(THEMES).sort(), [...listed].sort(), 'THEMES-Metadaten passen nicht zur Picker-Liste')
})

test('styles.css bindet jedes Theme ein', () => {
  const css = readFileSync(join(APP_SRC, 'styles.css'), 'utf8')
  for (const t of files) assert.ok(css.includes(`./styles/themes/${t.file}`), `styles.css importiert ${t.file} nicht`)
})

test('Picker-Vorschau zeigt die echten Theme-Farben', () => {
  for (const id of listed) {
    assert.equal(THEMES[id].bg.toLowerCase(), byId[id].vars['--bg'], `${id}: Vorschau-bg ≠ --bg`)
    assert.equal(THEMES[id].accent.toLowerCase(), byId[id].vars['--accent'], `${id}: Vorschau-accent ≠ --accent`)
  }
})

test('jedes Theme setzt alle Pflicht-Variablen', () => {
  for (const t of files) for (const v of REQUIRED_VARS) assert.ok(t.vars[v], `${t.id}: ${v} fehlt`)
})

test('Farben entsprechen der Referenz (theme-reference.json)', () => {
  const ref = readReference().themes
  for (const id of Object.keys(ref)) assert.ok(byId[id], `Theme ${id} ist verschwunden (steht in theme-reference.json)`)
  for (const t of files) {
    assert.ok(ref[t.id], `${t.id} fehlt in theme-reference.json → node scripts/themes/theme-reference.mjs --write`)
    assert.deepEqual(
      t.vars,
      ref[t.id].vars,
      `${t.id}: Farben weichen von der Referenz ab${ref[t.id].source ? ` (Quelle: ${ref[t.id].source})` : ''}`,
    )
  }
})
