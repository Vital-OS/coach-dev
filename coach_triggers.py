#!/usr/bin/env python3
"""coach_triggers — Überwachungsloop: Rhythmus-Lage erzeugt C-Suite-Entwürfe (Issue #46).

Der zweite Teil des Überwachungsloops: `coach_pulse.py` misst die Lage, dieses Modul
handelt daraus. Für jeden Klienten, dessen Lage „fällig" oder „überfällig" ist, wird
ein COO-Entwurf (`draft_checkin_reminder`) über die lokale Coach-API gestartet —
als `pending_approval` in der bestehenden HITL-Queue. Nichts geht an den Klienten.

Sperrfrist: Pro Klient wird frühestens alle `COOLDOWN_DAYS` Tage ein neuer Trigger
ausgelöst (State in ~/.local/state/coach/triggers.json). Sonst käme bei jedem Lauf
derselbe Check-in erneut. Ausnahme: Wird die Lage schlimmer (fällig → überfällig),
zählt das als neue Stufe und darf erneut auslösen.

Leitplanken: Entwürfe ersetzen keine Entscheidung — jeder Trigger endet in der Queue.
Keine Außenwirkung. Schwellenwerte stehen unten als Konstanten und sind direkt änderbar.

CLI (systemd-Timer, siehe systemd/coach-triggers.{service,timer}):

    python3 coach_triggers.py            # auslösen, Standard-API :9150
    python3 coach_triggers.py --dry-run  # nur zeigen, was passieren würde

Umgebung:
    COACH_API_URL          Basis der Coach-API (Default http://127.0.0.1:9150)
    COACH_TRIGGERS_STATE   State-Datei (Default ~/.local/state/coach/triggers.json)
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import date, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

VIENNA = ZoneInfo("Europe/Vienna")
TODAY = date.today

DEFAULT_API = "http://127.0.0.1:9150"
REQUEST_TIMEOUT = 30

# Regeln — bewusst als Konstanten direkt hier, Daniel kann sie ohne Framework ändern.
TRIGGER_STAGES = ("fällig", "überfällig")  # diese Lagen lösen aus (Reihenfolge = Eskalation)
COOLDOWN_DAYS = 7                          # Sperrfrist pro Klient und Stufe
ENGINE = "gemini"                          # günstig; Daniel kann den Entwurf in der Queue prüfen
SKILL = "draft_checkin_reminder"
WORKSPACE = "coo"


def state_path() -> Path:
    configured = os.environ.get("COACH_TRIGGERS_STATE")
    if configured:
        return Path(configured).expanduser().resolve()
    return (Path.home() / ".local" / "state" / "coach" / "triggers.json").resolve()


def load_state(path: Path) -> dict[str, Any]:
    if path.is_file():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except ValueError:
            pass
    return {"fired": {}}


def save_state(path: Path, state: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def _stage_rank(lage: str) -> int:
    try:
        return TRIGGER_STAGES.index(lage)
    except ValueError:
        return -1


def due_triggers(rhythm: list[dict[str, Any]], state: dict[str, Any], today: date) -> list[dict[str, Any]]:
    """Aus der Rhythmus-Liste die fälligen Auslöser bestimmen (rein, ohne I/O)."""
    fired = state.get("fired", {})
    out = []
    for entry in rhythm:
        lage = entry.get("lage")
        rank = _stage_rank(lage)
        if rank < 0:
            continue
        if entry.get("rolle") != "client":
            continue  # Testpersonen/Freunde sind Signale, keine Trigger (Praxisboard-Regel)
        key = entry.get("id")
        if not key:
            continue
        last = fired.get(key) or {}
        last_date = date.fromisoformat(last["date"]) if last.get("date") else None
        last_rank = _stage_rank(last.get("lage", ""))
        if last_date is not None:
            # Sperrfrist gilt pro Stufe; eine schlimmere Stufe darf früher erneut auslösen.
            if rank <= last_rank and (today - last_date).days < COOLDOWN_DAYS:
                continue
        out.append({
            "id": key,
            "lage": lage,
            "pauseTage": entry.get("pauseTage") or 0,
            "letzteEinheit": entry.get("letzteEinheit"),
        })
    return out


def start_run(api: str, trigger: dict[str, Any]) -> dict[str, Any]:
    url = api.rstrip("/") + "/api/csuite/runs"
    payload = {
        "workspaceId": WORKSPACE,
        "engine": ENGINE,
        "skillId": SKILL,
        "context": {
            "clientId": trigger["id"],
            "clientName": trigger["id"],
            "daysSince": trigger["pauseTage"],
            "channel": "auto",
        },
        "message": (
            f"Automatischer Trigger aus dem Rhythmus: Klient ist seit "
            f"{trigger['pauseTage']} Tagen ohne Einheit (Lage: {trigger['lage']}, "
            f"letzte Einheit: {trigger.get('letzteEinheit') or 'unbekannt'}). "
            "Erstelle einen ruhigen, persönlichen Check-in-Entwurf — kein Vorwurf, "
            "ein ehrliches Nachfragen, wie es läuft."
        ),
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as resp:
        return json.loads(resp.read().decode("utf-8"))


def run(api: str, dry_run: bool = False, today: date | None = None) -> dict[str, Any]:
    # Import lazy, damit die reinen Funktionen ohne den Mirror testbar bleiben.
    from coach_pulse import build_rhythm

    today = today or TODAY()
    rhythm = build_rhythm()  # Namen bleiben lokal; Trigger laufen ohnehin nur hier
    state = load_state(state_path())
    due = due_triggers(rhythm, state, today)

    result = {"due": len(due), "started": [], "errors": [], "skippedCooldown": 0}
    for trigger in due:
        if dry_run:
            result["started"].append({**trigger, "dry_run": True})
            continue
        try:
            run_info = start_run(api, trigger)
            result["started"].append({**trigger, "runId": run_info.get("id"), "title": run_info.get("title")})
            state.setdefault("fired", {})[trigger["id"]] = {
                "date": today.isoformat(),
                "lage": trigger["lage"],
                "runId": run_info.get("id"),
            }
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as exc:
            result["errors"].append({"id": trigger["id"], "error": str(exc)[:300]})

    state["lastRun"] = datetime.now(VIENNA).isoformat()
    if not dry_run:
        save_state(state_path(), state)
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--api", default=os.environ.get("COACH_API_URL", DEFAULT_API))
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    out = run(args.api, dry_run=args.dry_run)
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 1 if out["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
