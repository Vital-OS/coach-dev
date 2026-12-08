import { test } from 'node:test'
import assert from 'node:assert/strict'
import { excerptFromHtml, turnsForRequest, askHub } from '../src/hub-copilot.js'

const ENDPOINT = 'https://ideapad.tail7a15d6.ts.net:8443/api/copilot/chat'

test('the page excerpt drops scripts and stops at 6000 characters', () => {
  const text = excerptFromHtml(
    `<style>.x{color:red}</style><script>secret()</script><p>Hub &amp; Praxis</p>${'x'.repeat(7000)}`,
  )
  assert.equal(text.includes('secret'), false)
  assert.equal(text.includes('color:red'), false)
  assert.equal(text.startsWith('Hub & Praxis'), true)
  assert.equal(text.length, 6000)
})

test('status rows stay out of the next request', () => {
  assert.deepEqual(
    turnsForRequest([
      { role: 'user', text: 'a' },
      { role: 'assistant', kind: 'status', text: 'fehler' },
      { role: 'assistant', text: 'b' },
    ]),
    [
      { role: 'user', text: 'a' },
      { role: 'assistant', text: 'b' },
    ],
  )
})

test('the hub asks the tailnet copilot as page hub on vibe', async () => {
  let seen
  const fetchImpl = async (url, options) => {
    seen = { url, options }
    return { ok: true, status: 200, json: async () => ({ answer: 'Klar.' }) }
  }
  const answer = await askHub({ question: 'Lage?', context: 'Karten', history: [], engine: 'claude' }, fetchImpl)
  const body = JSON.parse(seen.options.body)
  assert.equal(answer, 'Klar.')
  assert.equal(seen.url, ENDPOINT)
  assert.equal(seen.options.method, 'POST')
  assert.equal(body.page, 'hub')
  assert.equal(body.engine, 'vibe')
  assert.equal(body.question, 'Lage?')
})

test('a missing route says to restart coach-api', async () => {
  const fetchImpl = async () => ({ ok: false, status: 404, json: async () => ({}) })
  await assert.rejects(askHub({ question: 'Lage?' }, fetchImpl), /neu starten/)
})
