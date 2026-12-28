# Coach backend — port 9150

**SOT:** `src/api/server.py` (`coach-api.service`) owns the shared Coach
HTTP entrypoint at `http://127.0.0.1:9150`. Fitness/Catalog/`fitness.api` laufen
in-process; Fuel und Relax können je nach geladener Unit in-process oder als
eigene Worker laufen. Coach domains, Catalog UI (`/` / `/catalog-ui/`),
Katalog-UI unter `/fitness/` und Firebase Coach UI (`/coach/`) bleiben an
diesem Einstieg. Maßgeblich ist die tatsächlich laufende Unit und deren
`COACH_BACKENDS_FILE`, nicht nur die Repo-Datei `coach-backends.json`.

Quartals-FOCUS (3 Monatsmissionen): [FOCUS.md](../FOCUS.md). Ownership: [OWNERSHIP-MAP.md](OWNERSHIP-MAP.md).

Domain **data** (DBs, client files, YAML-KB repo) stay with their owners. No
second catalog implementation. Gemeinsamer Backend-Code liegt unter
`modules/backend/`; Restrepo-Abgleich und App-Zusammenführung siehe
[Coach-Workspace-Konsolidierung](COACH-WORKSPACE-CONSOLIDATION.md).

## Domain APIs (Quellprüfung 2026-12-01; laufende Unit separat prüfen)

| Coach route | Mode | Notes |
| --- | --- | --- |
| `/fitness/inbox/*`, `/session`, `/exercises`, … | **local** — `fitness.api` in-process | Former fitness-python-backend; service rename only. No `:8100` hop. |
| `/fitness-api/*` | **local** — `modules/backend/` | Sessions/UI FastAPI under `/fitness-api` (Coach mounted); not the inbox API |
| `/api/relax/*`, `/relax-api/*` | **Worker oder embedded** — Loader `modules/backend/relax_api.py` | Die laufende Unit kann `relax-api.socket` auf `:9152` nutzen. |
| `/api/fuel/*`, `/fuel-api/*` | **Worker oder in-process** — `attach_fuel_api()` (`modules/backend/fuel`) | Die laufende Unit kann `fuel-api.socket` auf `:9151` nutzen; Repo-`coach-backends.json` ist `{}`. |

### Worker auf diesem Laptop (Stand 2026-12-28)

- `fuel-api.socket` lauscht auf `127.0.0.1:9151` und startet `fuel-api.service` lazy; Leerlauf-Timeout: 900 s.
- `relax-api.socket` lauscht auf `127.0.0.1:9152` und startet `relax-api.service` lazy; Leerlauf-Timeout: 900 s.
- Ressourcenlimits und Env-Dateien stehen in den jeweiligen User-Units. Die Repo-Datei `coach-backends.json` (`{}`) ist nicht die Config der laufenden Unit-Drop-ins.

Catalog/Inbox/Enrichment on the laptop live here (`:9150`). Firebase Coach UI
talks via `coachCommands`/`coachInbox`; `coach-sync.service` executes the same
`fitness.api` inbox modules. `/fitness/` serves the Catalog UI from Coach-Dist (`dist-catalog` / `COACH_CATALOG_DIR`); set `COACH_FITNESS_FRONTEND_DIR` only for the legacy Fitness SPA. The coach-work API is this process.

`/health` and `/_coach/health` report Coach liveness (`fitness_api` / `fuel_api` /
`relax_api`). Der Modus hängt von der geladenen Config ab (`local` oder
`worker`); `/_coach/backends` probes **proxied** Worker. Ein unavailable Domain
returns 502 without taking down other domains or static UI.

### Was nicht mehr proxied wird

- Fitness/`fitness.api` / Inbox → früher tot nach `:8100` (`fitness-preview`) —
  **entfernt**; Router hängen in `attach_fitness_api()`.
- Fuel → früher VitalOS `:8000` via `coach-backends.json` — **entfernt**;
  Router hängen in `attach_fuel_api()`.
- Relax → früher eigener Worker — heute je nach Unit Worker oder embedded.
- Node-Hono `:9100` / `~/dev/fitness-backend` → **kein** Coach-Upstream und kein
  Edit-SOT für diese API.

### Proxy-Registry

`coach-backends.json` ist absichtlich leer (`{}`). Nur wenn ein Domain-Worker
bewusst wieder ausgelagert wird, kommt ein Eintrag hinzu — nie auf Coachs
eigenes `:9150` zeigen.

### Verbleibende Quellabhängigkeit

- **Relax:** `modules/backend/relax_api.py` lädt die Relax-Quelle (oder
  `COACH_RELAX_API_FILE`). Ob der Loader oder ein Worker aktiv ist, entscheidet
  die geladene Unit-Config; Source-Umzug und Laufzeit-Cutover sind getrennte
  Abnahmen.

## Start and manage

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements-server.txt
pnpm run build:catalog-ui
.venv/bin/python src/api/server.py
```

With the dependencies available to the system Python, `pnpm start` / `pnpm run server` also work. `pnpm run server:dev` enables reload. Stop the managed service before manually binding the same port.

```sh
bin/coach-server install
bin/coach-server status
bin/coach-server health
bin/coach-server logs
bin/coach-server restart
```

The installer links the project-owned units into the user systemd directory and
enables `coach-api.service`. Fitness (`attach_fitness_api`) läuft in-process;
Fuel und Relax können zusätzlich als Worker über die Unit-Drop-ins laufen.
`fitness-api.service` is a compatibility alias for `coach-api.service`
on `:9150`. Stopping/restarting Coach also takes those domain routes offline.
The unit defaults to loopback, sets `PYTHONPATH` for the coach-dev tree, and
optionally reads `~/.config/coach/backend.env`. **No unit restart without
explicit freigabe.**

## Add a domain or change workers

`coach-backends.json` is the domain→origin registry for **proxied** domains only
(Stand: leer). Local keepers (fitness, fuel, relax) are not listed there.
Adding an entry adds `/api/<domain>/*` and `/<domain>-api/*` without changing
server routing code. Start/manage the corresponding worker separately, then
restart Coach (with freigabe).

Environment overrides:

- `COACH_BACKENDS_FILE`: alternate registry file.
- `COACH_FITNESS_API_URL`, `COACH_FUEL_API_URL`, `COACH_RELAX_API_URL` (or the same pattern for new domains): worker origins.
- `COACH_API_URL`: compatibility override for Fitness only. Do not point it at Coach's own `9150`; self-proxy loops are rejected.
- `COACH_HOST`, `COACH_PORT` or `--host` / `--port`: listener settings.
- `COACH_CATALOG_DIR`: explicit directory containing the built catalog `index.html`.
- `COACH_FITNESS_FRONTEND_DIR`: explicit directory containing the built local-mode Fitness app; default `~/dev/fitness-dev/frontend/dist`.
- `COACH_FITNESS_BACKEND_ROOT`: Verzeichnis mit `fitness/` und `fuel/`; Default ist `modules/backend` relativ zum Repo-Root.
- `COACH_UI_DIR`: explicit directory containing the built Coach UI `index.html`.
- `KLIENTEN_PYTHON_ROOT`: defaults to `~/.local/coach-dev/klienten-python` (Compat-Symlink `~/klienten-python`).
- `KLIENTEN_UI_ROOT`: legacy ClientForge/Konsole build, defaults to `~/dev/klienten-dev`.

## UI ownership

`build:catalog-ui` reuses the existing source from `catalog-ui/`, the `modules/fitness/catalog-ui` pin, or sibling `../fitness-dev/catalog-ui`. `COACH_CATALOG_SOURCE` selects another existing checkout. Its own frontend dependencies must be installed. Output is always Coach's ignored `dist-catalog/`; source files and runtime data are not copied or rewritten.

Catalog build lookup: `dist-catalog`, `catalog-ui/dist`, `modules/fitness/fitness/catalog/dist`, then Coach `fitness/catalog/dist`. The `modules/fitness` Gitlink ist das Fitness-Frontend; Python-`fitness.*` und `modules/kb` bleiben Coach-integrationen des separaten Fitness-Katalog-Repos. `pnpm run build:firebase:coach` builds the separate Firebase Coach UI in `dist-coach`.

`pnpm run dev` remains the Firebase Coach Vite workflow on `5902`; its API proxy points at Coach `9150`. Firebase Hosting releases do not run Python. `workspace` is a context link only; the server never exposes it as a static directory. Legacy UI assets come from `KLIENTEN_UI_ROOT`, not from a nested coach copy.

## Checks

```sh
python3 -m unittest discover -s scripts/tests -p test_server.py -v
```

Tests use temporary UI fixtures and an in-memory API transport. They cover domain/legacy routing, extension through the registry, self-proxy rejection, worker availability, request payload/query/status/cookies/compression, UI mounts, missing assets and traversal.

## Client-ID-Routen

`/<id>/` und `/k/<id>/` liefern die bestehende ClientForge-Klientenoberfläche.
`/api/client/<id>/plans` und `/k/<id>/plans` verwenden Plan-Runtime und dieselben
Daten wie die kompatible `/api/coach/local/clients/<id>/plans`-API. Legacy-APIs
werden aus klienten-python importiert, ohne weiteren Dienst auf 5200.
Lokaler Zugriff und gültiger vorhandener Klient bleiben Voraussetzung.
Details: [LOCAL-PLANNING.md](LOCAL-PLANNING.md).

`coach_legacy_clients.py` bindet die ausgewählten Handler aus
`klienten-python/klienten_manager/main.py` in `src/api/server.py` ein und schützt
clientbezogene Routen mit lokaler Herkunft und gültiger Workspace-ID. Die
Klientenanlage bleibt bei `klienten-python`; `coach_klienten.py` ist nur eine
historische alternative App-Komposition, kein zusätzlicher Laufzeitdienst.

### Gesprächsnotizen und WACLI-Copilot

`/coach/practice` bleibt der Coach-Einstieg für Supabase-Notizen. Lokal ergänzt
`coach_client_copilot.py` die Client-ID-Routen:

| Route | Zweck |
| --- | --- |
| `GET /api/client/<id>/copilot/engines` | verfügbare lokale CLI-Engines; Vibe ist Standard |
| `GET /api/client/<id>/copilot/chats` | WACLI-Direktchats lesend suchen, exakte Telefonnummer bevorzugen |
| `POST /api/client/<id>/copilot/draft` | Nachrichten seit der letzten Notiz und Rohnotiz lokal analysieren; liefert nur einen bearbeitbaren Entwurf |
| `POST /api/copilot/chat` | Sidechat von Lagebrief, Leitstand und Tisch. Loopback oder Tailnet `:8443` (Owner-Login, Host `*.ts.net`), nie Funnel. Herkunft `vos-zentrale.web.app` (plus localhost). Vibe, eine Antwort, kein Chat-Protokoll auf der Platte. |

Alle Routen sind loopback-only. Der Seitenchat lässt zusätzlich die Herkunft der
VOS-Zentrale zu, direkt vom Laptop oder über `https://ideapad.tail7a15d6.ts.net:8443/api/copilot`. Der Funnel bleibt ohne diesen Pfad. WACLI läuft mit `--read-only`; die Coach-API
persistiert keinen Chatdump. Vibe läuft mit temporärem `VIBE_HOME`, damit auch
sein lokales Sitzungsprotokoll nach dem Lauf entfernt wird. Andere ausgewählte
CLIs können eigene Verlaufsregeln haben. Die Praxisansicht speichert nur den
bearbeiteten Entwurf über die angemeldete Coach-Supabase-Session. Der
Altbestand-Import verwendet stabile Pfade und überschreibt abweichende
Supabase-Dokumente nicht.

`bin/coach-mcp` ist ein lokaler stdio-MCP davor, für Vibe, Claude und Grok. Er ruft nur `http://127.0.0.1:9150` auf. Die Werkzeuge sind `coach_roles`, `coach_stand`, `coach_clients`, `coach_pulse`. Entwurf, Notiz und Plan bleiben auf der API. Kein Funnel, kein eigener Port. Klienten-Stammdaten (CRM: `client.json`, Kontakt, Telefon) liefert die coach-api bewusst nicht aus; sie liegen im isolierten Klienten-Workspace und werden über den MCP `klienten` (`~/.local/Klienten/bin/klienten-mcp`) oder `praxis` verwaltet.

`src/api/mcp/server.py` (`bin/coach-api-mcp`) ist der zweite stdio-MCP für Coding-Agenten und spricht die fachlichen Routen derselben API an: Praxis-Klienten, Sessions, Journal, Pläne, Inbox, Check-in-Rhythmus. Lesen ist der Normalfall; `coach_feedback` schreibt nur mit `confirm=true`. URL und Token kommen aus `COACH_API` / `COACH_API_TOKEN` oder `~/.env/coach.env` (`COACH_MCP_ENV_FILE`). Konfiguration: [src/api/mcp/README.md](../src/api/mcp/README.md).

## Buchhaltung (seit 2026-12-08)

PWA aus Workspace scavenged nach `klienten-ui/buchhaltung/`; Backend
`coach_buchhaltung.py` (SQLite-Sync + hledger-Reports). Legacy
Invoice/hledger-Export aus `klienten-python` ist über
`coach_legacy_clients` mitgemountet (`/api/billing`, `/api/hledger`,
`/konsole/api/…`).

| Route | Zweck |
| --- | --- |
| `/buchhaltung/` | Vanilla-PWA (offline IndexedDB + Sync) |
| `GET/PUT/DELETE /api/buchhaltung/transactions[/{id}]` | Sync-Store |
| `PUT/GET/DELETE /api/buchhaltung/receipts/…` | Belegfotos (BLOB in `store.sqlite`) |
| `GET /api/buchhaltung/hledger/{status,bal,is,journal}` | Reports gegen Journal |
| `POST /api/buchhaltung/hledger/export-tx` | PWA-Tx → Journal (`pwa_tx_id:`) |
| `/api/billing/*`, `/api/hledger/*` | Praxis-Invoices → Journal-Export |

- **SSOT Journal:** `~/.local/buchhaltung/YYYY.journal` (`HLEDGER_JOURNAL_DIR`)
- **Sync-DB:** `~/.local/buchhaltung/store.sqlite` (`BUCHHALTUNG_ROOT`)
- **Zugang:** `local_only` (Loopback / Tailnet `:8443`), nie Funnel
- **Tests:** `PYTHONPATH=backend:. python3 -m unittest tests.test_buchhaltung`

## Org-Dashboard-API (`/api/org`, seit 2026-11-13)

Modul `coach_org.py` (eingebunden in `src/api/server.py` neben `coach_local_traction`). Liefert dem Org-Dashboard
„vitalos · Organisation“ (GitHub Page https://nimmsel23.github.io/dashboards/org/, Quelle `~/.vos/org-dashboard/`)
Live-Daten und speichert Daniels Antworten. Das Dashboard selbst wird hier **nicht** ausgeliefert.

| Route | Zweck |
| --- | --- |
| `GET /api/org/state` | `{live, today, coaching, answers}` — Coaching-Lage anonym (K-xx/T-xx) aus `~/.vos/coaching/report.py --json`, letzte 30 Owner-Antworten |
| `GET /api/org/coaching` | `{today, rows}` — Coaching-Lage **mit Namen**, live aus den Trainingsdaten (`coach_coaching.py`: App-Sessions + vorgemerkte `~/Klienten/<slug>/sessions`; letzte Einheit, Pause, Rhythmus 4 Wo., fälliger Block, Ø RPE). Gleicher Guard wie `/state`; Abnehmer: Coaching-Seite der Dashboards (`~/.vos/dashboard/coaching-live.js`), Daten nur im Owner-Browser |
| `POST /api/org/decision` | `{id, status: angenommen\|abgelehnt, reason?}` — Ja/Nein zum Wochenbrief |
| `POST /api/org/line` | `{text}` (≤ 500 Zeichen) — „Eine Zeile, wenn du willst“ |

- **Ablage:** additiv in `~/workspace/team/owner/ANTWORTEN.md` (Pfad über `COACH_WORKSPACE_DIR`), je Antwort ein
  Commit nur dieser Datei, Push im Hintergrund (`pull --rebase --autostash`, Fehler blockieren nicht).
- **Zugang Laptop:** direkt `http://127.0.0.1:9150/api/org` (Loopback-Host, ohne Proxy-Header).
- **Zugang Handy (Tailnet):** `https://ideapad.tail7a15d6.ts.net:8443/api/org` über
  `tailscale serve --bg --https=8443 --set-path /api/org http://127.0.0.1:9150/api/org` (Root nötig, z. B. per
  `pkexec`; **tailnet only**, nicht gefunnelt; abschalten: `tailscale serve --https=8443 off`). Zugelassen nur mit
  `Tailscale-User-Login` aus `COACH_ORG_TAILNET_LOGINS` (Standard: nimmsel23@ und nimmdaniel@gmail.com), Absender
  aus 100.64.0.0/10 bzw. fd7a:115c:a1e0::/48 (uvicorn übernimmt die IP aus X-Forwarded-For), Host `*.ts.net`,
  ohne `Tailscale-Funnel-Request`.
- **Nie über Funnel:** Der Funnel-Host (Port 443) hat keinen `/api/org`-Pfad; Funnel-Anfragen tragen keine Identität.
- **Ursprünge:** schreibend nur `https://nimmsel23.github.io` oder `http://localhost|127.0.0.1:*`; sonst 403.
- **Tests:** `PYTHONPATH=backend:. python3 -m unittest tests.test_org`
- Änderungen an `coach_org.py` wirken erst nach `systemctl --user restart coach-api` (Owner).

## Nutzerdaten-Sync (seit 2026-11-28)

coach-api ist mit `FITNESS_SYNC_OWNER=1` (in `systemd/coach-api.service`) der **einzige** Nutzerdaten-Sync:
Firestore `fitness/*/sessions|journal|habits…` → `~/.aos/users/<uid>/fitness/` (collectionGroup, alle Klienten)
und lokale Session-JSONs → Firestore. Start/Stop in `src/api/server.py::start_userdata_sync()` im Lifespan.

Warum nötig: `src/api/server.py` mountet aus `modules/backend/fitness` nur Router; der Lifespan von `fitness.api.main`, der die
Watcher startet, lief hier nie. Früher spiegelte der Node-Server (`backend/node/firestore-mirror.mjs`,
`onSnapshot` beim Start), danach Staging `fitness-preview.service` (:8100, inaktiv). Nicht parallel starten:
`fitness-preview.service`, `fitness-firestore-daemon.service` (darf nicht aktiviert werden).

Der übrige Lifespan von `fitness.api.main` liegt in `coach-sync.service` (`fitness/coach/sync.py run`):
Katalog-/Inbox-Listener, Coach-Bridge-Befehle, Enrichment und seit 2026-11-28 der `kb/muscles`-Live-Push
(`start_muscle_kb_watcher`). Damit läuft nichts mehr nur im nie gestarteten fitness.api-Lifespan.

## Exercise source fusion

`/fitness/inbox/{id}/link-source` also accepts explicit `inspect`/`merge` operations.
The merger lives in `modules/backend/fitness/catalog/core/source_fusion.py`; GitHub drafts
use `github_drafts.py`. Existing Coach-worker authorization is reused, with no
new public write surface or extra port. `inspect` supplies a revision; `merge`
validates both choices before writing and rejects stale revisions with HTTP 409.
Candidate rejections are separate from unlinking and never delete raw sources.
The API and the in-process Coach Sync executor must load the new code before
publishing the UI. Hosting deployment alone does not update these Python processes.

GitHub writes require the in-process Coach Sync executor's ASGI state. The
worker-only TestClient app has no listening socket. A direct HTTP call (including
forged worker headers) receives 403 before any GitHub write. Native local-file
operations retain their existing route boundary.
