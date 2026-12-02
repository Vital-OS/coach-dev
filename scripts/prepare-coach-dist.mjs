import './build-workspace-markdown.mjs'
// coach-shell.html -> index.html; coach.html remains the React app embedded by the shell.
// Splash, SW (coach-sw.js inkl. Precache der Assets), SW-Register und Manifest-Patch
// macht danach scripts/mini-app-shell (@vos/mini-app-shell, Konfig: mini-app.json).
import { copyFileSync, cpSync, existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const distDir = resolve('dist-coach')
const coachHtml = resolve(distDir, 'coach-shell.html')
const indexHtml = resolve(distDir, 'index.html')
const workspacesSrc = resolve('workspaces')
const workspacesDest = resolve(distDir, 'workspaces')

if (!existsSync(coachHtml)) {
  console.error('prepare-coach-dist: dist-coach/coach-shell.html missing')
  process.exit(1)
}

copyFileSync(coachHtml, indexHtml)
console.log('prepare-coach-dist: coach-shell.html -> index.html; React app bleibt unter coach.html')

// Legacy Fitness-SPA (v2.html) registered ./sw.js with scope "./". Keep a retiring
// worker at that URL so old installs replace themselves and unregister.
const retireSw = resolve('website/coach/retire-root-sw.js')
if (existsSync(retireSw)) {
  copyFileSync(retireSw, resolve(distDir, 'sw.js'))
  console.log('prepare-coach-dist: retire-root-sw.js -> sw.js (legacy scope cleanup)')
}

// C-Suite Git-Brain → Hosting-Pfad /workspaces/<role>/ (dashboard + prompt + skills).
if (existsSync(workspacesSrc)) {
  mkdirSync(distDir, { recursive: true })
  cpSync(workspacesSrc, workspacesDest, { recursive: true })
  console.log('prepare-coach-dist: workspaces/ → dist-coach/workspaces/')
}
