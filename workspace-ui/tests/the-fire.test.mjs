import { test } from 'node:test'
import assert from 'node:assert/strict'
import { supabase } from '../src/lib/supabase/client.js'
import { DEFAULT_FIRE_DAYS, listFireBlueprints, sanitizeFireDays, saveFireBlueprint } from '../src/lib/supabase/the-fire.js'

function stubRpc(calls, result = { data: [], error: null }) {
  const original = supabase.rpc
  supabase.rpc = (name, args) => {
    calls.push([name, args])
    return Promise.resolve(result)
  }
  return () => {
    supabase.rpc = original
  }
}

test('listFireBlueprints ruft die dedizierte THE-FIRE-RPC auf', async () => {
  const calls = []
  const restore = stubRpc(calls)
  try {
    await listFireBlueprints()
    assert.deepEqual(calls, [['the_fire_4x4_list_blueprints', undefined]])
  } finally {
    restore()
  }
})

test('saveFireBlueprint trimmt den Empfänger und sanitiert die 4x4-Struktur', async () => {
  const calls = []
  const restore = stubRpc(calls, { data: [{ recipient: 'klient@example.com', enabled: false }], error: null })
  try {
    await saveFireBlueprint(
      ' klient@example.com ',
      [
        {
          focus: ' Brust & Core ',
          exercises: [
            { name: 'Bankdrücken', dose: ' 4x8 ', note: '' },
            { name: '   ', dose: '', note: '' },
          ],
        },
        { focus: 'Rücken & Core', exercises: [] },
        { focus: 'Beine & Core', exercises: [] },
        { focus: 'Schultern & Core', exercises: [] },
      ],
      false,
    )
    const [name, args] = calls[0]
    assert.equal(name, 'the_fire_4x4_set_blueprint')
    assert.equal(args.p_recipient, 'klient@example.com')
    assert.equal(args.p_enabled, false)
    assert.deepEqual(args.p_days, [
      { focus: 'Brust & Core', exercises: [{ name: 'Bankdrücken', dose: '4x8', note: '' }] },
      { focus: 'Rücken & Core', exercises: [] },
      { focus: 'Beine & Core', exercises: [] },
      { focus: 'Schultern & Core', exercises: [] },
    ])
  } finally {
    restore()
  }
})

test('sanitizeFireDays lehnt falsche Struktur ab', () => {
  assert.throws(() => sanitizeFireDays(DEFAULT_FIRE_DAYS.slice(0, 3)), /4 Schwerpunkte/)
  assert.throws(
    () => sanitizeFireDays([{ focus: '', exercises: [] }, ...DEFAULT_FIRE_DAYS.slice(1)]),
    /Schwerpunkt/,
  )
})
