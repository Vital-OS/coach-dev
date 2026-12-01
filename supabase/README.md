# Supabase (Projekt `vos`)

**Wozu:** Coach-Praxisdaten aus den lokalen Klienten-Workspaces
(`~/.local/Klienten/<slug>/`) — Notizen und Pläne — **ohne** sie nach
Firestore/Google zu schieben.

App-/User-Daten der klientenseitigen Firebase-Apps bleiben in Firestore.
Das ist Absicht.

`coach-dev` ist der Coach-Workspace. `app/` / vos-coach.web.app ist nur das
mobile Firebase-Portal darin — nicht der ganze Workspace.

## Was live liegt (Migration 0006)

| Tabelle | Entspricht lokal |
|---|---|
| `client_workspaces` | Ordner + `client.json` (+ `client.env`) |
| `client_documents` | `KLIENT.md`, `ANAMNESE.md`, `coaching-notes/*` |
| `client_plans` | `data/plan.json`, `data/training-plans/**` |

RLS: nur `profiles.role = 'coach'`.

Stand nach erstem Spiegel (2026-12-01): Workspaces + Docs + Pläne aus dem
lokalen Tree. Sync erneut: `bin/coach-supabase-sync-workspaces` (braucht
`SUPABASE_SECRET_KEY` in Env oder `~/.env/supabase.env`).

## Was das nicht ist

- Keine mythischen „Akten“ / Parallel-CRM-Welt.
- `crm_*` + `crm.html` = Altlast vom Espo/Konsole-Ersatz — nicht die SOT
  für Praxisdaten. Nicht weiter ausbauen.
- Klientenschmiede (`/schmiede/`) bleibt ClientForge auf Disk, bis Owner
  sie bewusst umzieht.
- Konsole/Espo egal (ungenutzt).

## Projekt

| Feld | Wert |
|---|---|
| Ref | `flujtgatnpqhfgxfdzxx` |
| URL | `https://flujtgatnpqhfgxfdzxx.supabase.co` |
| Region | `eu-west-1` |

Publishable Key in `app/src/lib/supabase/config.js` (kein Secret; RLS).
Service Role nie committen.

## Ältere Migrationen 0001–0005

Profiles/RLS-Helfer, Desk-Links, C-Suite-Runs — bleiben. `crm_*` historisch
vorhanden, aber nicht die Praxis-SOT.
