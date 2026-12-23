import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../vercel-ignore.sh')
const watched = [
  'workspace-ui',
  'pnpm-workspace.yaml',
  'vercel.json',
  'scripts/prepare-workspace-cloud.mjs',
  'scripts/vercel-ignore.sh',
]

function git(cwd, args) {
  execFileSync('git', ['-c', 'user.email=vercel-ignore@example.com', '-c', 'user.name=vercel-ignore', ...args], {
    cwd,
    stdio: 'pipe',
  })
}

function statusOf(command, args, options) {
  try {
    execFileSync(command, args, { ...options, stdio: 'pipe' })
    return 0
  } catch (error) {
    return error.status
  }
}

function runIgnore(cwd, previous) {
  const env = { ...process.env }
  if (previous === undefined) delete env.VERCEL_GIT_PREVIOUS_SHA
  else env.VERCEL_GIT_PREVIOUS_SHA = previous
  return statusOf('sh', [script], { cwd, env })
}

function writeWatched(cwd, marker) {
  mkdirSync(path.join(cwd, 'workspace-ui'), { recursive: true })
  mkdirSync(path.join(cwd, 'scripts'), { recursive: true })
  writeFileSync(path.join(cwd, 'workspace-ui', 'marker.txt'), marker)
  writeFileSync(path.join(cwd, 'vercel.json'), '{}\n')
  writeFileSync(path.join(cwd, 'scripts', 'prepare-workspace-cloud.mjs'), `// ${marker}\n`)
  writeFileSync(path.join(cwd, 'scripts', 'vercel-ignore.sh'), '# placeholder\n')
}

function commitAll(cwd, message) {
  git(cwd, ['add', '.'])
  git(cwd, ['commit', '-m', message])
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim()
}

function fixture() {
  const cwd = mkdtempSync(path.join(tmpdir(), 'vercel-ignore-'))
  git(cwd, ['init', '-b', 'master'])
  writeWatched(cwd, 'base')
  const base = commitAll(cwd, 'base')
  writeFileSync(path.join(cwd, 'README.md'), 'unrelated\n')
  const head = commitAll(cwd, 'unrelated')
  return { cwd, base, head }
}

test('ignore command exits only 0 or 1', () => {
  const { cwd, base } = fixture()
  try {
    assert.equal(runIgnore(cwd, '5ed2c571fba6471176918a45a995881fec210094'), 1)
    assert.equal(runIgnore(cwd, undefined), 1)
    assert.equal(runIgnore(cwd, ''), 1)
    assert.equal(runIgnore(cwd, base), 0)

    writeFileSync(path.join(cwd, 'workspace-ui', 'marker.txt'), 'changed\n')
    git(cwd, ['add', 'workspace-ui/marker.txt'])
    git(cwd, ['commit', '-m', 'watched path'])
    assert.equal(runIgnore(cwd, base), 1)

    const blob = execFileSync('git', ['hash-object', '-w', 'README.md'], { cwd, encoding: 'utf8' }).trim()
    assert.equal(runIgnore(cwd, blob), 1)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('shallow clone: missing previous SHA builds, unchanged paths skip', () => {
  const { cwd, base } = fixture()
  const shallow = mkdtempSync(path.join(tmpdir(), 'vercel-ignore-shallow-'))
  try {
    execFileSync('git', ['clone', '--depth', '1', `file://${cwd}`, shallow], { stdio: 'pipe' })
    const old = statusOf('git', ['diff', '--quiet', base, 'HEAD', '--', ...watched], { cwd: shallow })
    assert.equal(old, 128)
    assert.equal(runIgnore(shallow, base), 1)

    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: shallow, encoding: 'utf8' }).trim()
    assert.equal(runIgnore(shallow, head), 0)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
    rmSync(shallow, { recursive: true, force: true })
  }
})
