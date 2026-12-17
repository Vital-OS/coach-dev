# Coach (`coach-dev`)

Entwicklungsworkspace als Coach: Coaching-Apps, gemeinsame Backends und
Arbeitswerkzeuge gehören fachlich hierher. Weniger Quell-Repos bei weiterhin
getrennten App-Veröffentlichungen: [Konsolidierungsplan](docs/COACH-WORKSPACE-CONSOLIDATION.md).


Eigenständiges Coach-Produkt: HTTP-Server, Katalog/Inbox, Anbindung des
Plan-Editors und Firebase-Hosting für die Coach-Oberfläche. Zielbild:
[FREEDOM.md](./FREEDOM.md). Quartalsfokus: [FOCUS.md](./FOCUS.md).
Zuständigkeiten: [docs/OWNERSHIP-MAP.md](./docs/OWNERSHIP-MAP.md).

## Was hier liegt

| Bereich | Ort im Repo | Rolle |
| --- | --- | --- |
| HTTP-Server | [`server.py`](./server.py) | Ein Prozess: Catalog/Inbox (`fitness.api`), optionales `/fitness-api`, Fuel-Proxy, eingebettetes Relax, statische UIs |
| Katalog-CLI / Inbox | [`fitness/catalog/cli.py`](./fitness/catalog/cli.py) | Typer-CLI (`fitness-catalog`); Inbox-Befehle als Unterkommando `inbox` |
| Dispatcher | [`bin/coach`](./bin/coach) | `catalog`, `inbox`, `server`, `release` und weitere Werkzeuge |
| Plan-Editor | [`modules/plan`](./modules/plan) | Gepinntes Submodul; Coach baut ihn ein, besitzt ihn nicht |
| Coach-Portal | `app/` | Firebase-Build nach `dist-coach/` |
| Coach-Arbeitsplatz | `workspace-ui/` | Lokal: `dist-workspace/`; Vercel-Praxis: `dist-workspace-cloud/` |
| Katalog-UI | `catalog-ui/` | Build nach `dist-catalog/` (`pnpm run build:catalog-ui`) |
| Hosting | [`.firebaserc`](./.firebaserc), [`firebase.json`](./firebase.json) | Target `coach`, Site `vos-coach`, Ausgabeverzeichnis `dist-coach` |

`server.py` hört standardmäßig auf `127.0.0.1:9150` (`COACH_HOST` / `COACH_PORT`,
auch `--host` / `--port`). Die Unit [`systemd/coach-api.service`](./systemd/coach-api.service)
setzt dieselben Werte und trägt die Aliase `fitness-api.service` und `vital-hub.service`. Zusätzlich
bindet der Prozess die Alias-Ports `8788` und `5200` (`COACH_ALIAS_PORT`, Komma-Liste), sofern er nicht
auf `0` gesetzt ist. Liveness: `GET /health` und `GET /_coach/health`.

Unter `:9150` liegen die gebaute Katalog-UI auf `/` und `/catalog-ui/`, die
Coach-UI auf `/coach/` und Dateien aus dem Submodul `website/` auf `/website/`.

## Stack

- **Python:** FastAPI und Uvicorn. Server-Abhängigkeiten in
  [`requirements-server.txt`](./requirements-server.txt). Das Paket `fitness`
  (Katalog, API-Router, CLIs) steht in [`pyproject.toml`](./pyproject.toml)
  (Python ≥ 3.11, Poetry).
- **Frontend:** React und Vite 8. `pnpm-workspace.yaml` bündelt Coach mit den direkt gepinnten App-Repos; VitalOS als Meta-Repo ist kein Coach-Workspace-Mitglied.
  Der Dev-Server lauscht auf Port **5902** und proxyt API-Pfade nach
  `http://localhost:9150`. Der Coach-Build enthält zusätzlich die Vue-Shell
  `app/coach-shell.html` und `app/coach.html`. Config: `app/vite.config.js`.
  Hub, Praxis, lokale Planung und C-Suite liegen in `workspace-ui/`.
  Details: [Workspace-Aufbau](docs/COACH-WORKSPACE-LAYOUT.md).

## Submodule

Aus [`.gitmodules`](./.gitmodules):

| Pfad | Remote | Branch im Eintrag |
| --- | --- | --- |
| `6pack-app` | `https://github.com/Vital-OS/6pack-dev.git` | `master` |
| `fitness-app` | `https://github.com/Vital-OS/fitness-dev.git` | `master` |
| `fuel-app` | `https://github.com/Vital-OS/fuel-dev.git` | `master` |
| `journal-app` | `https://github.com/Vital-OS/journal-dev.git` | `master` |
| `modules/plan` | `https://github.com/Vital-OS/plan-dev.git` | `master` |
| `modules/video-control` | `https://github.com/Vital-OS/video-control.git` | `master` |
| `relax-app` | `https://github.com/Vital-OS/relax-dev.git` | `master` |
| `backend/fitness/catalog/kb` | `https://github.com/nimmsel23/fitness.git` | `main` |

`pnpm-workspace.yaml` listet Coach und die sechs App-Repos als Mitglieder eines
Workspaces. `modules/video-control` ist eine separate Video-Control-App und
bleibt als eigener Pin geführt. `backend/fitness/catalog/kb` ist die YAML-
Wissensbasis aus dem eigenständigen Repo `nimmsel23/fitness`; der Fitness-App-
Pin `fitness-app` zeigt auf `Vital-OS/fitness-dev`. Jeder Gitlink pinnt seinen
eigenen Commit; der Branch-Eintrag benennt nur die Quelllinie. Das VitalOS-
Meta-Repo ist kein Coach-Submodul und seine verschachtelten App-Pins werden
nicht in Coach eingebunden.

Die App-Gitlinks stehen absichtlich direkt in Coach, damit ihr gemeinsames
Lockfile und ihre Builds unabhängig vom VitalOS-Meta-Repo bleiben.

```sh
git submodule update --init --recursive
pnpm install
```

## Schnittstellen

**Catalog / Inbox im selben Prozess.** `attach_fitness_api()` hängt die Router
aus `fitness.api` direkt an die Coach-App: Sessions, Journal, Exercises,
Coaching, Pläne, Workouts, Anatomie und die Inbox unter `/fitness/inbox`
(`exercises.py` bindet `exercises_inbox` ein). Dafür gibt es keinen separaten
Upstream-Port.

**`/fitness-api` aus dem Ordner `backend/`.** `load_fitness_app()` lädt
`backend/api/app.py` und mountet unter `/fitness-api`. Default:
`COACH_FITNESS_BACKEND_ROOT=~/dev/coach-dev` (Repo-Root mit Ordner `backend/`).
Fehlt die Datei, startet Coach ohne diesen Mount. Die Unit setzt die Variable.

**Fuel in-process.** `attach_fuel_api()` mountet `/api/fuel` und `/fuel-api`
aus `backend/fuel`. [`coach-backends.json`](./coach-backends.json) ist `{}` —
kein Fuel-Proxy mehr. Optionale Proxys nur über diese Datei bzw.
`COACH_<NAME>_API_URL`; siehe [coach-backends.README.md](./coach-backends.README.md).

**Relax**, wenn vorhanden: `relax_api.py` im Repo-Root lädt eine fremde FastAPI-`app`
(`COACH_RELAX_API_FILE`, Code-Default `~/dev/relax-dev/server.py`) und mountet
sie unter `/api/relax` und `/relax-api`. Fehlt die Datei, entfallen die Routen.

## Lokal starten

```sh
pnpm install
python3 -m venv .venv
.venv/bin/pip install -r requirements-server.txt

pnpm run build:catalog-ui    # dist-catalog/; Quelle catalog-ui/ (oder COACH_CATALOG_SOURCE)
.venv/bin/python server.py   # 127.0.0.1:9150

# liegt FastAPI im aufgerufenen python3:
pnpm start                    # python3 server.py
pnpm run server:dev           # python3 server.py --reload

# Frontend, startet den Python-Server nicht:
pnpm run dev                  # Vite :5902, öffnet /coach.html
pnpm run ui:dev               # Vite :5902, öffnet /coach-shell.html
```

User-Unit: `bin/coach-server install|start|status|health|logs`. Vor einem
zweiten Prozess auf demselben Port den laufenden Dienst stoppen.
`/fitness-api` erscheint nur, wenn `COACH_FITNESS_BACKEND_ROOT` gesetzt ist
und das Paket importierbar ist.

Die Katalog-CLI ist `fitness-catalog` (`fitness.catalog.cli:main` in
`pyproject.toml`). `bin/coach catalog` und `bin/coach inbox` zeigen auf
dieselbe Typer-App. `coach_cli.py` setzt `FITNESS_ROOT` auf `../fitness-dev`
und startet das Paket von dort; der Quelltext liegt in diesem Checkout unter
`fitness/`. Ob der Dispatcher ohne dieses Nachbarverzeichnis startet, ist
offen. Details: [docs/COACH-CLI.md](./docs/COACH-CLI.md).

## Deploy

Firebase-Projekt `fitness-aos`, nur Hosting-Target `coach` (Site `vos-coach`,
öffentlich `https://vos-coach.web.app` — diese URL prüft
[`bin/coach-release`](./bin/coach-release)). Firestore-Regeln stehen nicht in
`firebase.json` und werden von hier nicht ausgerollt.

```sh
pnpm run build:firebase:coach   # vite --config app/vite.config.js --mode coach → dist-coach/
pnpm run firebase               # dieser Build plus firebase deploy --only hosting:coach
```

`pnpm run deploy` akzeptiert nur den Modus Firebase und ruft danach
`pnpm run firebase` auf. `deploy.sh`, `pnpm run deploy:local` und
`pnpm run deploy:prod` beenden sich mit dem Hinweis, dass es kein lokales
Staging-/Prod-Dienst-Deploy gibt.

CI ([`.github/workflows/deploy-coach.yml`](./.github/workflows/deploy-coach.yml)):

- Push auf `master` (Pfadfilter): Live-Deploy nach `hosting:coach` (Owner 2026-12-04). Kein Preview-Channel.
- Zusätzlich manuell `workflow_dispatch` mit `production=true`, nur von `master`: derselbe Live-Deploy.
- `bin/coach-release` stößt denselben Production-Lauf für den bereits
  veröffentlichten `origin/dev` an und prüft `release.json` auf
  `https://vos-coach.web.app`.

## MCP für die Coach-API

`mcp/server.py` ist ein stdio-MCP (nur Python-Standardbibliothek) auf die
lokale Coach-API `:9150`: Klienten, Sessions, Journal, Pläne, Inbox,
Check-in-Rhythmus. `bin/coach-mcp` bleibt der schmale Rollenstand.
Details und die Werkzeugtabelle: [mcp/README.md](./mcp/README.md).

Geheimnisse stehen in `~/.env/coach.env` (`COACH_API`, optional
`COACH_API_TOKEN`, `COACH_UID`), nicht in der Client-Konfiguration.
`/home/daniel` durch das echte Home ersetzen.

`~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "coach-api": {
      "command": "python3",
      "args": ["/home/daniel/dev/coach-dev/mcp/server.py"],
      "env": {
        "COACH_MCP_ENV_FILE": "/home/daniel/.env/coach.env"
      }
    }
  }
}
```

`~/.codex/config.toml`:

```toml
[mcp_servers.coach-api]
command = "python3"
args = ["/home/daniel/dev/coach-dev/mcp/server.py"]

[mcp_servers.coach-api.env]
COACH_MCP_ENV_FILE = "/home/daniel/.env/coach.env"
```

```sh
python3 mcp/smoke.py
python3 -m unittest tests.test_coach_api_mcp -v
```

## Dokumentation

| Dokument | Inhalt |
| --- | --- |
| [docs/OWNERSHIP-MAP.md](./docs/OWNERSHIP-MAP.md) | Wer welche Quelle besitzt |
| [docs/COACH-SERVER.md](./docs/COACH-SERVER.md) | Prozess, Routen, Umgebungsvariablen |
| [docs/COACH-ARCHITECTURE.md](./docs/COACH-ARCHITECTURE.md) | Shell, Releases, Submodule |
| [docs/COACH-AUTOMATIK.md](./docs/COACH-AUTOMATIK.md) | Entscheide, Puls und Trigger (Issues #45, #46) |
| [docs/COACH-PLAN-WORKFLOW.md](./docs/COACH-PLAN-WORKFLOW.md) | Plan-Editor und Pointer |
| [docs/COACH-CLI.md](./docs/COACH-CLI.md) | `bin/coach` |
| [AGENTS.md](./AGENTS.md) | Arbeitsregeln für dieses Repo |

## Code-Prüfungen

- `pnpm run tooling:check`: ESLint, Biome und Ruff zusammen; Knip bleibt ein separater Bericht (`pnpm run tooling:knip`).
- `pnpm run lint`: ESLint für `app/src/` und `workspace-ui/`.
- `pnpm run format:check`: Biome-Formatprüfung geänderter JS-/JSX-/TS-Dateien gegenüber `origin/master`.
- `pnpm run format`: dieselben Dateien mit Biome formatieren. Vorher `git fetch origin` für eine aktuelle Vergleichsbasis.
- `pnpm run lint:python`: Ruff 0.17.6 isoliert über `uvx`; keine globale Python-Installation nötig.

Biome formatiert, ESLint prüft JavaScript-Fehler, Ruff prüft Python-Syntax und
undefinierte Namen (`E9`, `F63`, `F7`, `F82`). Bestehender Python-Code wird
nicht automatisch umformatiert. Submodule, fremde Checkouts und lokale
Worktrees bleiben außerhalb des Ruff-Scopes. CI verwendet für Biome den
PR-Basiscommit bzw. den vorherigen Trunk-Commit und prüft Python mit derselben
festgelegten Ruff-Version und Konfiguration.
