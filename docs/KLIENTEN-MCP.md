# Klienten-Werkzeuge im coach-mcp

Stand 2026-12-23. `bin/coach-mcp` (stdio) spricht nur mit der Loopback-`coach-api` und reicht die `klienten_*`-Werkzeuge an
`/api/stammdaten` weiter. Die Werkzeugliste kommt aus `clientctl.registry` (`~/.local/Klienten/lib`, `CLIENTCTL_LIB`), dieselbe wie beim
Bootstrap-Server `klienten` (`~/.local/Klienten/bin/klienten-mcp`). Übersicht und Regeln: `~/.local/Klienten/MCP.md`.

## Abbildung Werkzeug → Route

`src/api/coach_mcp.py` (`call_klienten`) → `src/api/coach_stammdaten.py` (Router `/api/stammdaten`, nur lokal).

| Werkzeug | Route |
| --- | --- |
| `klienten_list` / `klienten_show` / `klienten_fields` / `klienten_path` | `GET /api/stammdaten`, `/{id}`, `/fields`, `/root` bzw. `/{id}/path` |
| `klienten_create` / `klienten_set` | `POST /api/stammdaten`, `PATCH /api/stammdaten/{id}` |
| `klienten_rename` / `klienten_delete` | `POST /{id}/rename`, `POST /{id}/delete` (`apply`) |
| `klienten_workout` | `POST /{id}/workout` |
| `klienten_briefing` | `GET /{id}/briefing?days=14` |
| `klienten_overdue` | `GET /overdue?days=14&include_contacts=false` |

`briefing` und `overdue` sind nur lesend. Sie gehen über `clientctl.insight` und rufen das eigenständige `praxis … --json` auf
(`PRAXIS_BIN` oder `~/.dotfiles/bin/praxis`); unbekannter Klient → 404, `praxis` nicht erreichbar oder Fehler → 502.
`/overdue` steht vor `/{client_id}` im Router, damit der Pfad nicht als Klienten-ID gelesen wird.

## Neues klienten_*-Werkzeug

1. Registry-Eintrag und CLI-Befehl in `~/.local/Klienten/lib/clientctl` (Sync-Test).
2. Handler in `clientctl/mcp.py`.
3. Route in `coach_stammdaten.py` und Zweig in `call_klienten` — sonst steht das Werkzeug in der Liste, der Aufruf scheitert mit „Unbekanntes klienten-Werkzeug".
4. Test in `scripts/tests/test_stammdaten.py`.

## Prüfen

```bash
python3 -m pytest scripts/tests/test_stammdaten.py -q
```

Gegen eine Wegwerf-Instanz ohne den laufenden Dienst anzufassen: Router in eine Mini-FastAPI-App einhängen (`create_router()`), mit
`uvicorn` auf einem freien Port starten und `COACH_API=http://127.0.0.1:<port> bin/coach-mcp` dagegen sprechen lassen.

## Hinweis zum laufenden Dienst

Neue Routen sind erst nach einem Neustart von `coach-api.service` (`coach api restart`) live. Bis dahin beantwortet der Dienst
`/api/stammdaten/<id>/briefing` mit der Frontend-Fangseite (HTML, Status 200) und `/api/stammdaten/overdue` mit 404.
Außerdem: `bin/coach` und `bin/coach-mcp` setzen `src/api` selbst in den Importpfad (seit 2026-12-23).
