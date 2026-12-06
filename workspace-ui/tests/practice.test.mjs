import { test } from 'node:test'
import assert from 'node:assert/strict'
import { supabase } from '../src/lib/supabase/client.js'
import { saveDocument, addNote, importLegacyNote } from '../src/lib/supabase/practice.js'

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

test('legacy coaching notes use a stable path and preserve the dated source text', async () => {
  const original = supabase.from
  let inserted
  const chain = {
    insert(value) {
      inserted = value
      return this
    },
    select() {
      return this
    },
    async single() {
      return { data: inserted, error: null }
    },
  }
  supabase.from = (table) => {
    assert.equal(table, 'client_documents')
    return chain
  }
  try {
    await importLegacyNote('fixture', '2026-12-05', 'Vereinbarung: nächster Check-in')
    assert.equal(inserted.slug, 'fixture')
    assert.equal(inserted.kind, 'coaching_note')
    assert.equal(inserted.path, 'coaching-notes/legacy/2026-12-05.md')
    assert.equal(inserted.body, '## Gesprächsnotiz — 2026-12-05\n\nVereinbarung: nächster Check-in\n')
    assert.throws(() => importLegacyNote('fixture', 'invalid-date', 'Text'), /Datum/)
  } finally {
    supabase.from = original
  }
})
