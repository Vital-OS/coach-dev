// fitness-dev liefert, was plan-dev nicht selbst hält (Overlay in modules/plan/vite-fitness-overlay.mjs).
// FITNESS_ROOT überschreibt die Nachbar-Suche (Coach pinnt fitness-app direkt; in der CI derselbe Pin).
const { existsSync } = require('node:fs')
const { resolve } = require('node:path')
function sharedFitnessRoot() {
  if (process.env.FITNESS_ROOT) return resolve(process.env.FITNESS_ROOT)
  const workspaceMember = resolve(__dirname, '..', 'fitness-app')
  if (existsSync(resolve(workspaceMember, 'src'))) return workspaceMember
  for (const parent of ['..', '../..', '../../..']) {
    for (const name of ['fitness-app', 'fitness-dev']) {
      const candidate = resolve(__dirname, '..', parent, name)
      if (existsSync(resolve(candidate, 'src'))) return candidate
    }
  }
  throw new Error('fitness-app nicht gefunden. FITNESS_ROOT setzen oder den Coach Workspace installieren.')
}
module.exports = { sharedFitnessRoot }
