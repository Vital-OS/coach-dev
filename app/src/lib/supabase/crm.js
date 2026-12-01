// Datenzugriff fuer Klientenakten (crm_*, Migration 0003). Nicht Schmiede/Konsole.
// Alle Rechte erzwingt RLS: crm_* ist nur fuer profiles.role = 'coach' lesbar.
// Ohne Coach-Rolle liefert PostgREST leere Listen, keine Fehler -> requireCoach()
// vor dem ersten Zugriff aufrufen, damit die UI einen klaren Hinweis zeigen kann.
import { db, getCurrentUser } from "./client.js";
import { getMyProfile } from "./profiles.js";

export const CLIENT_STATUS = ["lead", "active", "paused", "archived"];
export const NOTE_KINDS = ["note", "session", "milestone", "contract"];

const CLIENT_FIELDS = ["status", "full_name", "email", "phone", "source", "fire_enrollment_id"];
const ANAMNESIS_FIELDS = ["goals", "restrictions", "medical", "data"];

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

function assertStatus(status) {
  if (status !== undefined && !CLIENT_STATUS.includes(status)) {
    throw new Error(`Ungueltiger Status: ${status}`);
  }
}

function eq(value) {
  return `eq.${encodeURIComponent(value)}`;
}

// Pruefen, ob das eingeloggte Konto die Coach-Rolle hat.
export async function requireCoach() {
  if (!getCurrentUser()) throw new Error("Nicht eingeloggt");
  const profile = await getMyProfile();
  if (profile?.role !== "coach") {
    // code erlaubt der UI, fehlende Rolle von Netz-/Auth-Fehlern zu unterscheiden
    throw Object.assign(new Error("Keine Coach-Rolle: CRM-Daten sind nicht freigegeben"), { code: "no_coach" });
  }
  return profile;
}

// Liste, optional nach Status gefiltert; zuletzt geaenderte Akten zuerst.
export async function listCrmClients({ status } = {}) {
  assertStatus(status);
  const filter = status ? `&status=${eq(status)}` : "";
  return db.select(
    "crm_clients",
    `?select=id,status,full_name,email,phone,source,updated_at&order=updated_at.desc${filter}`,
  );
}

// Akte mit Anamnese (0..1) und Verlauf (neueste Notiz zuerst).
export async function getCrmClient(id) {
  const rows = await db.select(
    "crm_clients",
    `?select=*,anamnesis:crm_anamnesis(*),notes:crm_notes(*)&id=${eq(id)}&notes.order=occurred_at.desc`,
  );
  const row = rows[0] ?? null;
  if (row && Array.isArray(row.anamnesis)) row.anamnesis = row.anamnesis[0] ?? null;
  return row;
}

export async function createCrmClient(fields) {
  if (!fields?.full_name?.trim()) throw new Error("full_name fehlt");
  assertStatus(fields.status);
  const rows = await db.insert("crm_clients", pick(fields, CLIENT_FIELDS));
  return rows[0] ?? null;
}

export async function updateCrmClient(id, patch) {
  assertStatus(patch.status);
  if (patch.full_name !== undefined && !patch.full_name.trim()) {
    throw new Error("full_name darf nicht leer sein");
  }
  const rows = await db.update("crm_clients", `?id=${eq(id)}`, pick(patch, CLIENT_FIELDS));
  // RLS/falsche ID: PATCH trifft dann 0 Zeilen und PostgREST antwortet trotzdem 200
  if (!rows?.length) throw new Error("Akte nicht gefunden oder keine Berechtigung");
  return rows[0];
}

// Anamnese anlegen oder aendern (1:1 zur Akte).
// Erst PATCH; trifft er keine Zeile, wird eingefuegt.
export async function saveAnamnesis(clientId, fields) {
  const patch = pick(fields, ANAMNESIS_FIELDS);
  const updated = await db.update("crm_anamnesis", `?client_id=${eq(clientId)}`, patch);
  if (updated?.length) return updated[0];
  const rows = await db.insert("crm_anamnesis", { client_id: clientId, ...patch });
  return rows[0] ?? null;
}

export async function addCrmNote(clientId, { kind = "note", body, occurred_at } = {}) {
  if (!NOTE_KINDS.includes(kind)) throw new Error(`Ungueltige Notizart: ${kind}`);
  if (!body?.trim()) throw new Error("body fehlt");
  const row = { client_id: clientId, kind, body };
  if (occurred_at) row.occurred_at = occurred_at;
  const rows = await db.insert("crm_notes", row);
  return rows[0] ?? null;
}

export async function deleteCrmNote(id) {
  await db.remove("crm_notes", `?id=${eq(id)}`);
}
