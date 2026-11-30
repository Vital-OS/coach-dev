// Zuordnung vos-Desk -> coach-dev/workspaces.
// Die Tabelle enthaelt Pfade, keine Fuehrungsboard-Inhalte.
// RLS laesst nur ein angemeldetes Coach-Profil lesen (Migration 0003).
import { db, getCurrentUser } from "./client.js";

export async function listDeskLinks() {
  if (!getCurrentUser()) throw new Error("Nicht eingeloggt");
  return db.select(
    "desk_workspace_links",
    "?select=role,vos_desk,coach_workspace&order=role.asc",
  );
}
