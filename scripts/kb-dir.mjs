// Eine Stelle, die die Fitness-KB (nimmsel23/fitness) auflöst. CI setzt FITNESS_KB_DIR.
// Lokal gilt der erste Kandidat, der wirklich Übungen enthält; leere Gitlink-Ordner zählen nicht.
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
import { homedir } from 'node:os'

// Die KB ist das Repo Vital-OS/fitness, eingehängt als Gitlink modules/kb (lokal Link auf den zentralen Checkout); die CI setzt FITNESS_KB_DIR.
export const KB_CANDIDATES = [
  process.env.FITNESS_KB_DIR,
  join(REPO_ROOT, 'modules/kb'),
  join(homedir(), '.local/backend/fitness/catalog/kb'),
  join(REPO_ROOT, 'backend/backend/fitness/catalog/kb'),
  join(REPO_ROOT, 'backend/fitness/catalog/kb'),
  join(REPO_ROOT, '..', 'backend/fitness/catalog/kb'),
  join(REPO_ROOT, 'fitness/catalog/kb'),
].filter(Boolean)

export function kbDir() {
  const dir = KB_CANDIDATES.find((c) => existsSync(join(c, 'exercises')))
  if (!dir) throw new Error(`Fitness-KB nicht gefunden (kein exercises/). Gesucht:\n  ${KB_CANDIDATES.join('\n  ')}`)
  return dir
}
