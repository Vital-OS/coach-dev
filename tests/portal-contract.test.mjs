import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { stripTypeScriptTypes } from 'node:module'

const read = (file) => readFileSync(file, 'utf8')
const path = 'coachConversations/athlete/messages'
const timestamp = () => '2026-12-23T12:00:00Z'
const keys = ['body', 'createdAt', 'plan', 'senderRole', 'senderUid']
const sdk = {
  db: {},
  doc: (_, ...parts) => parts.join('/'),
  serverTimestamp: timestamp,
}

test('Coach SDK: isolated recipient, immutable message shape and plan reference', async () => {
  const source = read('src/app/src/lib/db/firestore/communication.js')
  const rows = []
  const send = runInNewContext(source.slice(source.indexOf('const root =')).replaceAll('export ', '') + '\nsendClientMessage', {
    ...sdk, getUid: () => 'coach', collection: sdk.doc,
    doc: (target) => ({ target, id: 'one' }),
    setDoc: (ref, data) => rows.push({ ref, data }),
  })
  const plan = { id: 'base', version: 2, name: 'Kraft' }
  await send('athlete', 'Aufgabe · Rudern', plan)
  assert.equal(rows[0].ref.target, path)
  assert.deepEqual(Object.keys(rows[0].data).sort(), keys)
  assert.deepEqual({ ...rows[0].data }, { senderUid: 'coach', senderRole: 'coach', body: 'Aufgabe · Rudern', plan, createdAt: timestamp() })
  await assert.rejects(send('wrong/path', 'text'))
  await assert.rejects(send('athlete', ' '.repeat(2)))
  await assert.rejects(send('athlete', 'a'.repeat(4001)))
  assert.equal(rows.length, 1)
})

test('Coach rules fragment keeps conversation writes append-only', () => {
  const rules = read('firestore.rules.part').split('match /messages/{messageId}')[1].split('match /readStates')[0]
  for (const clause of ['senderUid == request.auth.uid', "senderRole == 'coach' && isCoach()", "senderRole == 'client' && owner(uid)", 'createdAt == request.time', 'allow update, delete: if false']) {
    assert.ok(rules.includes(clause), clause)
  }
})

const deck = process.env.COACHDECK_DIR
const portal = process.env.ATHLETENPORTAL_DIR
if (!!deck !== !!portal) throw Error('Set both COACHDECK_DIR and ATHLETENPORTAL_DIR')
const integration = { skip: !deck && 'requires both external source trees' }
const claims = { sub: 'coach', aud: 'fitness-aos', iss: 'https://securetoken.google.com/fitness-aos', exp: Math.floor(Date.now() / 1000) + 3600 }
const token = (data) => 'test.' + Buffer.from(JSON.stringify(data)).toString('base64url') + '.test'
const load = (source, name, globals = {}) => runInNewContext(source.replaceAll('export ', '') + '\n' + name, globals)

test('Bridge rejects changed workspace, project and ended session', integration, async () => {
  const create = load(read(resolve(deck, 'lib/portal-access.mjs')), 'createPortalAccess')
  const account = { uid: 'coach', getIdTokenResult: async () => ({ claims, token: token(claims) }) }
  const auth = { currentUser: account, app: { options: { projectId: 'fitness-aos' } } }
  const binding = { slug: 'a', uid: 'athlete', session: 's', role: 'coach' }
  const access = create(auth, 's', async () => binding)
  assert.equal(await access.authorize('a', 'athlete'), token(claims))
  for (const field of Object.keys(binding)) {
    const saved = binding[field]
    binding[field] = 'changed'
    await assert.rejects(access.authorize('a', 'athlete'))
    binding[field] = saved
  }
  assert.throws(() => create({ ...auth, app: { options: { projectId: 'vitalos-prod' } } }, 's', async () => binding))
  const pending = access.authorize('a', 'athlete')
  access.close()
  await assert.rejects(pending)
})

test('CoachDeck REST → portal task action → CoachDeck status', integration, async () => {
  const data = read(resolve(portal, 'athleteData.js'))
  const openTasks = load(data.slice(data.indexOf('export function openTasks')), 'openTasks')
  const ui = read(resolve(portal, 'athlete.js'))
  const start = ui.indexOf("if (a.startsWith('task'))")
  assert.ok(start >= 0)
  const action = ui.slice(start, ui.indexOf("\n  if (", start + 1))
  const rows = []
  const base = 'projects/fitness-aos/databases/(default)/documents'
  const fetch = async (url, opts) => {
    assert.equal(opts.headers.Authorization, 'Bearer ' + token(claims))
    const payload = JSON.parse(opts.body)
    const endpoint = 'https://firestore.googleapis.com/v1/' + base
    if (payload.writes) {
      assert.equal(url, endpoint + ':commit')
      const [write] = payload.writes
      assert.equal(write.currentDocument.exists, false)
      assert.equal(write.update.name, base + '/' + path + '/one')
      assert.equal(write.updateTransforms[0].fieldPath, 'createdAt')
      assert.equal(write.updateTransforms[0].setToServerValue, 'REQUEST_TIME')
      const fields = write.update.fields
      assert.equal(fields.senderUid.stringValue, 'coach')
      assert.equal(fields.senderRole.stringValue, 'coach')
      assert.equal(fields.body.stringValue, 'Aufgabe · 10 Minuten gehen')
      assert.equal(fields.plan.nullValue, null)
      fields.createdAt = { timestampValue: timestamp() }
      assert.deepEqual(Object.keys(fields).sort(), keys)
      rows.push({ document: write.update })
      return Response.json({})
    }
    assert.equal(url, endpoint + '/coachConversations/athlete:runQuery')
    const q = payload.structuredQuery
    assert.equal(q.from[0].collectionId, 'messages')
    const [lo, hi] = q.where.compositeFilter.filters.map(f => f.fieldFilter.value.stringValue)
    return Response.json(rows.filter(({document:d}) => {
      const body = d.fields.body.stringValue
      return body >= lo && body < hi
    }))
  }
  const create = load(stripTypeScriptTypes(read(resolve(deck, 'lib/portalTasks.ts'))), 'portalTasks', { fetch, atob })
  for (const invalid of [{ aud: 'vitalos-prod' }, { exp: 1 }]) assert.throws(() => create('athlete', token({ ...claims, ...invalid })))
  assert.throws(() => create('a/b', token(claims)))
  const api = create('athlete', token(claims))
  await assert.rejects(api.send(' ', 'one'))
  await assert.rejects(api.send('a'.repeat(3601), 'one'))
  await api.send('10 Minuten gehen', 'one')
  assert.equal((await api.list())[0].done, false)
  const fields = rows[0].document.fields
  const task = { id: 'one', body: fields.body.stringValue, senderRole: fields.senderRole.stringValue }
  let confirm
  runInNewContext('(()=>{' + action + '})()', {
    ...sdk, a: 'taskone', openTasks, messages: [task], uid: 'athlete', esc: String,
    modal: (_, __, submit) => { confirm = submit },
    setDoc: (name, value) => {
      assert.equal(name, path + '/done_one')
      assert.equal(value.senderUid, 'athlete')
      assert.equal(value.senderRole, 'client')
      assert.equal(value.body, 'Erledigt · one · 10 Minuten gehen')
      assert.deepEqual(Object.keys(value).sort(), keys)
      const reply = { ...value, id: 'done_one' }
      assert.equal(openTasks([task, { ...reply, pending: true }]).length, 1)
      assert.equal(openTasks([task, reply]).length, 0)
      rows.push({ document: { name: base + '/' + name, fields: {
        body: { stringValue: value.body }, senderRole: { stringValue: value.senderRole }, createdAt: { timestampValue: value.createdAt }
      } } })
    },
  })
  assert.equal(rows.length, 1)
  await confirm()
  assert.equal((await api.list())[0].done, true)
  rows[1].document.name = base + '/' + path + '/unrelated'
  assert.equal((await api.list())[0].done, false)
})
