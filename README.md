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
| HTTP-Server | [`src/api/server.py`](./src/api/server.py) | Coach-API auf :9150: Catalog/Inbox, Fitness/Fuel/Relax-Integration und statische UIs |
| Katalog-CLI / Inbox | [`modules/backend/fitness/catalog/cli.py`](./modules/backend/fitness/catalog/cli.py) | Typer-CLI (`fitness-catalog`); Inbox-Befehle als Unterkommando `inbox` |
| Dispatcher | [`bin/coach`](./bin/coach) | `catalog`, `inbox`, `server`, `release` und weitere Werkzeuge |
| Plan-Editor | [`modules/plan`](./modules/plan) | Gepinntes Submodul; Coach baut ihn ein, besitzt ihn nicht |
| Coach-Portal | `src/app/` | Firebase-Build nach `dist-coach/` |
| Coach-Arbeitsplatz | `workspace-ui/` | Lokal: `dist-workspace/`; Vercel-Praxis: `dist-workspace-cloud/` |
| Katalog-UI | `catalog-ui/` | Build nach `dist-catalog/` (`pnpm run build:catalog-ui`) |
| Hosting | [`.firebaserc`](./.firebaserc), [`firebase.json`](./firebase.json) | Target `coach`, Site `vos-coach`, Ausgabeverzeichnis `dist-coach` |

`src/api/server.py` hört standardmäßig auf `127.0.0.1:9150` (`COACH_HOST` / `COACH_PORT`,
auch `--host` / `--port`). Die Unit [`systemd/coach-api.service`](./systemd/coach-api.service)
setzt dieselben Werte und trägt die Aliase `fitness-api.service` und `vital-hub.service`. Zusätzlich
bindet der Prozess die Alias-Ports `8788` und `5200` (`COACH_ALIAS_PORT`, Komma-Liste), sofern er nicht
auf `0` gesetzt ist. Liveness: `GET /health` und `GET /_coach/health`.

Unter `:9150` liegen die gebaute Katalog-UI auf `/` und `/catalog-ui/` sowie die
Coach-UI auf `/coach/`.

## Stack

- **Python:** FastAPI und Uvicorn. Server-Abhängigkeiten in
  [`requirements-server.txt`](./requirements-server.txt). Das Paket `fitness`
  (Katalog, API-Router, CLIs) steht in [`pyproject.toml`](./pyproject.toml)
  (Python ≥ 3.11, Poetry).
- **Frontend:** React und Vite 8. `pnpm-workspace.yaml` bündelt Coach und `modules/plan`; die übrigen Apps sind Gitlinks. VitalOS als Meta-Repo ist kein Coach-Workspace-Mitglied.
  Der Dev-Server lauscht auf Port **5902** und proxyt API-Pfade nach
  `http://localhost:9150`. Der Coach-Build enthält zusätzlich die Vue-Shell
  `src/app/coach-shell.html` und `src/app/coach.html`. Config: `src/app/vite.config.js`.
  Hub, Praxis, lokale Planung und C-Suite liegen in `workspace-ui/`.
  Details: [Workspace-Aufbau](docs/COACH-WORKSPACE-LAYOUT.md).

## Module und lokale Checkouts

Die CI nutzt die Gitlinks aus [`.gitmodules`](./.gitmodules):

| Pfad | Remote |
| --- | --- |
| `modules/plan` | `https://github.com/Vital-OS/plan-dev.git` |
| `modules/6pack` | `https://github.com/Vital-OS/6pack-dev.git` |
| `modules/fitness` | `https://github.com/Vital-OS/fitness-dev.git` |
| `modules/fuel` | `https://github.com/Vital-OS/fuel-dev.git` |
| `modules/journal` | `https://github.com/Vital-OS/journal-dev.git` |
| `modules/relax` | `https://github.com/Vital-OS/relax-dev.git` |
| `modules/skills` | `https://github.com/Vital-OS/skills-dev.git` |
| `modules/backend` | `https://github.com/Vital-OS/backend.git` |
| `modules/kb` | `https://github.com/Vital-OS/fitness.git` |
| `modules/free-exercise-db` | `https://github.com/yuhonas/free-exercise-db.git` |
| `modules/video-control` | `https://github.com/Vital-OS/video-control.git` |

`pnpm-workspace.yaml` bündelt den Coach-Root und `modules/plan`; die übrigen
Apps sind Gitlinks, aber nicht automatisch pnpm-Workspace-Mitglieder. Lokal
zeigen die Module als relative Symlinks auf die zentralen Checkouts. Die
Regeln für Gitlinks, Symlinks und Pulls stehen in [AGENTS.md](./AGENTS.md) und
[docs/LOKALE-MODULE.md](./docs/LOKALE-MODULE.md). Das VitalOS-Meta-Repo ist
kein Coach-Submodul.

## Schnittstellen

**Catalog / Inbox im selben Prozess.** `attach_fitness_api()` hängt die Router
aus `fitness.api` direkt an die Coach-App: Sessions, Journal, Exercises,
Coaching, Pläne, Workouts, Anatomie und die Inbox unter `/fitness/inbox`
(`exercises.py` bindet `exercises_inbox` ein). Dafür gibt es keinen separaten
Upstream-Port.

**`/fitness-api` aus `modules/backend/`.** `load_fitness_app()` lädt
`fitness/api/app.py` aus dem Backend-Checkout und mountet es unter `/fitness-api`.
Default: `COACH_FITNESS_BACKEND_ROOT=~/.local/coach-dev/modules/backend`.
Fehlt die Datei, startet Coach ohne diesen Mount. Die tatsächlich laufende Unit
kann den Pfad über `COACH_FITNESS_BACKEND_ROOT` überschreiben.

**Fuel.** `attach_fuel_api()` mountet `/api/fuel` und `/fuel-api` aus
`modules/backend/fuel`. Je nach geladener Unit läuft Fuel in-process oder als
Worker; optionale Proxys stehen in der jeweils verwendeten
`coach-backends.json` bzw. `COACH_<NAME>_API_URL`.

**Relax**, wenn vorhanden: der Loader `modules/backend/relax_api.py` bindet die
FastAPI-`app` unter `/api/relax` und `/relax-api` ein. Fehlt die Datei oder die
Relax-Quelle, entfallen die Routen.

## Lokal starten

```sh
pnpm install
python3 -m venv .venv
.venv/bin/pip install -r requirements-server.txt

pnpm run build:catalog-ui    # dist-catalog/; Quelle catalog-ui/ (oder COACH_CATALOG_SOURCE)
.venv/bin/python src/api/server.py   # 127.0.0.1:9150

# liegt FastAPI im aufgerufenen python3:
pnpm start                    # python3 src/api/server.py
pnpm run server:dev           # python3 src/api/server.py --reload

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
dieselbe Typer-App. `src/api/coach_cli.py` startet den Dispatcher mit dem
Passenden Importpfad; der Fitness-Quelltext liegt über den Backend-Link unter
`modules/backend/fitness/`. Details: [docs/COACH-CLI.md](./docs/COACH-CLI.md).

## Deploy

Firebase-Projekt `fitness-aos`, nur Hosting-Target `coach` (Site `vos-coach`,
öffentlich `https://vos-coach.web.app` — diese URL prüft
[`bin/coach-release`](./bin/coach-release)). Firestore-Regeln stehen nicht in
`firebase.json` und werden von hier nicht ausgerollt.

```sh
pnpm run build:firebase:coach   # vite --config src/app/vite.config.js --mode coach → dist-coach/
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

`src/api/mcp/server.py` ist ein stdio-MCP (nur Python-Standardbibliothek) auf die
lokale Coach-API `:9150`: Klienten, Sessions, Journal, Pläne, Inbox,
Check-in-Rhythmus. `bin/coach-mcp` bleibt der schmale Rollenstand.
Details und die Werkzeugtabelle: [src/api/mcp/README.md](./src/api/mcp/README.md).

Geheimnisse stehen in `~/.env/coach.env` (`COACH_API`, optional
`COACH_API_TOKEN`, `COACH_UID`), nicht in der Client-Konfiguration.
Die absolute Pfadbeispiele unten verwenden das aktuelle Home `/home/alpha`.

`~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "coach-api": {
      "command": "python3",
      "args": ["/home/alpha/.local/coach-dev/src/api/mcp/server.py"],
      "env": {
        "COACH_MCP_ENV_FILE": "/home/alpha/.env/coach.env"
      }
    }
  }
}
```

`~/.codex/config.toml`:

```toml
[mcp_servers.coach-api]
command = "python3"
args = ["/home/alpha/.local/coach-dev/src/api/mcp/server.py"]

[mcp_servers.coach-api.env]
COACH_MCP_ENV_FILE = "/home/alpha/.env/coach.env"
```

```sh
python3 src/api/mcp/smoke.py
python3 -m unittest discover -s scripts/tests -p 'test_coach_api_mcp.py' -v
```

## Dokumentation

| Dokument | Inhalt |
| --- | --- |
| [docs/OWNERSHIP-MAP.md](./docs/OWNERSHIP-MAP.md) | Wer welche Quelle besitzt |
| [docs/COACH-SERVER.md](./docs/COACH-SERVER.md) | Prozess, Routen, Umgebungsvariablen |
| [docs/COACH-ARCHITECTURE.md](./docs/COACH-ARCHITECTURE.md) | Historischer Architektur-Bestand (datiert) |
| [docs/COACH-AUTOMATIK.md](./docs/COACH-AUTOMATIK.md) | Entscheide, Puls und Trigger (Issues #45, #46) |
| [docs/COACH-PLAN-WORKFLOW.md](./docs/COACH-PLAN-WORKFLOW.md) | Plan-Editor und Pointer |
| [docs/COACH-CLI.md](./docs/COACH-CLI.md) | `bin/coach` |
| [AGENTS.md](./AGENTS.md) | Arbeitsregeln für dieses Repo |

## Code-Prüfungen

- `pnpm run tooling:check`: ESLint, Biome und Ruff zusammen; Knip bleibt ein separater Bericht (`pnpm run tooling:knip`).
- `pnpm run lint`: ESLint für `src/app/src/` und `workspace-ui/`.
- `pnpm run format:check`: Biome-Formatprüfung geänderter JS-/JSX-/TS-Dateien gegenüber `origin/master`.
- `pnpm run format`: dieselben Dateien mit Biome formatieren. Vorher `git fetch origin` für eine aktuelle Vergleichsbasis.
- `pnpm run lint:python`: Ruff 0.17.6 isoliert über `uvx`; keine globale Python-Installation nötig.

Biome formatiert, ESLint prüft JavaScript-Fehler, Ruff prüft Python-Syntax und
undefinierte Namen (`E9`, `F63`, `F7`, `F82`). Bestehender Python-Code wird
nicht automatisch umformatiert. Submodule, fremde Checkouts und lokale
Worktrees bleiben außerhalb des Ruff-Scopes. CI verwendet für Biome den
PR-Basiscommit bzw. den vorherigen Trunk-Commit und prüft Python mit derselben
festgelegten Ruff-Version und Konfiguration.
