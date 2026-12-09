// IndexedDB-Layer: Transaktionen + Rechnungsfotos (als Blob), komplett
// offline-fähig. Kein Server-Roundtrip nötig — das ist der ganze Punkt
// der PWA hier.

const DB_NAME = 'buchhaltung'
const DB_VERSION = 1

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('transactions')) {
        const store = db.createObjectStore('transactions', { keyPath: 'id' })
        store.createIndex('date', 'date')
      }
      if (!db.objectStoreNames.contains('receipts')) {
        // receipts: { id, txId, blob, mime, createdAt }
        const store = db.createObjectStore('receipts', { keyPath: 'id' })
        store.createIndex('txId', 'txId')
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

let dbPromise = null
function db() {
  if (!dbPromise) dbPromise = openDb()
  return dbPromise
}

function tx(storeName, mode) {
  return db().then(d => d.transaction(storeName, mode).objectStore(storeName))
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function localToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ── Transactions ─────────────────────────────────────────────────────────────

export async function getTransactions() {
  const store = await tx('transactions', 'readonly')
  const all = await wrap(store.getAll())
  return all.sort((a, b) => b.date.localeCompare(a.date))
}

export async function addTransaction({ date = localToday(), type, amount, category, note = '', account = 'assets:bank:geschaeftskonto' }) {
  const t = { id: uid(), date, type, amount: Number(amount), category, note, account, createdAt: new Date().toISOString(), synced: false }
  const store = await tx('transactions', 'readwrite')
  await wrap(store.put(t))
  return t
}

export async function updateTransaction(id, patch) {
  const store = await tx('transactions', 'readwrite')
  const existing = await wrap(store.get(id))
  if (!existing) return
  const updated = { ...existing, ...patch, synced: false }
  if (patch.amount != null) updated.amount = Number(patch.amount)
  await wrap(store.put(updated))
  return updated
}

// Vom Sync-Layer aufgerufen, nachdem ein Push ans Backend erfolgreich war.
export async function markTransactionSynced(id) {
  const store = await tx('transactions', 'readwrite')
  const existing = await wrap(store.get(id))
  if (!existing) return
  await wrap(store.put({ ...existing, synced: true }))
}

export async function getUnsyncedTransactions() {
  return (await getTransactions()).filter(t => t.synced === false)
}

// Upsert eines vom Server gepullten Datensatzes — überschreibt nur, wenn
// lokal keine ungesyncte (neuere) Version wartet, damit ein Pull nie einen
// lokalen Offline-Edit überschreibt.
export async function upsertFromServer(t) {
  const store = await tx('transactions', 'readwrite')
  const existing = await wrap(store.get(t.id))
  if (existing && existing.synced === false) return
  await wrap(store.put({ ...t, synced: true }))
}

export async function deleteTransaction(id) {
  const store = await tx('transactions', 'readwrite')
  await wrap(store.delete(id))
  // Zugehörige Belege gleich mit entfernen
  const rstore = await tx('receipts', 'readwrite')
  const idx = rstore.index('txId')
  const receipts = await wrap(idx.getAll(id))
  for (const r of receipts) await wrap(rstore.delete(r.id))
}

// ── Receipts (Fotos) ─────────────────────────────────────────────────────────

export async function addReceipt(txId, blob) {
  const r = { id: uid(), txId, blob, mime: blob.type || 'image/jpeg', createdAt: new Date().toISOString(), synced: false }
  const store = await tx('receipts', 'readwrite')
  await wrap(store.put(r))
  return r
}

export async function markReceiptSynced(id) {
  const store = await tx('receipts', 'readwrite')
  const existing = await wrap(store.get(id))
  if (!existing) return
  await wrap(store.put({ ...existing, synced: true }))
}

export async function getUnsyncedReceipts() {
  const store = await tx('receipts', 'readonly')
  const all = await wrap(store.getAll())
  return all.filter(r => r.synced === false)
}

export async function getReceiptsForTx(txId) {
  const store = await tx('receipts', 'readonly')
  const idx = store.index('txId')
  return wrap(idx.getAll(txId))
}

export async function deleteReceipt(id) {
  const store = await tx('receipts', 'readwrite')
  await wrap(store.delete(id))
}

// ── Auswertung ───────────────────────────────────────────────────────────────

export async function getSummary({ from = null, to = null } = {}) {
  const list = (await getTransactions()).filter(t => (!from || t.date >= from) && (!to || t.date <= to))
  const income = list.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expense = list.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
  return { income, expense, saldo: income - expense, count: list.length }
}

export async function getByCategory({ from = null, to = null } = {}) {
  const list = (await getTransactions()).filter(t => (!from || t.date >= from) && (!to || t.date <= to))
  const map = {}
  for (const t of list) {
    const key = `${t.type}:${t.category}`
    map[key] = (map[key] || 0) + t.amount
  }
  return Object.entries(map)
    .map(([key, amount]) => {
      const [type, category] = key.split(':')
      return { type, category, amount }
    })
    .sort((a, b) => b.amount - a.amount)
}
