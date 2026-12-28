// COACHDECK_DIR=/path/to/coachdeck-proto ATHLETENPORTAL_DIR=/path/to/athletenportal \
// node --test scripts/tests/coachdeck-portal.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const deck = process.env.COACHDECK_DIR
const portal = process.env.ATHLETENPORTAL_DIR
test('CoachDeck and the portal use one conversation task and one completion', {
  skip: !deck || !portal ? 'Set COACHDECK_DIR and ATHLETENPORTAL_DIR to run the cross-repository test' : false,
}, async (t) => {
  const { openTasks } = await import(pathToFileURL(resolve(portal, 'athleteData.js')))
  const { portalTasks } = await import(pathToFileURL(resolve(deck, 'lib/portalTasks.ts')))
  const makeToken = (project, exp = Date.now() / 1000 + 300) =>
    'test.' +
    Buffer.from(
      JSON.stringify({
        sub: 'coach',
        aud: project,
        iss: 'https://securetoken.google.com/' + project,
        exp,
      }),
    ).toString('base64url') +
    '.test'
  assert.throws(() => portalTasks('athlete', makeToken('vitalos-prod')))
  assert.throws(() => portalTasks('athlete', makeToken('fitness-aos', 1)))
  const token = makeToken('fitness-aos')
  const tasks = portalTasks('athlete', token)
  const rows = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const body = JSON.parse(opts.body)
    if (body.writes) {
      const { update, currentDocument } = body.writes[0]
      assert.match(update.name, /coachConversations\/athlete\/messages\/one$/)
      assert.equal(currentDocument.exists, false)
      rows.push({ document: { ...update, fields: { ...update.fields, createdAt: { timestampValue: '2026-01-01' } } } })
      return Response.json({})
    }
    assert.ok(url.endsWith('/coachConversations/athlete:runQuery'))
    return Response.json(rows)
  })
  await tasks.send('Spaziergang', 'one')
  const { fields } = rows[0].document
  const assignment = { id: 'one', senderRole: fields.senderRole.stringValue, body: fields.body.stringValue }
  assert.deepEqual(openTasks([assignment]), [assignment])
  assert.equal((await tasks.list())[0].done, false)
  const reply = { senderRole: 'client', body: 'Erledigt · one · Spaziergang' }
  rows.push({
    document: {
      name: 'done_one',
      fields: {
        senderRole: { stringValue: reply.senderRole },
        body: { stringValue: reply.body },
        createdAt: { timestampValue: '2026-01-02' },
      },
    },
  })
  assert.deepEqual(openTasks([assignment, reply]), [])
  assert.equal((await tasks.list())[0].done, true)
})
