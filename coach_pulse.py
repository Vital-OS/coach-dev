#!/usr/bin/env python3
"""coach_pulse — VitalOS-Rückfluss: Rhythmus aus dem lokalen Fitness-Mirror + Queue-Stand.

Liest ausschließlich lokale Spiegeldaten (der eigentliche Firestore-Pull läuft über
`fitness sync` / `/firestore/pull-workout-logs` bzw. coach_sixpack.py — hier wird nichts
nach Firestore geschrieben und nichts neu geholt):

- Klienten aus `~/.local/Klienten/*/client.json` (wie coach_local_plans.clients_root())
- Trainingsdaten aus dem lokalen Fitness-Mirror (`fitness_workout_logs_for_uid`)
- Queue-Stand aus der C-Suite-SQLite (`coach_csuite_runtime`, optional)
- letzte Entscheide aus ANTWORTEN.md (Parsing ohne coach_org-Import, kein FastAPI nötig)

Ergebnis als JSON auf stdout oder per `--write` nach
`~/workspace/team/owner/COACH-PULSE.json` — von dort kann vos (#173) es als
Zentrale-Quelle lesen. Anonyme Ausgabe mit `--anonymize` (K-01/T-01…, keine Namen).

CLI:
    python3 coach_pulse.py                  # JSON auf stdout
    python3 coach_pulse.py --anonymize      # ohne Namen (für vos/öffentliche Nähe)
    python3 coach_pulse.py --write          # nach COACH-PULSE.json + git commit + push (synchron)
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import subprocess
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

VIENNA = ZoneInfo("Europe/Vienna")
TODAY = date.today

# Schwellen wie im Praxisboard (vos coaching/DASHBOARD.md): bis 7 im Rhythmus, 8–14 fällig, ab 15 überfällig.
RHYTHM_OK = 7
RHYTHM_DUE = 14

# Laufende/unfertige Einheiten zählen nicht als abgeschlossenes Training.
INCOMPLETE_STATES = {"running", "started", "draft"}


def clients_root() -> Path:
    if os.environ.get("CLIENTS_ROOT"):
        return Path(os.environ["CLIENTS_ROOT"]).expanduser()
    return Path.home() / ".local" / "Klienten"


def workspace_root() -> Path:
    configured = os.environ.get("COACH_WORKSPACE_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    return (Path.home() / "workspace").resolve()


def _read_profiles(root: Path) -> list[dict[str, Any]]:
    rows = []
    if not root.is_dir():
        return rows
    for profile_path in sorted(root.glob("*/client.json")):
        try:
            profile = json.loads(profile_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(profile, dict):
            continue
        status = str(profile.get("status") or "")
        role = profile.get("role") or ("contact" if status in {"freund", "interessent", "lead", "kontakt"} else "client")
        if role not in {"client", "contact"} or profile.get("coach_visible") is False:
            continue
        uids = list(profile.get("firebase_uids") if isinstance(profile.get("firebase_uids"), list) else [])
        if profile.get("firebase_uid"):
            uids.append(profile["firebase_uid"])
        rows.append({
            "id": profile_path.parent.name,
            "name": profile.get("name") or profile.get("displayName") or profile_path.parent.name,
            "role": role,
            "status": status,
            "uids": sorted({u for u in uids if isinstance(u, str) and u}),
        })
    return rows


def _parse_ts(value: Any) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def _is_finished(row: dict[str, Any]) -> bool:
    """Eine Einheit zählt nur, wenn sie beendet und nicht im Entwurfs-/Laufzustand ist."""
    if not isinstance(row, dict) or not row.get("finished_at"):
        return False
    if row.get("sessionState") in INCOMPLETE_STATES:
        return False
    return _parse_ts(row.get("finished_at")) is not None


def _workouts_for(uids: list[str]) -> list[dict[str, Any]]:
    """Trainingsdaten aus dem lokalen Mirror; Import lazy, damit Tests ohne Repo-Code laufen."""
    from coach_local_plans import fitness_workout_logs_for_uid
    merged: dict[str, dict[str, Any]] = {}
    for uid in uids:
        try:
            records, available, _ = fitness_workout_logs_for_uid(uid)
        except (ValueError, OSError, KeyError):
            continue
        if not available:
            continue
        for row in records:
            if _is_finished(row):
                merged[str(row.get("id"))] = row
    return sorted(merged.values(), key=lambda r: str(r.get("finished_at") or ""), reverse=True)


def _rhythm(workouts: list[dict[str, Any]], today: date) -> dict[str, Any]:
    # Auch hier filtern: _rhythm muss alleinstehend korrekt sein (Tests, künftige Aufrufer).
    finished = [row for row in workouts if _is_finished(row)]
    days = {
        _parse_ts(row.get("finished_at")).astimezone(VIENNA).date()  # type: ignore[union-attr]  # _is_finished garantiert den Timestamp
        for row in finished
    }
    units = len(finished)
    last = max(days) if days else None
    pause = (today - last).days if last else None
    first = min(days) if days else None
    span_weeks = max(((today - first).days / 7) if first else 0, 1 / 7)
    per_week = round(units / span_weeks, 1) if days else 0.0
    if pause is None:
        lage = "keine Einheit"
    elif pause <= RHYTHM_OK:
        lage = "im Rhythmus"
    elif pause <= RHYTHM_DUE:
        lage = "fällig"
    else:
        lage = "überfällig"
    return {
        "einheiten": units,
        "proWoche": per_week,
        "letzteEinheit": last.isoformat() if last else None,
        "pauseTage": pause,
        "lage": lage,
    }


def build_rhythm(root: Path | None = None, today: date | None = None, anonymize: bool = False) -> list[dict[str, Any]]:
    today = today or TODAY()
    rows = []
    counters = {"client": 0, "contact": 0}
    for profile in _read_profiles(root or clients_root()):
        workouts = _workouts_for(profile["uids"]) if profile["uids"] else []
        rhythm = _rhythm(workouts, today)
        counters["client" if profile["role"] == "client" else "contact"] += 1
        entry = {
            "id": profile["id"],
            "rolle": profile["role"],
            "status": profile["status"],
            **rhythm,
        }
        if anonymize:
            prefix = "K" if profile["role"] == "client" else "T"
            entry["id"] = f"{prefix}-{counters['client' if profile['role'] == 'client' else 'contact']:02d}"
        else:
            entry["name"] = profile["name"]
        rows.append(entry)
    order = {"überfällig": 0, "fällig": 1, "keine Einheit": 2, "im Rhythmus": 3}
    rows.sort(key=lambda r: (order.get(r["lage"], 9), -(r["pauseTage"] or 0)))
    return rows


def queue_state(db_path: Path | None = None) -> dict[str, Any]:
    path = db_path or Path(os.environ.get("COACH_CSUITE_DB", Path.home() / ".local/state/coach/csuite.sqlite3"))
    if not path.is_file():
        return {"available": False}
    try:
        conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=5)
        try:
            rows = conn.execute("SELECT data FROM runs").fetchall()
        finally:
            conn.close()
    except (sqlite3.Error, OSError):
        return {"available": False}
    items = []
    for (raw,) in rows:
        try:
            items.append(json.loads(raw))
        except ValueError:
            continue
    pending = [i for i in items if i.get("status") == "pending_approval"]
    oldest = min((i.get("createdAt") for i in pending), default=None)
    return {
        "available": True,
        "pendingApproval": len(pending),
        "oldestPendingAt": oldest,
        "runs": len(items),
    }


_ENTRY = re.compile(r"^- (\d{4}-\d{2}-\d{2} \d{2}:\d{2}) · (Entscheid|Zeile)(?: ([a-z0-9-]+))?: (.*)$")


def decisions_state(path: Path | None = None, limit: int = 5) -> dict[str, Any]:
    """Letzte Zeilen aus ANTWORTEN.md — bewusst ohne coach_org-Import (kein FastAPI nötig)."""
    path = path or (workspace_root() / "team" / "owner" / "ANTWORTEN.md")
    if not path.is_file():
        return {"available": False, "recent": []}
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        m = _ENTRY.match(line)
        if m:
            rows.append({"at": m[1], "kind": m[2], "id": m[3], "text": m[4][:160]})
    return {"available": True, "recent": rows[-limit:][::-1], "total": len(rows)}


def build(anonymize: bool = False) -> dict[str, Any]:
    now = datetime.now(VIENNA)
    return {
        "stand": now.strftime("%Y-%m-%d"),
        "standZeit": now.isoformat(),
        "quelle": "coach-dev coach_pulse.py (lokale Spiegel, kein Firestore-Schreibzugriff)",
        "rhythmus": build_rhythm(anonymize=anonymize),
        "queue": queue_state(),
        "entscheide": decisions_state(),
    }


def copilot_pulse() -> dict[str, Any]:
    """Anonymisierter Puls für den Zentrale-Copilot und den lokalen MCP."""
    pulse = build(anonymize=True)
    pulse["hinweis"] = "Rhythmus mit K- und T-Kennungen, ohne Klarnamen."
    rhythm = list(pulse.get("rhythmus") or [])
    while rhythm and len(json.dumps(pulse, ensure_ascii=False)) > 8000:
        rhythm.pop()
        pulse["rhythmus"] = rhythm
        pulse["gekuerzt"] = True
    return pulse


def _commit_and_push(path: Path, message: str) -> bool:
    """Commit + push **synchron** — bewusst KEIN Thread.

    Anders als coach_org.py (FastAPI-Handler: Antwort soll nicht auf git warten)
    ist dies ein Batch-Skript (systemd Type=oneshot): Ein Daemon-Thread würde beim
    Prozessende abgerissen und der Push ginge still verloren (Beobachtung vom
    2026-11-29: Commit lokal, Push nie gelaufen). Also blockierend, mit Timeouts.

    True = gepusht oder nichts zu pushen; False = Fehler (Aufrufer meldet Exit 1).
    """
    repo = workspace_root()
    try:
        rel = str(path.relative_to(repo))
    except ValueError:
        return False
    git = ["git", "-C", str(repo)]
    if subprocess.run([*git, "add", "--", rel], capture_output=True, timeout=30).returncode != 0:
        return False
    # Sprachunabhängig prüfen, ob überhaupt etwas gestagt ist (rc 0 = leer).
    if subprocess.run([*git, "diff", "--cached", "--quiet", "--", rel], capture_output=True, timeout=30).returncode == 0:
        return True
    if subprocess.run([*git, "commit", "-q", "-m", message, "--", rel], capture_output=True, timeout=30).returncode != 0:
        return False
    if subprocess.run([*git, "pull", "-q", "--rebase", "--autostash"], capture_output=True, timeout=120).returncode != 0:
        return False
    return subprocess.run([*git, "push", "-q"], capture_output=True, timeout=120).returncode == 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--anonymize", action="store_true", help="K-/T-IDs statt Namen und Slugs")
    parser.add_argument("--write", action="store_true", help="Nach ~/workspace/team/owner/COACH-PULSE.json schreiben, committen und pushen")
    args = parser.parse_args(argv)
    pulse = build(anonymize=args.anonymize)
    text = json.dumps(pulse, ensure_ascii=False, indent=2)
    if args.write:
        path = workspace_root() / "team" / "owner" / "COACH-PULSE.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text + "\n", encoding="utf-8")
        if not _commit_and_push(path, "coach-pulse: Rhythmus, Queue, Entscheide"):
            print("coach_pulse: git commit/push fehlgeschlagen", file=sys.stderr)
            return 1
    print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
