#!/usr/bin/env python3
"""coach_pulse — VitalOS-Rückfluss: Rhythmus aus dem lokalen Fitness-Mirror + Queue-Stand.

Liest ausschließlich lokale Spiegeldaten (der eigentliche Firestore-Pull läuft über
`fitness sync` / `/firestore/pull-workout-logs` bzw. coach_sixpack.py — hier wird nichts
aus der App-Datenbank neu geholt):

- Klienten aus `~/.local/Klienten/*/client.json` (wie coach_local_plans.clients_root())
- Trainingsdaten aus dem lokalen Fitness-Mirror (`fitness_workout_logs_for_uid`)
- Queue-Stand aus der C-Suite-SQLite (`coach_csuite_runtime`, optional)
- letzte Entscheide aus ANTWORTEN.md (Parsing ohne coach_org-Import, kein FastAPI nötig)

Ergebnis als JSON auf stdout. `--write` legt denselben Stand in die Firestore-Datenbank
`dashboards` (Projekt vitalos-prod): `pulse/current` und die Zentrale-Seite
`docs/coach-backend`. Die Zentrale liest das nach dem Login. Kein Git-Transport.

CLI:
    python3 coach_pulse.py                  # JSON auf stdout
    python3 coach_pulse.py --anonymize      # K-/T-IDs statt Namen
    python3 coach_pulse.py --write          # nach Firestore (braucht Google-ADC)
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import sys
from html import escape as html_escape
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


def vos_repo_root() -> Path:
    """Vos-Arbeitsbaum (Default ``~/.vos``, Override ``VOS_DIR`` / ``COACH_VOS_DIR``)."""
    configured = os.environ.get("VOS_DIR") or os.environ.get("COACH_VOS_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    return (Path.home() / ".vos").resolve()


def _default_antworten_path() -> Path:
    configured = os.environ.get("COACH_ANTWORTEN_FILE")
    if configured:
        return Path(configured).expanduser().resolve()
    candidates = (
        Path.home() / "workspace" / "team" / "owner" / "ANTWORTEN.md",
        Path.home() / ".vos" / "vos" / "org" / "ANTWORTEN.md",
        vos_repo_root() / "org" / "ANTWORTEN.md",
    )
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    return candidates[0]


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
        if role not in {"client", "contact", "tester"} or profile.get("coach_visible") is False:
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
    path = path or _default_antworten_path()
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
        "quelle": "coach-dev coach_pulse.py → Firestore pulse/current",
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


PROJECT = "vitalos-prod"
DATABASE = "dashboards"
FS = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/{DATABASE}"


def render_html(pulse: dict[str, Any]) -> str:
    """Seite für docs/coach-backend. Die Shell kann dieselbe JSON auch selbst zeichnen."""
    def cell(value: Any) -> str:
        return html_escape("—" if value is None else str(value))

    rows = []
    for row in pulse.get("rhythmus") or []:
        rows.append(
            "<tr>"
            f"<td>{cell(row.get('name') or row.get('id'))}</td>"
            f"<td>{cell(row.get('lage'))}</td>"
            f"<td>{cell(row.get('pauseTage'))}</td>"
            f"<td>{cell(row.get('letzteEinheit'))}</td>"
            f"<td>{cell(row.get('einheiten'))}</td>"
            f"<td>{cell(row.get('proWoche'))}</td>"
            "</tr>"
        )
    rhythm = (
        "<table><tr><th>Name</th><th>Lage</th><th>Pause (Tage)</th>"
        "<th>Letzte Einheit</th><th>Einheiten</th><th>pro Woche</th></tr>"
        + "".join(rows) + "</table>"
    ) if rows else "<p>Keine Rhythmus-Daten im Stand.</p>"
    queue = pulse.get("queue") or {}
    if queue.get("available"):
        queue_html = (
            f"<p>{cell(queue.get('pendingApproval'))} Entwürfe warten auf Freigabe, "
            f"{cell(queue.get('runs'))} Runs insgesamt. "
            f"Ältester seit {cell(queue.get('oldestPendingAt'))}.</p>"
        )
    else:
        queue_html = "<p>Queue nicht lesbar.</p>"
    decisions = pulse.get("entscheide") or {}
    items = []
    for item in decisions.get("recent") or []:
        items.append(
            f"<li>{cell(item.get('at'))} — {cell(item.get('kind'))} "
            f"<code>{cell(item.get('id'))}</code>: {cell(item.get('text'))}</li>"
        )
    decisions_html = "<ul>" + "".join(items) + "</ul>" if items else "<p>Keine Entscheide im Stand.</p>"
    stand = cell(pulse.get("standZeit"))
    return (
        "<!doctype html><html lang=de><head><meta charset=utf-8>"
        "<title>Coach-Backend · Lage</title></head><body>"
        "<h1>Coach-Backend · Lage</h1>"
        f"<p>Stand {stand}. Geschrieben von coach_pulse auf diesem Rechner.</p>"
        f"<h2>Kundenrhythmus</h2>{rhythm}"
        f"<h2>Wartende Entwürfe</h2>{queue_html}"
        f"<h2>Entscheide</h2>{decisions_html}"
        "</body></html>"
    )


def _string_field(value: str) -> dict[str, str]:
    return {"stringValue": value}


def publish(pulse: dict[str, Any], session: Any | None = None) -> str:
    """Schreibt pulse/current und docs/coach-backend. Gibt die gespeicherte standZeit zurück."""
    if session is None:
        import google.auth
        from google.auth.transport.requests import AuthorizedSession
        creds, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
        session = AuthorizedSession(creds)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    text = json.dumps(pulse, ensure_ascii=False)
    base = f"projects/{PROJECT}/databases/{DATABASE}/documents"
    body = {"writes": [
        {"update": {"name": f"{base}/pulse/current", "fields": {
            "json": _string_field(text),
            "standZeit": _string_field(str(pulse.get("standZeit") or "")),
            "erzeugt": _string_field(now),
        }}},
        {"update": {"name": f"{base}/docs/coach-backend", "fields": {
            "html": _string_field(render_html(pulse)),
            "erzeugt": _string_field(now),
        }}},
    ]}
    response = session.post(f"{FS}/documents:commit", json=body, timeout=60)
    if response.status_code >= 300:
        raise RuntimeError(f"Firestore HTTP {response.status_code}: {response.text[:400]}")
    check = session.get(f"{FS}/documents/pulse/current?mask.fieldPaths=standZeit", timeout=30)
    if check.status_code >= 300:
        raise RuntimeError(f"Firestore-Leserückprobe HTTP {check.status_code}")
    stored = check.json().get("fields", {}).get("standZeit", {}).get("stringValue")
    if stored != pulse.get("standZeit"):
        raise RuntimeError(f"standZeit nicht gespeichert ({stored})")
    return str(stored)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--anonymize", action="store_true", help="K-/T-IDs statt Namen und Slugs")
    parser.add_argument("--write", action="store_true", help="Nach Firestore dashboards schreiben (pulse/current)")
    args = parser.parse_args(argv)
    if args.write and not clients_root().is_dir():
        print(f"coach_pulse: Klientenordner fehlt: {clients_root()}", file=sys.stderr)
        return 1
    pulse = build(anonymize=args.anonymize)
    if args.write:
        try:
            stored = publish(pulse)
        except Exception as exc:
            print(f"coach_pulse: Firestore-Schreiben fehlgeschlagen: {exc}", file=sys.stderr)
            return 1
        print(stored, file=sys.stderr)
    print(json.dumps(pulse, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
