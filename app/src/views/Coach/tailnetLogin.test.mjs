import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchTailnetCustomToken, tailnetLoginAvailable } from './tailnetLogin.js'

const origin = 'https://coach.test:8443'
function response(body, status = 200, type = 'application/json') {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': type },
  })
}

test('button appears only when the endpoint confirms availability', async () => {
  let seen
  assert.equal(
    await tailnetLoginAvailable({
      origin,
      fetcher: async (url, options) => {
        seen = [url, options]
        return response({ available: true })
      },
    }),
    true,
  )
  assert.equal(seen[0], `${origin}/api/tailnet-login/status`)
  assert.equal(seen[1].cache, 'no-store')
  for (const reply of [
    response({}, 404),
    response({}, 403),
    response({ available: false }),
    response('<html>fallback</html>', 200, 'text/html'),
    response({}),
  ]) {
    assert.equal(await tailnetLoginAvailable({ origin, fetcher: async () => reply }), false)
  }
})

test('network failures and timeouts hide the button instead of throwing', async () => {
  assert.equal(
    await tailnetLoginAvailable({
      origin,
      fetcher: async () => {
        throw new TypeError('Failed to fetch')
      },
    }),
    false,
  )
})

test('token request is a POST without cache and rejects bad replies', async () => {
  let seen
  const token = await fetchTailnetCustomToken({
    origin,
    fetcher: async (url, options) => {
      seen = [url, options]
      return response({ token: 'abc' })
    },
  })
  assert.equal(token, 'abc')
  assert.equal(seen[0], `${origin}/api/tailnet-login/token`)
  assert.equal(seen[1].method, 'POST')
  assert.equal(seen[1].cache, 'no-store')
  for (const reply of [
    response({}, 403),
    response({}, 429),
    response({}),
    response({ token: '' }),
    response('x', 200, 'text/html'),
  ]) {
    await assert.rejects(fetchTailnetCustomToken({ origin, fetcher: async () => reply }))
  }
})
