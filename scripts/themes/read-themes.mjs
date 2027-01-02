// Liest die Theme-CSS-Dateien der Coach-App (src/app/src/styles/themes/*.css).
// Gemeinsam genutzt vom Theme-Wächter (src/app/src/shell/themes.test.mjs) und
// vom Referenz-Generator (scripts/themes/theme-reference.mjs).
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const APP_SRC = join(root, 'src', 'app', 'src')
export const THEME_DIR = join(APP_SRC, 'styles', 'themes')
export const REFERENCE_FILE = join(THEME_DIR, 'theme-reference.json')

// Pflicht-Variablen, die jedes Theme setzen muss.
export const REQUIRED_VARS = [
  '--bg',
  '--bg2',
  '--panel',
  '--card',
  '--card-hover',
  '--line',
  '--ink',
  '--muted',
  '--dim',
  '--accent',
  '--accent-glow',
  '--green',
  '--red',
  '--orange',
  '--glass',
  '--glass-border',
]

/** Alle Theme-Dateien: { id, file, blocks: [selector-ids], vars: {name: value} } */
export function readThemeFiles() {
  return readdirSync(THEME_DIR)
    .filter((f) => f.endsWith('.css'))
    .sort()
    .map((file) => {
      const css = readFileSync(join(THEME_DIR, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      const blocks = [...css.matchAll(/\[data-theme="([^"]+)"\]\s*\{([^}]*)\}/g)]
      const vars = {}
      for (const [, , body] of blocks) {
        for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
          vars[name] = value.trim().toLowerCase().replace(/\s+/g, ' ')
        }
      }
      return { id: file.replace(/\.css$/, ''), file, blocks: blocks.map((b) => b[1]), vars }
    })
}

export function readReference() {
  return JSON.parse(readFileSync(REFERENCE_FILE, 'utf8'))
}
