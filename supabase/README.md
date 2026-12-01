# Supabase (Projekt `vos`)

**Wozu:** Coach-Praxisdaten aus den lokalen Klienten-Workspaces
(`~/.local/Klienten/<slug>/`) — Notizen und Pläne — **ohne** sie nach
Firestore/Google zu schieben.

App-/User-Daten der klientenseitigen Firebase-Apps bleiben in Firestore.
Das ist Absicht.

`coach-dev` ist der Coach-Workspace. `app/` / vos-coach.web.app ist nur das
mobile Firebase-Portal darin — nicht der ganze Workspace.

## Was live liegt

| Tabelle | Entspricht lokal | Migration |
|---|---|---|
| `client_workspaces` | `~/.local/Klienten/<slug>/` + `client.json` | 0006 |
| `client_documents` | `KLIENT.md`, `ANAMNESE.md`, `coaching-notes/*` | 0006 |
| `client_plans` | `data/plan.json`, `data/training-plans/**` | 0006 |
| `csuite_workspace_files` | `workspaces/{coo,cmo,…}/*` (Prompt/Skills/Knowledge/Dashboard) | 0007 |
| `csuite_runs` / `workspace_issues` | Runtime-Aufträge / Linear-Snapshot | 0005 |

RLS: Coach-Session. Sync:
- `bin/coach-supabase-sync-workspaces`
- `bin/coach-supabase-sync-csuite`  
(beide: `SUPABASE_SECRET_KEY` in Env oder `~/.env/supabase.env`)

## coach-api — wozu überhaupt

`coach-api` = lokaler Prozess `server.py` auf dem Laptop (`:9150`). Der klebt
zusammen: UI-Serve (dist/Schmiede/Konsole), Fitness/Fuel/Relax-Router,
lokale Klienten-APIs, C-Suite-Bridge. **Kein Cloud-Ersatz.** Daten nach
Supabase ≠ API in die Cloud. Ohne Laptop stirbt diese Runtime — genau deshalb
fühlst du dich gefesselt. Nächster echter Schritt wäre, die nötigen API-Teile
als Cloud-Functions/Host zu ersetzen, nicht nur Tabellen zu füllen.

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
