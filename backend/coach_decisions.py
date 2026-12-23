#!/usr/bin/env python3
"""coach_decisions — ANTWORTEN.md als Auftragsquelle der C-Suite (Issue #45).

Daniel entscheidet im Org-Dashboard (Ja/Nein, „Eine Zeile"). Diese Entscheidungen
landen über coach-api `/api/org` in `~/workspace/team/owner/ANTWORTEN.md`. Bisher
las das nur Ilse für den Wochenbrief. Dieses Modul macht daraus Aufträge:

1. liest ANTWORTEN.md (gleiches Zeilenformat wie in coach_org.py)
2. übersetzt jede neue Zeile über ein Mapping in einen C-Suite-Auftrag
3. startet den Auftrag gegen die lokale Coach-API (`POST /api/csuite/runs`)
4. schreibt verarbeitete Zeilen in einen Checkpoint — nichts wird doppelt ausgeführt
5. nicht routbare Zeilen landen als Hinweis in der State-Datei, nie als Rateversuch

Leitplanken: Das Modul erzeugt ausschließlich C-Suite-Entwürfe in der bestehenden
HITL-Queue (`pending_approval`). Es versendet nichts und führt keine Außenwirkung
aus. Entscheidungen, die Daniel abgelehnt hat, werden nie zu Aufträgen.

CLI (systemd-Timer, siehe systemd/coach-decisions.{service,timer}):

    python3 coach_decisions.py            # verarbeiten, Standard-API :9150
    python3 coach_decisions.py --dry-run  # nur zeigen, was passieren würde

Umgebung:
    COACH_API_URL          Basis der Coach-API (Default http://127.0.0.1:9150)
    COACH_WORKSPACE_DIR    Workspace-Root (Default ~/workspace, wie coach_workspace)
    COACH_DECISIONS_STATE  State-Datei (Default ~/.local/state/coach/decisions.json)
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

VIENNA = ZoneInfo("Europe/Vienna")

# Gleiches Zeilenformat wie coach_org.ENTRY — die Quelle bleibt allein coach_org.py.
ENTRY = re.compile(r"^- (\d{4}-\d{2}-\d{2} \d{2}:\d{2}) · (Entscheid|Zeile)(?: ([a-z0-9-]+))?: (.*)$")

DEFAULT_API = "http://127.0.0.1:9150"
REQUEST_TIMEOUT = 30


def workspace_root() -> Path:
    configured = os.environ.get("COACH_WORKSPACE_DIR")
    if configured:
        return Path(configured).expanduser().resolve()
    return (Path.home() / "workspace").resolve()


def answers_file() -> Path:
    return workspace_root() / "team" / "owner" / "ANTWORTEN.md"


def state_path() -> Path:
    configured = os.environ.get("COACH_DECISIONS_STATE")
    if configured:
        return Path(configured).expanduser().resolve()
    return (Path.home() / ".local" / "state" / "coach" / "decisions.json").resolve()


def parse_answers(path: Path) -> list[dict[str, Any]]:
    """Zeilen von ANTWORTEN.md -> [{at, kind, id, text}]. Unleserliche Zeilen bleiben außen vor."""
    if not path.is_file():
        return []
    rows = []
    for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        m = ENTRY.match(line)
        if m:
            rows.append({"at": m[1], "kind": m[2], "id": m[3], "text": m[4], "lineno": lineno})
    return rows


def load_state(path: Path) -> dict[str, Any]:
    if path.is_file():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except ValueError:
            pass
    return {"processed": [], "unrouted": []}


def save_state(path: Path, state: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def line_key(row: dict[str, Any]) -> str:
    """Stabiler Schlüssel einer Antwort-Zeile (Zeit + Art + ggf. Entscheid-ID)."""
    return f"{row['at']} · {row['kind']}" + (f" {row['id']}" if row.get("id") else "")


# --- Routing: Antwort-Zeile -> C-Suite-Auftrag ----------------------------------------
#
# Bewusst als lesbare Tabelle statt Engine-Magie: Daniel sieht und ändert hier direkt,
# welche Entscheidung wohin läuft. Der Klienten-Hinweis kommt aus dem Entscheid-TEXT
# (nie aus der Entscheid-ID — die enthält oft selbst das Keyword wie „checkin").

def _client_after(keyword: re.Pattern[str], row: dict[str, Any]) -> str:
    """Klienten-Slug aus dem Entscheid-Text: erst „für/mit/bei <slug>", sonst der erste
    Bindestrich-Slug nach dem Keyword, sonst „fehlt" (die Queue klärt das mit Daniel)."""
    text = (row.get("text") or "").lower()
    m = keyword.search(text)
    tail = text[m.end():m.end() + 120] if m else text
    prep = re.search(r"(?:für|fur|mit|bei)\s+([a-z0-9][a-z0-9-]{1,40})", tail)
    if prep:
        return prep.group(1)
    slug = re.search(r"\b([a-z][a-z0-9]*(?:-[a-z0-9]+)+)\b", tail)
    return slug.group(1) if slug else "fehlt"


def _days_from(row: dict[str, Any]) -> int | None:
    m = re.search(r"(\d{1,3})\s*(?:tag|tage)", row.get("text", ""), re.I)
    return int(m.group(1)) if m else None


def _checkin_run(client_hint: str, days: int | None) -> dict[str, Any]:
    return {
        "workspaceId": "coo",
        "engine": "gemini",  # günstig; Klientenkommunikation kann Daniel in der Queue auf claude umstellen
        "skillId": "draft_checkin_reminder",
        "context": {"clientId": client_hint, "clientName": client_hint, "daysSince": days or 0, "channel": "auto"},
        "message": None,
    }


def _followup_run(client_hint: str) -> dict[str, Any]:
    return {
        "workspaceId": "coo",
        "engine": "gemini",
        "skillId": "draft_followup_email",
        "context": {"clientId": client_hint, "clientName": client_hint},
        "message": None,
    }


_CHECKIN = re.compile(r"check[- ]?in", re.I)
_FOLLOWUP = re.compile(r"follow[- ]?up", re.I)
_PREPARE = re.compile(r"gesprächsvorbereitung|vorbereitung", re.I)

ROUTES: list[tuple[re.Pattern[str], Any]] = [
    (_CHECKIN, lambda row, m: _checkin_run(_client_after(_CHECKIN, row), _days_from(row))),
    (_FOLLOWUP, lambda row, m: _followup_run(_client_after(_FOLLOWUP, row))),
    (_PREPARE, lambda row, m: {
        "workspaceId": "coo",
        "engine": "gemini",
        "skillId": "deep_dive_notes",
        "context": {"clientId": _client_after(_PREPARE, row), "clientName": _client_after(_PREPARE, row)},
        "message": "Gesprächsvorbereitung auf Basis der vorhandenen Notizen und des Trainingsstands.",
    }),
]


def route(row: dict[str, Any]) -> dict[str, Any] | None:
    """Zeile -> Auftrag oder None. Abgelehnte Entscheide werden nie geroutet."""
    if row["kind"] == "Entscheid":
        text = row.get("text", "").lower()
        if text.startswith("abgelehnt"):
            return None
        if not text.startswith("angenommen"):
            return None  # weder angenommen noch abgelehnt → nicht anfassen
    # Suche im Text, nicht in der ID (die ID kann das Keyword selbst enthalten).
    haystack = (row.get("text") or "").lower()
    for pattern, builder in ROUTES:
        m = pattern.search(haystack)
        if m:
            return builder(row, m)
    return None


# --- Ausführung gegen die lokale Coach-API ---------------------------------------------

def start_run(api: str, job: dict[str, Any]) -> dict[str, Any]:
    url = api.rstrip("/") + "/api/csuite/runs"
    payload = {
        "workspaceId": job["workspaceId"],
        "engine": job.get("engine", "gemini"),
        "context": job.get("context") or {},
    }
    if job.get("skillId"):
        payload["skillId"] = job["skillId"]
    if job.get("message"):
        payload["message"] = job["message"]
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as resp:
        return json.loads(resp.read().decode("utf-8"))


def process(api: str, dry_run: bool = False) -> dict[str, Any]:
    rows = parse_answers(answers_file())
    state = load_state(state_path())
    done = set(state.get("processed", []))
    result = {"rows": len(rows), "started": [], "unrouted": [], "skipped": 0, "errors": []}

    for row in rows:
        key = line_key(row)
        if key in done:
            result["skipped"] += 1
            continue
        job = route(row)
        if job is None:
            # Abgelehnte Entscheide sind bewusst keine Aufträge und auch keine Hinweise.
            if row["kind"] == "Entscheid" and not row.get("text", "").lower().startswith("angenommen"):
                done.add(key)
                result["skipped"] += 1
                continue
            result["unrouted"].append({"key": key, "text": row.get("text", "")[:200]})
            continue
        if dry_run:
            result["started"].append({"key": key, "job": {"workspaceId": job["workspaceId"], "skillId": job.get("skillId"), "engine": job["engine"], "context": job.get("context")}, "dry_run": True})
            continue
        try:
            run = start_run(api, job)
            result["started"].append({"key": key, "runId": run.get("id"), "title": run.get("title")})
            done.add(key)
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as exc:
            result["errors"].append({"key": key, "error": str(exc)[:300]})

    state["processed"] = sorted(done)
    state["unrouted"] = (state.get("unrouted") or [])[-20:] + [
        {"at": datetime.now(VIENNA).isoformat(), **item} for item in result["unrouted"]
    ]
    state["unrouted"] = state["unrouted"][-20:]
    state["lastRun"] = datetime.now(VIENNA).isoformat()
    if not dry_run:
        save_state(state_path(), state)
    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--api", default=os.environ.get("COACH_API_URL", DEFAULT_API))
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    out = process(args.api, dry_run=args.dry_run)
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 1 if out["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
