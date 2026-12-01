import { test } from 'node:test'
import assert from 'node:assert/strict'
import { supabase } from '../src/lib/supabase/client.js'
import { saveDocument, addNote } from '../src/lib/supabase/practice.js'

// Model PostgREST's conditional update: a stale editor gets zero rows.
test('document updates keep the original version and reject stale edits', async () => {
  const original = supabase.from
  const filters = []
  let result = [{ id: 7, updated_at: 'new-version' }]
  const chain = {
    update(patch) {
      assert.deepEqual(patch, { body: 'edited' })
      return this
    },
    eq(key, value) {
      filters.push([key, value])
      return this
    },
    async select() {
      return { data: result, error: null }
    },
  }
  supabase.from = (table) => {
    assert.equal(table, 'client_documents')
    return chain
  }
  try {
    const document = { id: 7, slug: 'fixture', updated_at: 'old-version' }
    assert.equal((await saveDocument(document, 'edited')).updated_at, 'new-version')
    assert.deepEqual(filters, [
      ['id', 7],
      ['slug', 'fixture'],
      ['updated_at', 'old-version'],
    ])
    result = []
    await assert.rejects(saveDocument(document, 'edited'), /nichts wurde überschrieben/)
  } finally {
    supabase.from = original
  }
})
test('blank notes cannot become cloud records', () => {
  assert.throws(() => addNote('fixture', '  '), /leer/)
})
