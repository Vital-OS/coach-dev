import * as db from './db.js'
import { INCOME_CATEGORIES, EXPENSE_CATEGORIES, categoryLabel, exportToHledger } from './categories.js'
import { syncTransaction, syncDeleteTransaction, syncReceipt, retrySync, pullTransactions } from './sync.js'

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {})
}

// Start: erst pullen (Buchungen, die z.B. am Desktop-Vue-Modul angelegt
// wurden), dann offene lokale Änderungen pushen. Bei jedem Reconnect
// dasselbe wiederholen (fire-and-forget, UI wartet nicht darauf).
async function syncCycle() {
  await pullTransactions(db)
  await retrySync(db)
  await render()
}
window.addEventListener('online', syncCycle)
syncCycle()

const $ = sel => document.querySelector(sel)

const fDate = $('#fDate'), fAmount = $('#fAmount'), fCategory = $('#fCategory'), fNote = $('#fNote')
const btnIncome = $('#btnIncome'), btnExpense = $('#btnExpense')
const monthFilter = $('#monthFilter'), showAll = $('#showAll')
let currentType = 'income'
let pendingPhotos = [] // File[] gesammelt vor dem Buchen

fDate.value = db.localToday()
monthFilter.value = db.localToday().slice(0, 7)

function fillCategories() {
  const list = currentType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  fCategory.innerHTML = list.map(c => `<option value="${c.key}">${c.label}</option>`).join('')
}
fillCategories()

btnIncome.addEventListener('click', () => {
  currentType = 'income'
  btnIncome.classList.add('active'); btnExpense.classList.remove('active')
  fillCategories()
})
btnExpense.addEventListener('click', () => {
  currentType = 'expense'
  btnExpense.classList.add('active'); btnIncome.classList.remove('active')
  fillCategories()
})

// ── Foto-Aufnahme ────────────────────────────────────────────────────────────

$('#btnPhoto').addEventListener('click', () => $('#fPhoto').click())
$('#fPhoto').addEventListener('change', e => {
  for (const file of e.target.files) pendingPhotos.push(file)
  e.target.value = ''
  renderThumbs()
})

function renderThumbs() {
  const el = $('#thumbs')
  el.innerHTML = ''
  pendingPhotos.forEach((file, i) => {
    const div = document.createElement('div')
    div.className = 'thumb'
    const img = document.createElement('img')
    img.src = URL.createObjectURL(file)
    const rm = document.createElement('button')
    rm.className = 'rm'; rm.type = 'button'; rm.textContent = '×'
    rm.addEventListener('click', () => { pendingPhotos.splice(i, 1); renderThumbs() })
    div.append(img, rm)
    el.append(div)
  })
}

// ── Buchen ───────────────────────────────────────────────────────────────────

$('#form').addEventListener('submit', async e => {
  e.preventDefault()
  if (!fAmount.value || Number(fAmount.value) <= 0) return
  const t = await db.addTransaction({
    date: fDate.value, type: currentType, amount: fAmount.value,
    category: fCategory.value, note: fNote.value,
  })
  const receipts = []
  for (const file of pendingPhotos) receipts.push(await db.addReceipt(t.id, file))
  pendingPhotos = []
  renderThumbs()
  fAmount.value = ''
  fNote.value = ''
  await render()

  // Sync fire-and-forget — UI ist schon fertig, das hier blockiert nichts.
  syncTransaction(t).then(ok => ok && db.markTransactionSynced(t.id))
  for (const r of receipts) {
    syncReceipt(r.id, r.txId, r.blob).then(ok => ok && db.markReceiptSynced(r.id))
  }
})

// ── Filter ───────────────────────────────────────────────────────────────────

monthFilter.addEventListener('change', render)
showAll.addEventListener('change', () => { monthFilter.disabled = showAll.checked; render() })

function currentRange() {
  if (showAll.checked) return {}
  const ym = monthFilter.value
  return { from: `${ym}-01`, to: `${ym}-31` }
}

const fmt = n => n.toLocaleString('de-AT', { style: 'currency', currency: 'EUR' })

// ── Rendering ────────────────────────────────────────────────────────────────

async function render() {
  const range = currentRange()
  const [summary, byCat, allTx] = await Promise.all([
    db.getSummary(range),
    db.getByCategory(range),
    db.getTransactions(),
  ])
  const { from, to } = range
  const tx = allTx.filter(t => (!from || t.date >= from) && (!to || t.date <= to))

  $('#statIncome').textContent = fmt(summary.income)
  $('#statExpense').textContent = fmt(summary.expense)
  const saldoEl = $('#statSaldo')
  saldoEl.textContent = fmt(summary.saldo)
  saldoEl.className = 'value ' + (summary.saldo >= 0 ? 'income' : 'expense')

  const catCard = $('#byCategoryCard')
  if (byCat.length) {
    catCard.style.display = ''
    $('#byCategory').innerHTML = byCat.map(c => `
      <div style="display:flex;justify-content:space-between;font-size:0.85rem;margin-bottom:0.3rem">
        <span class="${c.type === 'income' ? 'income' : 'expense'}">${categoryLabel(c.type, c.category)}</span>
        <span style="font-weight:800;font-variant-numeric:tabular-nums">${fmt(c.amount)}</span>
      </div>
    `).join('')
  } else {
    catCard.style.display = 'none'
  }

  const listEl = $('#list')
  if (!tx.length) {
    listEl.innerHTML = '<div class="empty">Keine Buchungen im Zeitraum.</div>'
  } else {
    listEl.innerHTML = ''
    for (const t of tx) {
      const receipts = await db.getReceiptsForTx(t.id)
      const item = document.createElement('div')
      item.className = 'list-item'
      item.innerHTML = `
        <div>
          <div class="name">${t.note || categoryLabel(t.type, t.category)}</div>
          <div class="meta">${t.date} · ${categoryLabel(t.type, t.category)}${receipts.length ? ' · 📷 ' + receipts.length : ''}</div>
        </div>
        <div class="right">
          <span class="amt ${t.type === 'income' ? 'income' : 'expense'}">${t.type === 'income' ? '+' : '-'}${fmt(t.amount)}</span>
          <button class="del" data-id="${t.id}">🗑</button>
        </div>
      `
      if (receipts.length) {
        item.style.cursor = 'pointer'
        item.addEventListener('click', ev => {
          if (ev.target.closest('.del')) return
          openPhotoModal(receipts)
        })
      }
      item.querySelector('.del').addEventListener('click', async () => {
        if (!confirm('Buchung löschen?')) return
        await db.deleteTransaction(t.id)
        await render()
        syncDeleteTransaction(t.id)
      })
      listEl.append(item)
    }
  }

  const hledgerCard = $('#hledgerCard')
  if (tx.length) {
    hledgerCard.style.display = ''
    $('#hledgerPreview').textContent = exportToHledger(tx)
  } else {
    hledgerCard.style.display = 'none'
  }
}

function openPhotoModal(receipts) {
  const body = $('#photoModalBody')
  body.innerHTML = ''
  for (const r of receipts) {
    const img = document.createElement('img')
    img.className = 'thumb-full'
    img.src = URL.createObjectURL(r.blob)
    body.append(img)
  }
  $('#photoModal').showModal()
}
$('#btnClosePhoto').addEventListener('click', () => $('#photoModal').close())

$('#btnCopy').addEventListener('click', async () => {
  const btn = $('#btnCopy')
  try {
    await navigator.clipboard.writeText($('#hledgerPreview').textContent)
    btn.textContent = 'Kopiert!'
    setTimeout(() => { btn.textContent = 'Kopieren' }, 1500)
  } catch {}
})

// ── Online/Offline-Status ─────────────────────────────────────────────────────

function updateStatus() {
  const el = $('#status')
  const online = navigator.onLine
  el.textContent = online ? 'online' : 'offline'
  el.className = 'status-badge ' + (online ? 'status-online' : 'status-offline')
}
window.addEventListener('online', updateStatus)
window.addEventListener('offline', updateStatus)
updateStatus()

render()
// syncCycle() lief schon oben beim Modul-Start; render() hier deckt den Fall
// ab, dass IndexedDB langsamer antwortet als die Sync-Requests fehlschlagen.
