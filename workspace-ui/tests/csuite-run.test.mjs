import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadEngines, startRun, waitRun, statusText, RunError } from '../src/csuite-run.js'

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body })
const api = 'https://tailnet.example:8443'

test('only engines that are available on the laptop are offered', async () => {
  const fetchImpl = async (url) => {
    assert.equal(url, `${api}/api/csuite/engines`)
    return reply(200, {
      engines: [
        { id: 'claude', available: true },
        { id: 'codex', available: false },
        { id: 'gemini', available: true },
      ],
    })
  }
  assert.deepEqual(await loadEngines({ fetchImpl, api }), ['claude', 'gemini'])
})

test('a run is started without any token and with only role, engine and message', async () => {
  let seen
  const fetchImpl = async (url, options) => {
    seen = { url, options }
    return reply(202, { id: 'run-1', status: 'queued' })
  }
  const run = await startRun({ fetchImpl, api, workspaceId: 'coo', engine: 'claude', message: '  Agenda  ' })
  assert.equal(run.id, 'run-1')
  assert.equal(seen.url, `${api}/api/csuite/runs`)
  assert.equal(seen.options.method, 'POST')
  assert.equal(seen.options.headers.authorization, undefined)
  assert.deepEqual(JSON.parse(seen.options.body), { workspaceId: 'coo', engine: 'claude', message: 'Agenda' })
})

test('an empty message is rejected before any request', () => {
  assert.throws(
    () =>
      startRun({ fetchImpl: () => assert.fail('no request'), workspaceId: 'coo', engine: 'claude', message: '   ' }),
    RunError,
  )
})

test('polling stops at the finished draft and reports every step', async () => {
  const states = ['queued', 'running', 'pending_approval']
  const seen = []
  const fetchImpl = async () => reply(200, { id: 'run-1', status: states.shift(), preview: 'Entwurf' })
  const run = await waitRun('run-1', {
    fetchImpl,
    api,
    sleep: async () => {},
    onUpdate: (item) => seen.push(item.status),
  })
  assert.equal(run.preview, 'Entwurf')
  assert.deepEqual(seen, ['queued', 'running', 'pending_approval'])
})

test('a failed run is returned with its error text', async () => {
  const fetchImpl = async () => reply(200, { id: 'run-2', status: 'failed', error: 'Engine nicht erreichbar' })
  const run = await waitRun('run-2', { fetchImpl, api, sleep: async () => {} })
  assert.equal(statusText(run), 'Fehlgeschlagen. Engine nicht erreichbar')
})

test('an unreachable laptop and refused access give readable messages', async () => {
  await assert.rejects(
    loadEngines({
      fetchImpl: async () => {
        throw new TypeError('Failed to fetch')
      },
      api,
    }),
    /Tailscale/,
  )
  await assert.rejects(
    startRun({
      fetchImpl: async () => reply(403, { detail: 'Nicht über Funnel verfügbar.' }),
      api,
      workspaceId: 'coo',
      engine: 'claude',
      message: 'x',
    }),
    /Funnel/,
  )
})

test('polling gives up after the timeout instead of waiting forever', async () => {
  const fetchImpl = async () => reply(200, { id: 'run-3', status: 'running' })
  await assert.rejects(waitRun('run-3', { fetchImpl, api, sleep: async () => {}, timeoutMs: -1 }), /zu lange/)
})
