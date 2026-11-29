#!/usr/bin/env python3
"""coach_weekplan — Montags ein einziger Wochenplan-Entwurf in der Queue (Issue #47).

Sammelt die Signale der Workspace-Kontexte und verdichtet sie zu EINER
Queue-Karte — nicht sechs Berichte. Daniel gibt frei oder passt an; nichts wird
ohne Freigabe in den Kalender geschrieben.

Quellen (alle lokal/readonly, kein Schreibzugriff nach außen):
- Kalender: feste Termine der Woche via gog-CLI (Google Calendar, nur lesen)
- COO:   Klientensignale aus COACH-PULSE.json (Rhythmus, überfällig/fällig) + Queue-Stand
- CSO:   offene Interessenten / Next-Steps aus der CSO-Workspace-Notiz (optional)
- CMO:   geplante Content-/Creator-Blöcke (optional)
- CFO:   nur Abweichungen vom Monatsziel (optional, kein Routineblock)
- CTO:   nur offene Betriebsprobleme (optional)

Der Verdichtungs-Prompt geht an einen C-Suite-Run (Workspace coo, Engine gemini)
und landet wie alles andere als `pending_approval` in der Queue. Erst nach
Daniels Freigabe kann (opt-in, separater Schritt) etwas in den Kalender zurück.

CLI (systemd-Timer, siehe systemd/coach-weekplan.{service,timer}):
    python3 coach_weekplan.py            # Entwurf erzeugen (Standard-API :9150)
    python3 coach_weekplan.py --dry-run  # nur zeigen, was gesammelt würde

Umgebung:
    COACH_API_URL        Basis der Coach-API (Default http://127.0.0.1:9150)
    COACH_WORKSPACE_DIR  Workspace-Root (Default ~/workspace)
    COACH_WEEKPLAN_STATE State-Datei (Default ~/.local/state/coach/weekplan.json)
    COACH_GOG_CMD        Kalender-Kommando, muss JSON ausgeben
                         (Default "gog calendar events --json --from {from} --to {to}";
                         {from}/{to} werden als ISO-Datum ersetzt; leer = kein Kalender)
"""
from __future__ import annotations

import argparse
import json
import os
import shlex
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

VIENNA = ZoneInfo("Europe/Vienna")
TODAY = date.today

DEFAULT_API = "http://127.0.0.1:9150"
REQUEST_TIMEOUT = 60
GOG_TIMEOUT = 30

ENGINE = "gemini"
WORKSPACE = "coo"
SKILL = "deep_dive_notes"  # Analyse ohne Außenwirkung; Verdichtung bleibt intern

# Wo die optionalen Workspace-Kontexte liegen (relativ zum workspace_root()).
# Fehlt eine Datei, wird die Rubrik als „keine Daten" markiert — nie erfunden.
CONTEXT_FILES = {
    "cso": "team/cso/CONTEXT.md",
    "cmo": "team/cmo/CONTEXT.md",
    "cfo": "team/cfo/CONTEXT.md",
    "cto": "team/cto/CONTEXT.md",
}
MAX_CONTEXT_CHARS = 3000   # pro Rubrik gekürzt, damit der Prompt lesbar bleibt
MAX_EVENTS = 30            # feste Termine der Woche, hart gedeckelt
DEFAULT_GOG_CMD = "gog calendar events --json --from {from} --to {to}"

WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]


def workspace_root() -> Path:
    configured = os.environ.get("COACH_WORKSPACE_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    return (Path.home() / "workspace").resolve()


def state_path() -> Path:
    configured = os.environ.get("COACH_WEEKPLAN_STATE")
    if configured:
        return Path(configured).expanduser().resolve()
    return (Path.home() / ".local" / "state" / "coach" / "weekplan.json").resolve()


def load_state(path: Path) -> dict[str, Any]:
    if path.is_file():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except ValueError:
            pass
    return {"issued": {}}


def save_state(path: Path, state: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def week_monday(today: date) -> date:
    return today - timedelta(days=today.weekday())


def iso_week(today: date) -> str:
    y, w, _ = today.isocalendar()
    return f"{y}-W{w:02d}"


def _read_pulse(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except ValueError:
        return None


# ---------------------------------------------------------------- Kalender

def gog_command() -> list[str] | None:
    """Kalender-Kommando aus der Umgebung; leer = Kalender deaktiviert."""
    cmd = os.environ.get("COACH_GOG_CMD", DEFAULT_GOG_CMD).strip()
    if not cmd:
        return None
    return shlex.split(cmd)


def _parse_event_time(value: Any) -> datetime | None:
    """gog/Google liefert entweder {dateTime|date: ...} oder einen rohen String."""
    if isinstance(value, dict):
        value = value.get("dateTime") or value.get("date")
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    if parsed.tzinfo:
        return parsed.astimezone(VIENNA)
    return parsed.replace(tzinfo=VIENNA)  # Datum ohne Zeitzone = lokaler Termin


def _format_event(event: dict[str, Any]) -> str | None:
    start = _parse_event_time(event.get("start"))
    if not start:
        return None
    end = _parse_event_time(event.get("end"))
    title = str(event.get("summary") or event.get("title") or "(ohne Titel)").strip()
    day = WEEKDAYS[start.weekday()]
    is_allday = not (isinstance(event.get("start"), dict) and event["start"].get("dateTime")) \
        and "T" not in str(event.get("start") or "")
    if is_allday or (start.hour == 0 and start.minute == 0 and (not end or end.date() != start.date())):
        return f"{day} {start.strftime('%d.%m.')} ganztägig — {title}"
    span = start.strftime("%H:%M")
    if end and end.date() == start.date():
        span += f"–{end.strftime('%H:%M')}"
    return f"{day} {start.strftime('%d.%m.')} {span} — {title}"


def fetch_calendar(monday: date, cmd: list[str] | None = None) -> dict[str, Any]:
    """Feste Termine der Woche (Mo–So) via gog. Rein lesend; Fehler = keine Daten."""
    cmd = cmd if cmd is not None else gog_command()
    if not cmd:
        return {"available": False, "hinweis": "COACH_GOG_CMD leer — Kalender deaktiviert"}
    sunday = monday + timedelta(days=6)
    argv = [part.replace("{from}", monday.isoformat()).replace("{to}", sunday.isoformat()) for part in cmd]
    try:
        proc = subprocess.run(argv, capture_output=True, timeout=GOG_TIMEOUT)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {"available": False, "hinweis": f"gog nicht erreichbar ({exc.__class__.__name__})"}
    if proc.returncode != 0:
        return {"available": False, "hinweis": f"gog rc={proc.returncode}"}
    try:
        raw = json.loads(proc.stdout.decode("utf-8"))
    except ValueError:
        return {"available": False, "hinweis": "gog gab kein JSON"}
    events = raw.get("events") if isinstance(raw, dict) else raw
    if not isinstance(events, list):
        return {"available": False, "hinweis": "unerwartetes gog-Format"}
    lines = []
    for event in events:
        if isinstance(event, dict):
            line = _format_event(event)
            if line:
                lines.append(line)
    return {"available": True, "termine": lines[:MAX_EVENTS], "anzahl": len(lines)}


# ---------------------------------------------------------------- Sammeln

def collect_coo(pulse: dict[str, Any] | None) -> dict[str, Any]:
    """COO-Rubrik: Klientensignale + Queue aus dem Puls. Anonyme IDs sind ok."""
    if not pulse:
        return {"available": False, "hinweis": "COACH-PULSE.json fehlt — kein Puls-Lauf?"}
    rhythmus = pulse.get("rhythmus") or []
    due = [r for r in rhythmus if r.get("lage") in {"fällig", "überfällig"}]
    queue = pulse.get("queue") or {}
    return {
        "available": True,
        "stand": pulse.get("stand"),
        "ueberfaellig": sum(1 for r in rhythmus if r.get("lage") == "überfällig"),
        "faellig": sum(1 for r in rhythmus if r.get("lage") == "fällig"),
        "signale": [
            f"{r.get('id')}: {r.get('lage')} ({r.get('pauseTage')} Tage, letzte {r.get('letzteEinheit')})"
            for r in due
        ],
        "queuePending": queue.get("pendingApproval"),
    }


def _read_context(root: Path, rel: str) -> str | None:
    p = root / rel
    if not p.is_file():
        return None
    try:
        text = p.read_text(encoding="utf-8").strip()
    except OSError:
        return None
    if not text:
        return None
    return text[:MAX_CONTEXT_CHARS]


def collect(root: Path | None = None, monday: date | None = None) -> dict[str, Any]:
    root = root or workspace_root()
    monday = monday or week_monday(TODAY())
    pulse = _read_pulse(root / "team" / "owner" / "COACH-PULSE.json")
    sections: dict[str, Any] = {
        "kalender": fetch_calendar(monday),
        "coo": collect_coo(pulse),
    }
    for role, rel in CONTEXT_FILES.items():
        text = _read_context(root, rel)
        sections[role] = {"available": text is not None, "kontext": text}
    return sections


def build_prompt(sections: dict[str, Any], week: str, monday: date) -> str:
    lines = [
        f"Erstelle den Wochenplan-Entwurf für {week} (Woche ab {monday.isoformat()}).",
        "Verdichte die folgenden Signale zu EINER klaren, ruhigen Wochenübersicht —",
        "Reihenfolge nach Dringlichkeit, feste Termine zuerst, dann fällige Klienten-",
        "Signale, dann Interessenten-Next-Steps, dann Creator-/Fokusblöcke, dann",
        "nur Abweichungen (CFO) bzw. offene Betriebsprobleme (CTO), falls vorhanden.",
        "Maximal ~15 Zeilen. Keine Erfindungen: fehlt eine Rubrik, sag 'keine Daten'.",
        "Ende mit einem Abschnitt 'Vorschlag Tagesblöcke' als einfache Liste",
        "(Tag — Block — Zweck), die Daniel freigeben oder anpassen kann.",
        "",
        "## Feste Termine (Kalender)",
    ]
    kal = sections.get("kalender", {})
    if kal.get("available"):
        for t in kal.get("termine", []):
            lines.append(f"- {t}")
        if not kal.get("termine"):
            lines.append("- keine festen Termine diese Woche")
    else:
        lines.append(f"keine Daten ({kal.get('hinweis')})")
    lines.append("")
    lines.append("## COO (Klienten & Queue)")
    coo = sections.get("coo", {})
    if coo.get("available"):
        lines.append(f"Puls-Stand: {coo.get('stand')}; überfällig: {coo.get('ueberfaellig')}, fällig: {coo.get('faellig')}, Queue pending: {coo.get('queuePending')}")
        for s in coo.get("signale", []):
            lines.append(f"- {s}")
        if not coo.get("signale"):
            lines.append("- keine fälligen/überfälligen Klienten")
    else:
        lines.append(f"keine Daten ({coo.get('hinweis')})")
    for role, label in (("cso", "CSO (Interessenten)"), ("cmo", "CMO/Creator"), ("cfo", "CFO (nur Abweichungen)"), ("cto", "CTO (nur Betriebsprobleme)")):
        lines.append("")
        lines.append(f"## {label}")
        sec = sections.get(role, {})
        if sec.get("available"):
            lines.append(sec["kontext"])
        else:
            lines.append("keine Daten")
    return "\n".join(lines)


def start_run(api: str, prompt: str, week: str) -> dict[str, Any]:
    url = api.rstrip("/") + "/api/csuite/runs"
    payload = {
        "workspaceId": WORKSPACE,
        "engine": ENGINE,
        "skillId": SKILL,
        "context": {
            "clientId": "wochenplan",
            "clientName": f"Wochenplan {week}",
            "focus": "Wochenplan-Verdichtung",
        },
        "message": prompt,
        "title": f"Wochenplan-Entwurf {week}",
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as resp:
        return json.loads(resp.read().decode("utf-8"))


def run(api: str, dry_run: bool = False, today: date | None = None, root: Path | None = None) -> dict[str, Any]:
    today = today or TODAY()
    monday = week_monday(today)
    week = iso_week(monday)
    state = load_state(state_path())

    result: dict[str, Any] = {"week": week, "monday": monday.isoformat(), "issued": False, "errors": []}

    # Schon für diese Woche erzeugt? Dann nicht noch einmal (außer dry-run zeigt es nur).
    if state.get("issued", {}).get(week) and not dry_run:
        result["skipped"] = "bereits erzeugt"
        result["runId"] = state["issued"][week].get("runId")
        return result

    sections = collect(root, monday)
    prompt = build_prompt(sections, week, monday)
    result["sections"] = {k: v.get("available") for k, v in sections.items()}

    if dry_run:
        result["promptPreview"] = prompt[:800]
        result["issued"] = True
        result["dry_run"] = True
        return result

    try:
        info = start_run(api, prompt, week)
        result["issued"] = True
        result["runId"] = info.get("id")
        state.setdefault("issued", {})[week] = {"date": today.isoformat(), "runId": info.get("id")}
        save_state(state_path(), state)
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as exc:
        result["errors"].append(str(exc)[:300])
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
