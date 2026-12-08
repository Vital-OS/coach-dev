// Sync-Layer gegen coach-api (/api/buchhaltung). IndexedDB bleibt Source of
// Truth fürs sofortige UI (offline-first) — jeder Write wird zusätzlich
// fire-and-forget ans Backend geschickt.

const API_BASE = resolveApiBase()

function resolveApiBase() {
  // Same-origin auf coach-api (:9150 lokal, :8443 Tailnet). Früher:
  // /buchhaltung-api/… gegen Workspace-VitalOS :8000 — jetzt gebündelt.
  return `${window.location.origin}/api/buchhaltung`
}

async function pushTransaction(t) {
  const res = await fetch(`${API_BASE}/transactions/${t.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: t.id, date: t.date, type: t.type, amount: t.amount,
      category: t.category, note: t.note, account: t.account,
    }),
  })
  if (!res.ok) throw new Error(`push failed: ${res.status}`)
  return res.json()
}

function isJsonSuccess(res) {
  return res.ok && (res.headers.get('content-type') || '').includes('application/json')
}

export async function syncTransaction(t) {
  try {
    await pushTransaction(t)
    return true
  } catch {
    return false
  }
}

export async function pullTransactions(db) {
  try {
    const res = await fetch(`${API_BASE}/transactions`)
    if (!res.ok) return
    const remote = await res.json()
    for (const t of remote) {
      await db.upsertFromServer({
        id: t.id, date: t.date, type: t.type, amount: t.amount,
        category: t.category, note: t.note, account: t.account,
        createdAt: t.created_at,
      })
    }
  } catch {
    // offline oder Backend nicht erreichbar — lokaler Stand bleibt gültig
  }
}

export async function syncDeleteTransaction(id) {
  try {
    const res = await fetch(`${API_BASE}/transactions/${id}`, { method: 'DELETE' })
    return isJsonSuccess(res)
  } catch {
    return false
  }
}

// ── Foto-Komprimierung + Upload ───────────────────────────────────────────────

function compressImage(file, maxDim = 1600, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      let { width, height } = img
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height)
        width = Math.round(width * scale)
        height = Math.round(height * scale)
      }
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d').drawImage(img, 0, 0, width, height)
      canvas.toBlob(blob => {
        URL.revokeObjectURL(img.src)
        blob ? resolve(blob) : reject(new Error('toBlob failed'))
      }, 'image/jpeg', quality)
    }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}

export async function syncReceipt(receiptId, txId, fileOrBlob) {
  try {
    const compressed = await compressImage(fileOrBlob)
    const res = await fetch(`${API_BASE}/receipts/${receiptId}?tx_id=${encodeURIComponent(txId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: compressed,
    })
    return isJsonSuccess(res)
  } catch {
    return false
  }
}

export async function syncDeleteReceipt(id) {
  try {
    const res = await fetch(`${API_BASE}/receipts/${id}`, { method: 'DELETE' })
    return isJsonSuccess(res)
  } catch {
    return false
  }
}

export async function retrySync(db) {
  if (!navigator.onLine) return
  const unsyncedTx = await db.getUnsyncedTransactions()
  for (const t of unsyncedTx) {
    if (await syncTransaction(t)) await db.markTransactionSynced(t.id)
  }
  const unsyncedReceipts = await db.getUnsyncedReceipts()
  for (const r of unsyncedReceipts) {
    if (await syncReceipt(r.id, r.txId, r.blob)) await db.markReceiptSynced(r.id)
  }
}
