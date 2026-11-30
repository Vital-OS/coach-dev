// Datenzugriff fuer Profile und Coach-Klient-Beziehungen.
// Alle Rechte kommen aus den RLS-Policies von Migration 0001/0002:
// - eigenes Profil lesen/aendern (Rolle ist API-seitig nicht aenderbar)
// - Coach sieht nur aktive Klienten; Beziehungen legt nur der Coach an
import { db, getCurrentUser } from "./client.js";

export async function getMyProfile() {
  const user = getCurrentUser();
  if (!user) throw new Error("Nicht eingeloggt");
  // Explizit nach eigener ID filtern: Ein Coach darf per RLS auch die Profile
  // seiner aktiven Klienten lesen, rows[0] waere sonst unter Umstaenden fremd.
  const rows = await db.select("profiles", `?select=*&id=eq.${encodeURIComponent(user.id)}`);
  return rows[0] ?? null;
}

export async function updateMyProfile(patch) {
  const user = getCurrentUser();
  if (!user) throw new Error("Nicht eingeloggt");
  const { display_name } = patch;
  const rows = await db.update("profiles", `?id=eq.${user.id}`, { display_name });
  return rows[0] ?? null;
}

// Klienten des eingeloggten Coaches, mit Profil-Join ueber den benannten FK.
export async function listMyClients() {
  const user = getCurrentUser();
  if (!user) throw new Error("Nicht eingeloggt");
  return db.select(
    "coach_clients",
    "?select=status,created_at,client:profiles!coach_clients_client_id_fkey(id,display_name)" +
      `&coach_id=eq.${user.id}&status=neq.ended`,
  );
}

// Fuer den Klienten: eigene Coach-Beziehung(en) sehen.
export async function listMyCoachRelationships() {
  const user = getCurrentUser();
  if (!user) throw new Error("Nicht eingeloggt");
  return db.select(
    "coach_clients",
    "?select=status,created_at,coach:profiles!coach_clients_coach_id_fkey(id,display_name)" +
      `&client_id=eq.${user.id}&status=neq.ended`,
  );
}

// Coach legt Beziehung an (status startet als 'pending').
export async function addClient(clientId) {
  const user = getCurrentUser();
  if (!user) throw new Error("Nicht eingeloggt");
  const rows = await db.insert("coach_clients", { coach_id: user.id, client_id: clientId });
  return rows[0] ?? null;
}

// Statuswechsel: Coach darf alle, Klient darf annehmen (active) oder beenden (ended).
export async function setClientStatus(clientId, status) {
  const user = getCurrentUser();
  if (!user) throw new Error("Nicht eingeloggt");
  const rows = await db.update(
    "coach_clients",
    `?client_id=eq.${clientId}`,
    { status },
  );
  return rows[0] ?? null;
}
