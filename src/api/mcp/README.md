# Coach-API MCP

Stdio-MCP für die Coach-HTTP-API in diesem Repo (`src/api/server.py`,
standardmäßig `http://127.0.0.1:9150`). Gedacht für die Coding-Agenten auf
dem Laptop (Grok Build/Cursor, Codex, Claude Code, Antigravity, Vibe, Kimi).
Kein Dateisystem-, Fetch- oder GitHub-Server: nur Coach-Domäne.

`bin/coach-mcp` bleibt der schmale Stand (Rollentitel, Status, Klientenname).
Dieser Server liefert die fachlichen Routen.

Abhängigkeiten: Python 3.11+ aus der Standardbibliothek. Kein npm, kein npx.

## Start

Die Coach-API muss auf dem Laptop laufen (`bin/coach-server status` oder
`python3 src/api/server.py`). Danach:

```sh
python3 src/api/mcp/smoke.py
python3 src/api/mcp/smoke.py --live    # ruft zusätzlich coach_health auf
```

`src/api/mcp/smoke.py` spricht das MCP-Protokoll (initialize, tools/list) und druckt
die Werkzeugnamen. `--live` braucht die erreichbare API.

## Umgebungsvariablen

Keine Tokens und keine URLs mit Zugangsdaten im Code oder in der
MCP-Konfiguration. Der Prozess liest:

| Variable | Pflicht | Bedeutung |
| --- | --- | --- |
| `COACH_MCP_ENV_FILE` | nein | Pfad zu einer Env-Datei. Sonst wird `~/.env/coach.env` geladen, wenn die Datei existiert. Bereits gesetzte Variablen gewinnen. |
| `COACH_API` | nein | Basis-URL. Standard `http://127.0.0.1:9150`. Alias `COACH_API_BASE`. Ohne User, Passwort, Query. |
| `COACH_API_TOKEN` | nein | Wenn gesetzt, Header `Authorization: Bearer …`. Die lokale API auf :9150 braucht das im Normalfall nicht. |
| `COACH_UID` | nein | Standard-UID, wenn ein Werkzeug kein `uid` mitbekommt. Geht als `?uid=` raus (Feed und Entwürfe lesen nur das) und zusätzlich als `X-User-UID`. |

Beispiel `~/.env/coach.env` (Werte nicht ins Repo und nicht in die MCP-JSON):

```sh
COACH_API=http://127.0.0.1:9150
# COACH_API_TOKEN=
# COACH_UID=
```

Praxis-Routen (`/api/clients`, `/api/client/…`) und `/api/org/coaching`
lässt die Coach-API nur von Loopback oder Tailnet zu, nicht über den Funnel.

## Werkzeuge

Lesen, solange nichts anderes steht. Große Listen werden auf acht Einträge
gekürzt und mit `truncated: true` markiert.

| Werkzeug | API | Was zurückkommt |
| --- | --- | --- |
| `coach_health` | `GET /health` | Dienst, Port, ob Fitness, Fuel und Relax lokal hängen |
| `coach_practice_clients` | `GET /api/clients` | Praxis-Klienten: Workspace-ID, Name, Rolle, Status |
| `coach_practice_client` | `GET /api/client/{client_id}` | Ein Praxisprofil |
| `coach_client_plans` | `GET /api/client/{client_id}/plans` | Lokale Trainingspläne |
| `coach_client_plan` | `GET /api/client/{client_id}/plans/{plan_id}` | Ein Plan mit Inhalt |
| `coach_workout_logs` | `GET /api/client/{client_id}/workout/logs` | Fertige Einheiten, optional `days` (1–365) |
| `coach_fitness_clients` | `GET /fitness/clients` | Fitness-Registry: uid, Name, Slug |
| `coach_profiles` | `GET /fitness/coach/profiles` | Anzeigenamen der Fitness-UIDs |
| `coach_feed` | `GET /fitness/coach/feed` | Letzte Einheiten, optional `uid`, `limit` (Standard 20) |
| `coach_session` | `GET /session` | Ein Trainingstag, optional `date`, `uid`, `id` |
| `coach_session_history` | `GET /session/history` | Letzte Sessions, optional `uid`, `limit` (Standard 10) |
| `coach_journal_days` | `GET /journal/list` | Journal-Tage ohne Text |
| `coach_journal` | `GET /journal` | Freitext eines Tags, optional `date`, `uid` |
| `coach_inbox` | `GET /fitness/inbox` | Übungs-Entwürfe. Freigeben bleibt in der Inbox |
| `coach_assigned_plans` | `GET /fitness/coach/plans/{client_uid}` | Einer Firebase-UID zugewiesene Pläne |
| `coach_plan_progress` | `GET /fitness/coach/plans/{client_uid}/{plan_id}/progress` | Erledigte Übungen, optional `date` |
| `coach_weekly` | `GET /fitness/weekly` | Wochenbericht, `week` = `current` oder `YYYY-Www` |
| `coach_coverage` | `GET /coverage/detailed` | Muskelabdeckung, optional `uid`, `days` (Standard 7, max 90) |
| `coach_coaching_notes` | `GET /coaching-notes` | Katalog-Notizen, optional `tag` |
| `coach_coaching_note` | `GET /coaching-notes/{note_id}` | Eine Katalog-Notiz |
| `coach_product_signals` | `GET /coaching-notes/product-signals` | Offene Produkt-Reibung |
| `coach_checkins` | `GET /api/org/coaching` | Rhythmus mit Namen: ≤7 im Takt, 8–14 fällig, ≥15 überfällig |
| `coach_org_state` | `GET /api/org/state` | Dieselbe Lage anonym (K-/T-Kennungen) plus letzte Antworten |
| `coach_copilot_chat` | `POST /api/copilot/chat` | Der Sidechat der Zentrale: Frage plus Kontext an den Copilot, Antwort des lokalen Modells (`engine`, Standard `vibe`) |
| `coach_exercise_search` | `GET /exercises/search` | Katalogsuche, sonst wger. Pflicht `q` |
| `coach_plan_today` | `GET /plan/today` | Nächster Block nach der letzten Einheit |
| `coach_drafts` | `GET /fitness/coach/drafts` | Lücken-Entwürfe, optional `uid`, `status` |
| `coach_macrocycles` | `GET /fitness/coach/macrocycles/{client_uid}` | Zyklen mit `routineCount` |
| `coach_blocks` | `GET /blocks` | Push/Pull/Legs und Einheiten aus `plan.json` |
| `coach_feedback` | `POST /fitness/coach/feedback` | Speichert Feedback zur bestehenden Einheit. Optionales `confirm=false` bricht ab |
| `coach_create_client_plan` | `POST /api/client/{client}/plans` | Legt einen Planentwurf an |
| `coach_update_client_plan` | `PUT /api/client/{client}/plans/{plan}` | Speichert Planänderungen anhand von `expectedUpdatedAt` |
| `coach_release_client_plan` | `POST /api/client/{client}/plans/{plan}/versions` | Gibt eine Version anhand von `expectedUpdatedAt` frei |
| `coach_deliver_client_plan` | `POST /api/client/{client}/plans/{plan}/deliver` | Stellt die angegebene freigegebene Version in der Klienten-App bereit |
| `coach_review_checkin_draft` | `POST /fitness/coach/drafts/{draft_id}/review` | Markiert den Entwurf als freigegeben oder verworfen |

## Cursor / Grok Build

In `~/.cursor/mcp.json` nur den Pfad zur Env-Datei, keine Geheimnisse.
Passe das Home in den Beispielpfaden an, falls dein Login anders heißt.
Checkout auf dem Laptop: `~/.local/coach-dev`.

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

## Codex

In `~/.codex/config.toml`. Dieselbe Env-Datei, kein Token im Toml.

```toml
[mcp_servers.coach-api]
command = "python3"
args = ["/home/alpha/.local/coach-dev/src/api/mcp/server.py"]

[mcp_servers.coach-api.env]
COACH_MCP_ENV_FILE = "/home/alpha/.env/coach.env"
```

Dieselbe `command`/`args`-Zeile gilt für Claude Code, Antigravity, Vibe und
Kimi, sobald der Client einen stdio-MCP einträgt. Claude Code zum Beispiel:

```sh
claude mcp add coach-api -- python3 /home/alpha/.local/coach-dev/src/api/mcp/server.py
```

und `COACH_MCP_ENV_FILE` in der Umgebung des Clients.

## Prüfen

```sh
python3 -m unittest discover -s scripts/tests -p 'test_coach_api_mcp.py' -v
python3 src/api/mcp/smoke.py
```
