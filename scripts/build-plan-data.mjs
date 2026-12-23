#!/usr/bin/env node
// Plan-Übungsdaten generieren: führt plan/scripts/exercise-data.mjs im Plan-Checkout aus.
// Quelle: direktes Plan-Gitlink im Coach Workspace, mit Legacy-Fallbacks für lokale Checkouts.
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const planRoot =
  ['src/modules/plan', 'plan-app', 'plan-dev'].map((n) => join(repoRoot, n)).find(existsSync) ||
  join(repoRoot, '..', 'plan-dev')
const script = join(planRoot, 'scripts/exercise-data.mjs')
if (!existsSync(script)) {
  console.error(`build-plan-data: ${script} fehlt (Plan-Checkout nicht gefunden).`)
  process.exit(1)
}
process.exit(spawnSync(process.execPath, [script], { stdio: 'inherit' }).status ?? 1)
