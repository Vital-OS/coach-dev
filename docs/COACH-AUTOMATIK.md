---
title: Coach Automatik — Entscheide, Puls, Trigger und Wochenplan
---

# Coach Automatik — Entscheide, Puls, Trigger und Wochenplan

Vier Module bilden den täglichen beziehungsweise wöchentlichen Kreis auf
localhost. Sie lesen lokale Quellen, erzeugen **nur Entwürfe** in der
C-Suite-Queue und gehen **niemals selbst nach außen**. Alles endet in
`pending_approval` und wartet auf die Freigabe durch den Coach.

Issues: #45 (Entscheide), #46 (Puls und Trigger), #47 (Wochenplan).

## Der Kreis

```text
ANTWORTEN.md  ──►  coach_decisions.py  ──►  C-Suite-Queue (pending_approval)
                                                 ▲
Firestore-Mirror  ──►  coach_pulse.py  ──►  COACH-PULSE.json (anonymisiert)
                               │                     │
                               ▼                     ▼
                       coach_triggers.py      coach_weekplan.py (montags)
                               │                     │
                               └──►  C-Suite-Queue (pending_approval)  ◄──┘
```

- **Entscheide rein:** Entscheide aus `ANTWORTEN.md` werden in Jobs
  geroutet (`coach_decisions.py`).
- **Lage messen:** Der Puls baut täglich den Lagestand (`coach_pulse.py`).
- **Regeln handeln:** Aus dem Puls feuern Trigger Entwürfe (`coach_triggers.py`).
- **Woche planen:** Montags verdichtet der Wochenplan alle Signale zu
  einem Entwurf (`coach_weekplan.py`).

## coach_decisions.py — Entscheide routen

Liest neue Entscheid-Zeilen aus `~/workspace/team/owner/ANTWORTEN.md`
(dasselbe Zeilenformat wie `coach_org.py`) und legt passende C-Suite-Runs an.

- **Routen:** `ROUTES`-Tabelle oben in der Datei. Standard:
  „Check-in" → Skill `draft_checkin_reminder`, „Follow-up" →
  `draft_followup_email`, „Vorbereitung" → `deep_dive_notes`
  (jeweils Workspace `coo`, Engine `gemini`).
- **Klientenerkennung:** aus dem Entscheid-Text nach dem Stichwort
  (`für|mit|bei <slug>`, sonst erster Bindestrich-Slug, sonst `fehlt`).
- **Nie routen:** zurückgewiesene Entscheide und nicht zuordenbare
  Zeilen (werden als Hinweis gelistet).
- **State:** `~/.local/state/coach/decisions.json` (atomar geschrieben).
  Nur erfolgreich gestartete Runs werden checkpointet — API-Fehler
  wiederholen sich beim nächsten Lauf.
- **CLI:** `python3 coach_decisions.py --dry-run` zeigt, was geroutet
  würde, ohne etwas anzulegen.

## coach_pulse.py — Lage messen

Baut den täglichen Lagestand und schreibt ihn mit `--write --anonymize`
nach `~/workspace/team/owner/COACH-PULSE.json` — **inklusive synchronem
Commit und Push** ins Workspace (nicht threaded: ein Daemon-Thread würde
beim Prozessende des oneshot-Service abgerissen, der Push ginge still
verloren).

- **Rhythmus:** aus `*/client.json` unter `CLIENTS_ROOT` (Default
  `~/.local/Klienten`, Filter `coach_visible`) plus
  `fitness_workout_logs_for_uid()` aus `coach_local_plans`. Laufende
  Einheiten (`running`, `started`, `draft` oder ohne `finished_at`)
  zählen nicht.
- **Schwellen (wie das Praxisboard in vos):**
  | Pause | Lage |
  | --- | --- |
  | ≤ 7 Tage | im Rhythmus |
  | 8–14 Tage | fällig |
  | ≥ 15 Tage | überfällig |
- **Queue:** Anzahl und ältester Run mit Status `pending_approval`
  (SQLite read-only, `~/.local/state/coach/csuite.sqlite3`).
  **Achtung Schema:** `runs` ist ein Key-Value-Store (`id`, `data` als
  JSON) — es gibt **keine** Spalte `status`. Manuelle Prüfung:
  ```bash
  python3 -c "import sqlite3,os; db=sqlite3.connect('file:'+os.path.expanduser('~/.local/state/coach/csuite.sqlite3')+'?mode=ro',uri=True); print(db.execute(\"select json_extract(data,'\$.status'),count(*) from runs group by 1\").fetchall())"
  ```
- **Entscheide:** offene/neue Entscheide aus `ANTWORTEN.md`.
- **Anonymisierung:** mit `--anonymize` werden Klienten zu `K-01, K-02 …`
  und Kontakte/Testpersonen zu `T-01, T-02 …` — Voraussetzung für den
  Rückfluss in die vos-Zentrale (vos#173).
- **CLI:** `python3 coach_pulse.py --anonymize` zeigt den Stand nur an.

## coach_triggers.py — Regeln → Entwürfe

Läuft nach dem Puls und erzeugt aus dem Rhythmus Check-in-Entwürfe.

- **Regeln (oben in der Datei editierbar):**
  - `TRIGGER_STAGES = ("fällig", "überfällig")` — nur diese Lagen feuern.
  - `COOLDOWN_DAYS = 7` — pro Klient und Stufe; kein Dauerfeuer.
  - **Eskalation** (fällig → überfällig) darf früher erneut feuern;
    **Deeskalation** (wieder trainiert) feuert nie.
  - Nur `rolle == "client"` triggert. Kontakte, Freunde und Testpersonen
    sind Signale, keine Trigger.
- **Ergebnis:** ein Run mit Skill `draft_checkin_reminder`
  (Workspace `coo`, Engine `gemini`), Kontext
  `{clientId, clientName, daysSince, channel: "auto"}` und einer
  ruhigen Nachrichtenvorlage — landet als Entwurf in
  `pending_approval`.
- **State:** `~/.local/state/coach/triggers.json`; nur erfolgreiche
  Starts werden markiert.
- **CLI:** `python3 coach_triggers.py --dry-run` listet die heute
  fälligen Trigger ohne Nebenwirkungen.

## coach_weekplan.py — Woche planen (montags)

Verdichtet einmal pro Woche alle Signale zu **einem** Wochenplan-Entwurf.

- **Quellen (alle readonly, fehlende Quellen = „keine Daten", nie erfunden):**
  - **Kalender:** feste Termine der Woche (Mo–So) via gog-CLI
    (Google Calendar, nur lesen). Kommando über `COACH_GOG_CMD`
    (Default `gog calendar events --json --from {from} --to {to}`;
    leer = Kalender deaktiviert). Jeder Fehler (gog fehlt, rc ≠ 0,
    kein JSON) wird zu „keine Daten" — der Plan bricht nie am Kalender.
  - COO: Klientensignale + Queue aus `COACH-PULSE.json`
  - CSO: `team/cso/CONTEXT.md` (offene Interessenten, Next-Steps)
  - CMO: `team/cmo/CONTEXT.md` (Creator-/Content-Blöcke)
  - CFO: `team/cfo/CONTEXT.md` (nur Abweichungen, kein Routineblock)
  - CTO: `team/cto/CONTEXT.md` (nur offene Betriebsprobleme)
- **Ergebnis:** ein Verdichtungs-Run (Workspace `coo`, Engine `gemini`)
  mit der Anweisung: eine ruhige Wochenübersicht nach Dringlichkeit,
  feste Termine zuerst, am Ende „Vorschlag Tagesblöcke" als einfache
  Liste — landet als `pending_approval` in der Queue.
- **Einmal pro Woche:** State `~/.local/state/coach/weekplan.json`
  merkt sich die ISO-Woche; ein zweiter Lauf in derselben Woche wird
  übersprungen.
- **Leitplanke:** Nichts wird ohne Freigabe in den Kalender geschrieben.
  Die Übernahme freigegebener Tagesblöcke in den Kalender ist ein
  separates, rückgängig machbares Opt-in (nicht Teil dieses Moduls).
- **CLI:** `python3 coach_weekplan.py --dry-run` zeigt die gesammelten
  Rubriken und den Prompt ohne Nebenwirkungen.

## systemd

| Timer | Zeiten | Läuft |
| --- | --- | --- |
| `coach-decisions.timer` | 06:15, 12:15, 18:15 | Entscheide routen |
| `coach-pulse.timer` | täglich 06:45 | `coach_pulse.py --write --anonymize` |
| `coach-triggers.timer` | täglich 06:55 | Trigger aus dem frischen Puls |
| `coach-weekplan.timer` | Montag 07:00 | Wochenplan-Entwurf aus frischem Puls |

Alle Timer: `Persistent=true` (Versäumtes wird nachgeholt). Reihenfolge
ist bewusst: erst Puls, dann Trigger, montags danach der Wochenplan.

```sh
cp systemd/coach-{decisions,pulse,triggers,weekplan}.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now coach-pulse.timer coach-triggers.timer coach-decisions.timer coach-weekplan.timer
systemctl --user list-timers 'coach-*'
```

Logs: `journalctl --user -u coach-pulse -u coach-triggers -u coach-decisions -u coach-weekplan`.

## Tests

```sh
python3 -m unittest tests.test_coach_decisions tests.test_coach_pulse tests.test_coach_triggers tests.test_coach_weekplan -v
```

Abgedeckt: Zeilen-Parsing, Routing-Regeln, Schwellen (identisch zum
Praxisboard), Anonymisierung, Cooldown, Eskalation/Deeskalation,
synchroner Commit/Push im Puls (kein Hintergrund-Thread), Wochenlogik
(Montag/ISO-Woche), Wochenplan-Dedup pro Woche, gog-Kalender (Format,
Fehlerpfade, Deaktivierung), Dry-Run- und Fehlerpfade.

## Leitplanken

- **Nichts geht automatisch raus.** Jeder Trigger, jede Route und jeder
  Wochenplan endet in der Queue; Versand passiert erst nach menschlicher
  Freigabe.
- **Kein Autopilot beim Wochenplan:** Er ist ein Vorschlag auf
  vorhandenen Daten — keine Zeiterfassung, keine Produktivitätsüberwachung,
  kein Kalender-Schreiben ohne Opt-in.
- **Anonymität nach außen:** `COACH-PULSE.json` ist K/T-anonymisiert
  und die einzige Schnittstelle Richtung vos.
- **Lesbar vor clever:** Schwellen, Routen und Regeln stehen als
  einfache Konstanten/Tabellen oben in den Dateien und sind ohne
  Programmierkenntnisse anpassbar.
