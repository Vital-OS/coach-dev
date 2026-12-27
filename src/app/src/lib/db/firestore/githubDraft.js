/**
 * Coach-App ⇄ Übungs-Inbox auf GitHub, ohne GitHub zu öffnen.
 * Die Cloud Function `coachInboxGithub` (nur Coach, Token als Secret) liest/schreibt
 * `inbox/*.yml` und kommentiert Befehle (/approve, /reenrich, /reject …) ins Issue;
 * der Inbox-Bot in der Cloud führt sie aus. Kein Laptop-Worker nötig.
 */
import { functionsInstance, httpsCallable } from '../../../firebase.js'

const call = httpsCallable(functionsInstance, 'coachInboxGithub')

async function run(payload) {
  const res = await call(payload)
  return res.data
}

/** { issue, path } wenn der Eintrag ein Issue und eine Draft-Datei hat, sonst null. */
export function githubTarget(item) {
  const issue = Number(item?.issue_number)
  const path = item?.inbox_files?.[0]
  return Number.isInteger(issue) && issue > 0 && typeof path === 'string' && path.startsWith('inbox/')
    ? { issue, path }
    : null
}

export const readGithubDraft = (path) => run({ action: 'read', path })

export const writeGithubDraft = ({ path, content, sha, message }) =>
  run({ action: 'write', path, content, sha, message })

/** Befehl an den Inbox-Bot: approve | reenrich | reject | name | unlink | link */
export async function githubCommand(item, command, text = '') {
  const target = githubTarget(item)
  if (!target) throw new Error('github_target_missing')
  await run({ action: 'command', issue: target.issue, command, text })
  return { ok: true, via: 'github', command }
}
