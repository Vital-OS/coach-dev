/**
 * firestore/inquiries.js — Externe Klientenanfragen (Website-Kontaktformular,
 * Gmail/Vercel/Supabase-Landing) in Firestore `inquiries`.
 *
 * Die Coach-App liest die Collection live; geschrieben wird von der Website
 * bzw. deren Backend (daniel-vitaltrainer-firebase / vos-zentrale).
 */

import { collection, doc, getDocs, deleteDoc, updateDoc, onSnapshot, query, orderBy } from 'firebase/firestore'

import { db } from '../../../firebase.js'

export const INQUIRIES_COLLECTION = 'inquiries'

function toMillis(value) {
  if (!value) return 0
  if (typeof value.toDate === 'function') {
    const d = value.toDate()
    return Number.isFinite(d?.getTime?.()) ? d.getTime() : 0
  }
  if (typeof value === 'object' && typeof value.seconds === 'number') return value.seconds * 1000
  const ms = Date.parse(String(value))
  return Number.isFinite(ms) ? ms : 0
}

export function normalizeInquiry(id, data = {}) {
  return {
    id,
    name: String(data.name || data.contact_name || '').trim(),
    email: String(data.email || data.contact_email || '').trim(),
    phone: String(data.phone || data.contact_phone || '').trim(),
    message: String(data.message || data.text || '').trim(),
    source: String(data.source || 'website').trim(),
    type: String(data.type || '').trim(),
    slotId: String(data.slotId || '').trim(),
    slotStart: String(data.slotStart || '').trim(),
    status: String(data.status || 'new').trim(),
    createdAt: toMillis(data.createdAt || data.created_at || data.timestamp),
  }
}

export async function listInquiries() {
  const snap = await getDocs(query(collection(db, INQUIRIES_COLLECTION), orderBy('createdAt', 'desc')))
  return snap.docs.map((d) => normalizeInquiry(d.id, d.data()))
}

export function subscribeInquiries(onUpdate, onError) {
  const q = query(collection(db, INQUIRIES_COLLECTION), orderBy('createdAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(snap.docs.map((d) => normalizeInquiry(d.id, d.data())))
    },
    onError,
  )
}

export async function markInquiryHandled(id) {
  await updateDoc(doc(db, INQUIRIES_COLLECTION, id), { status: 'handled' })
}

export async function deleteInquiry(id) {
  await deleteDoc(doc(db, INQUIRIES_COLLECTION, id))
}
