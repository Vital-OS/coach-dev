#!/usr/bin/env python3
"""stdio MCP for the Coach HTTP API on this laptop.

Coding agents call domain routes on coach-api (default http://127.0.0.1:9150):
clients, sessions, journal, plans, inbox, check-in rhythm. The process is
stdlib-only. Tokens stay in the environment or in COACH_MCP_ENV_FILE.

This is separate from bin/coach-mcp, which only returns role titles and names.
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

PROTOCOL = "2025-06-18"
MAX_CHARS = 80_000
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
WEEK_RE = re.compile(r"^(current|\d{4}-W\d{2})$")
ENV_KEY_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")

_FRAMED = False


def load_env_file(path: str) -> None:
    file = os.path.expanduser(path)
    if not os.path.isfile(file):
        raise RuntimeError(f"COACH_MCP_ENV_FILE ist keine Datei: {path}")
    with open(file, encoding="utf-8") as handle:
        for raw in handle:
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("export "):
                line = line[7:].strip()
            if "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            if not ENV_KEY_RE.fullmatch(key):
                continue
            value = value.strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            os.environ.setdefault(key, value)


def load_env() -> None:
    if "COACH_MCP_ENV_FILE" in os.environ:
        explicit = os.environ.get("COACH_MCP_ENV_FILE", "").strip()
        if explicit:
            load_env_file(explicit)
        return
    default = os.path.expanduser("~/.env/coach.env")
    if os.path.isfile(default):
        load_env_file(default)


def api_base() -> str:
    raw = (os.environ.get("COACH_API") or os.environ.get("COACH_API_BASE") or "http://127.0.0.1:9150").strip()
    raw = raw.rstrip("/")
    parts = urllib.parse.urlparse(raw)
    if parts.username or parts.password:
        raise RuntimeError("COACH_API darf keine Zugangsdaten in der URL tragen. Token nach COACH_API_TOKEN.")
    if parts.scheme not in {"http", "https"} or not parts.hostname or parts.query or parts.fragment:
        raise RuntimeError("COACH_API muss eine http(s)-URL ohne Query sein.")
    return raw


def _configured_uid() -> str | None:
    raw = os.environ.get("COACH_UID", "").strip()
    if not raw:
        return None
    return _ident(raw, "COACH_UID")


def _uid_arg(args: dict) -> str | None:
    """Explicit uid wins. Otherwise COACH_UID goes in the query.

    GET /fitness/coach/feed and /fitness/coach/drafts only read ?uid=.
    Session and journal routes also honor X-User-UID; the query still
    matches the tool description when the argument is left empty.
    """
    given = _optional(args, "uid", lambda value: _ident(value, "uid"))
    return given or _configured_uid()


def _headers() -> dict[str, str]:
    headers = {"Accept": "application/json"}
    token = os.environ.get("COACH_API_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    uid = os.environ.get("COACH_UID", "").strip()
    if uid:
        headers["X-User-UID"] = uid
    return headers


def _request(method: str, path: str, query: dict | None = None, body: dict | None = None):
    url = api_base() + path
    if query:
        url += "?" + urllib.parse.urlencode({key: value for key, value in query.items() if value is not None})
    data = None
    headers = _headers()
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    opener = urllib.request.build_opener(_NoRedirect())
    try:
        with opener.open(request, timeout=30) as response:
            try:
                raw = response.read()
            except Exception as error:
                raise RuntimeError("coach-api hat die Antwort abgebrochen.") from error
    except urllib.error.HTTPError as error:
        detail = error.read().decode(errors="replace")[:500]
        try:
            parsed = json.loads(detail)
            detail = parsed.get("detail") or parsed.get("message") or detail
        except json.JSONDecodeError:
            pass
        raise RuntimeError(f"coach-api {error.code} {method} {path}: {detail}") from error
    except RuntimeError:
        raise
    except Exception as error:
        raise RuntimeError("coach-api ist nicht erreichbar. coach-api.service auf diesem Laptop muss laufen.") from error
    if not raw:
        return {"ok": True}
    try:
        payload = json.loads(raw.decode())
    except json.JSONDecodeError as error:
        raise RuntimeError(f"coach-api {method} {path} lieferte kein JSON.") from error
    if isinstance(payload, list):
        payload = {"ok": True, "items": payload}
    if not isinstance(payload, dict):
        payload = {"ok": True, "value": payload}
    return _bound(payload)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise RuntimeError(f"coach-api Redirect {code} wird nicht gefolgt.")


def _bound(payload: dict) -> dict:
    text = json.dumps(payload, ensure_ascii=False)
    if len(text) <= MAX_CHARS:
        return payload
    shrunk = dict(payload)
    note = []
    for key, value in list(shrunk.items()):
        if isinstance(value, list) and len(value) > 8:
            note.append(f"{key}:{len(value)}")
            shrunk[key] = value[:8]
        elif isinstance(value, dict):
            for inner, rows in list(value.items()):
                if isinstance(rows, list) and len(rows) > 8:
                    note.append(f"{key}.{inner}:{len(rows)}")
                    value = dict(value)
                    value[inner] = rows[:8]
                    shrunk[key] = value
    shrunk["truncated"] = True
    shrunk["truncatedLists"] = note
    text = json.dumps(shrunk, ensure_ascii=False)
    if len(text) <= MAX_CHARS:
        return shrunk
    return {
        "ok": True,
        "truncated": True,
        "keys": sorted(payload.keys()),
        "hint": "Antwort war zu groß. Engere Filter setzen (limit, days, ein Klient, ein Tag).",
    }


def _string(value, name: str, pattern: re.Pattern[str], label: str) -> str:
    if not isinstance(value, str) or not pattern.fullmatch(value):
        raise RuntimeError(f"{name} muss {label} sein.")
    return value


def _ident(value, name: str) -> str:
    return _string(value, name, ID_RE, "eine Kennung aus Buchstaben, Ziffern, Punkt, Unterstrich oder Bindestrich")


def _date(value, name: str) -> str:
    return _string(value, name, DATE_RE, "ein Datum YYYY-MM-DD")


def _int(value, name: str, low: int, high: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise RuntimeError(f"{name} muss eine ganze Zahl von {low} bis {high} sein.")
    return value


def _text(value, name: str, limit: int = 4000) -> str:
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise RuntimeError(f"{name} muss ein Text bis {limit} Zeichen sein.")
    return value.strip()


def _take(args: dict, names: set[str]) -> None:
    extra = set(args) - names
    if extra:
        raise RuntimeError("Unbekannte Felder: " + ", ".join(sorted(extra)))


def _optional(args: dict, name: str, parse):
    if name not in args or args[name] is None:
        return None
    return parse(args[name])


def _query(args: dict, fields: dict[str, object]) -> dict:
    query = {}
    for name, value in fields.items():
        if value is not None:
            query[name] = value
    _ = args
    return query


# Each entry is one Coach HTTP operation. "build" returns method, path, query, json body.
def _health(_args: dict):
    _take(_args, set())
    return "GET", "/health", None, None


def _practice_clients(_args: dict):
    _take(_args, set())
    return "GET", "/api/clients", None, None


def _practice_client(args: dict):
    _take(args, {"client_id"})
    return "GET", f"/api/client/{urllib.parse.quote(_ident(args.get('client_id'), 'client_id'), safe='')}", None, None


def _client_plans(args: dict):
    _take(args, {"client_id"})
    return "GET", f"/api/client/{urllib.parse.quote(_ident(args.get('client_id'), 'client_id'), safe='')}/plans", None, None


def _client_plan(args: dict):
    _take(args, {"client_id", "plan_id"})
    client = urllib.parse.quote(_ident(args.get("client_id"), "client_id"), safe="")
    plan = urllib.parse.quote(_ident(args.get("plan_id"), "plan_id"), safe="")
    return "GET", f"/api/client/{client}/plans/{plan}", None, None


def _workout_logs(args: dict):
    _take(args, {"client_id", "days"})
    client = urllib.parse.quote(_ident(args.get("client_id"), "client_id"), safe="")
    days = _optional(args, "days", lambda value: _int(value, "days", 1, 365))
    return "GET", f"/api/client/{client}/workout/logs", _query(args, {"days": days}), None


def _fitness_clients(_args: dict):
    _take(_args, set())
    return "GET", "/fitness/clients", None, None


def _profiles(_args: dict):
    _take(_args, set())
    return "GET", "/fitness/coach/profiles", None, None


def _feed(args: dict):
    _take(args, {"uid", "limit"})
    limit = _optional(args, "limit", lambda value: _int(value, "limit", 1, 100))
    return "GET", "/fitness/coach/feed", _query(args, {"uid": _uid_arg(args), "limit": limit if limit is not None else 20}), None


def _session(args: dict):
    _take(args, {"date", "uid", "id"})
    day = _optional(args, "date", lambda value: _date(value, "date"))
    sid = _optional(args, "id", lambda value: _ident(value, "id"))
    return "GET", "/session", _query(args, {"date": day, "uid": _uid_arg(args), "id": sid}), None


def _session_history(args: dict):
    _take(args, {"uid", "limit"})
    limit = _optional(args, "limit", lambda value: _int(value, "limit", 1, 50))
    return "GET", "/session/history", _query(args, {"uid": _uid_arg(args), "limit": limit if limit is not None else 10}), None


def _journal_days(args: dict):
    _take(args, {"uid"})
    return "GET", "/journal/list", _query(args, {"uid": _uid_arg(args)}), None


def _journal(args: dict):
    _take(args, {"date", "uid"})
    day = _optional(args, "date", lambda value: _date(value, "date"))
    return "GET", "/journal", _query(args, {"date": day, "uid": _uid_arg(args)}), None


def _inbox(_args: dict):
    _take(_args, set())
    return "GET", "/fitness/inbox", None, None


def _assigned_plans(args: dict):
    _take(args, {"client_uid"})
    uid = urllib.parse.quote(_ident(args.get("client_uid"), "client_uid"), safe="")
    return "GET", f"/fitness/coach/plans/{uid}", None, None


def _plan_progress(args: dict):
    _take(args, {"client_uid", "plan_id", "date"})
    uid = urllib.parse.quote(_ident(args.get("client_uid"), "client_uid"), safe="")
    plan = urllib.parse.quote(_ident(args.get("plan_id"), "plan_id"), safe="")
    day = _optional(args, "date", lambda value: _date(value, "date"))
    return "GET", f"/fitness/coach/plans/{uid}/{plan}/progress", _query(args, {"date": day}), None


def _weekly(args: dict):
    _take(args, {"week"})
    week = _optional(args, "week", lambda value: _string(value, "week", WEEK_RE, "'current' oder YYYY-Www"))
    return "GET", "/fitness/weekly", _query(args, {"week": week or "current"}), None


def _coverage(args: dict):
    _take(args, {"uid", "days"})
    days = _optional(args, "days", lambda value: _int(value, "days", 1, 90))
    return "GET", "/coverage/detailed", _query(args, {"uid": _uid_arg(args), "days": days if days is not None else 7}), None


def _notes(args: dict):
    _take(args, {"tag"})
    tag = _optional(args, "tag", lambda value: _ident(value, "tag"))
    return "GET", "/coaching-notes", _query(args, {"tag": tag}), None


def _note(args: dict):
    _take(args, {"note_id"})
    note = urllib.parse.quote(_ident(args.get("note_id"), "note_id"), safe="")
    return "GET", f"/coaching-notes/{note}", None, None


def _signals(_args: dict):
    _take(_args, set())
    return "GET", "/coaching-notes/product-signals", None, None


def _checkins(_args: dict):
    _take(_args, set())
    return "GET", "/api/org/coaching", None, None


def _org_state(_args: dict):
    _take(_args, set())
    return "GET", "/api/org/state", None, None


_PAGE_RE = re.compile(r"[a-z0-9][a-z0-9._-]{0,39}")
_ENGINE_RE = re.compile(r"[a-z0-9._-]{1,24}")


def _copilot_history(value) -> list[dict]:
    if value is None:
        return []
    if not isinstance(value, list):
        raise RuntimeError("history muss eine Liste von {role, text} sein.")
    rows = []
    for item in value[-6:]:
        if not isinstance(item, dict) or item.get("role") not in ("user", "assistant"):
            raise RuntimeError("history-Eintraege brauchen role user oder assistant.")
        rows.append({"role": item["role"], "text": _text(item.get("text"), "history.text", 4000)})
    return rows


def _copilot_chat(args: dict):
    _take(args, {"page", "question", "context", "history", "engine"})
    raw_context = args.get("context")
    context = _text(raw_context, "context", 6000) if raw_context not in (None, "") else ""
    body = {
        "page": _string(args.get("page"), "page", _PAGE_RE, "eine Seitenkennung wie lagebrief, leitstand, tisch oder coo"),
        "question": _text(args.get("question"), "question", 2000),
        "context": context,
        "history": _copilot_history(args.get("history")),
        "engine": _string(args.get("engine") or "vibe", "engine", _ENGINE_RE, "eine Engine-Kennung wie vibe"),
    }
    return "POST", "/api/copilot/chat", None, body


def _search(args: dict):
    _take(args, {"q", "limit"})
    query = _text(args.get("q"), "q", 80)
    limit = _optional(args, "limit", lambda value: _int(value, "limit", 1, 50))
    return "GET", "/exercises/search", {"q": query, "limit": limit if limit is not None else 12}, None


def _plan_today(args: dict):
    _take(args, {"date", "uid"})
    day = _optional(args, "date", lambda value: _date(value, "date"))
    return "GET", "/plan/today", _query(args, {"date": day, "uid": _uid_arg(args)}), None


def _drafts(args: dict):
    _take(args, {"uid", "status"})
    status = _optional(args, "status", lambda value: _string(value, "status", re.compile(r"^(pending|approved|dismissed)$"), "pending, approved oder dismissed"))
    return "GET", "/fitness/coach/drafts", _query(args, {"uid": _uid_arg(args), "status": status}), None


def _macrocycles(args: dict):
    _take(args, {"client_uid"})
    uid = urllib.parse.quote(_ident(args.get("client_uid"), "client_uid"), safe="")
    return "GET", f"/fitness/coach/macrocycles/{uid}", None, None


def _blocks(_args: dict):
    _take(_args, set())
    return "GET", "/blocks", None, None


def _write_client_plan(args: dict, method: str, suffix: str = "", *, existing: bool = True):
    _take(args, {"client_id", "plan_id", "payload"} if existing else {"client_id", "payload"})
    path = f"/api/client/{_ident(args.get('client_id'), 'client_id')}/plans"
    if existing:
        path += f"/{_ident(args.get('plan_id'), 'plan_id')}{suffix}"
    payload = args.get("payload")
    if not isinstance(payload, dict):
        raise RuntimeError("payload muss ein JSON-Objekt sein.")
    return method, path, None, payload


def _review_draft(args: dict):
    _take(args, {"draft_id", "uid", "status"})
    draft_id = _ident(args.get("draft_id"), "draft_id")
    status = args.get("status")
    if status not in ("approved", "dismissed"):
        raise RuntimeError("status muss approved oder dismissed sein.")
    return "POST", f"/fitness/coach/drafts/{draft_id}/review", None, {
        "uid": _ident(args.get("uid"), "uid"),
        "status": status,
    }


def _feedback(args: dict):
    _take(args, {"confirm", "user_id", "session_id", "text"})
    if args.get("confirm", True) is not True:
        raise RuntimeError("Feedback wurde nicht zum Speichern freigegeben.")
    body = {
        "userId": _ident(args.get("user_id"), "user_id"),
        "sessionId": _ident(args.get("session_id"), "session_id"),
        "text": _text(args.get("text"), "text"),
    }
    return "POST", "/fitness/coach/feedback", None, body


def _schema(properties: dict, required: list[str] | None = None) -> dict:
    return {
        "type": "object",
        "properties": properties,
        "required": required or [],
        "additionalProperties": False,
    }


def _tool(name: str, title: str, description: str, schema: dict, build, *, write: bool = False) -> dict:
    return {
        "name": name,
        "title": title,
        "description": description,
        "inputSchema": schema,
        "annotations": {"readOnlyHint": not write, "destructiveHint": False, "openWorldHint": False},
        "_build": build,
    }


_ID = {"type": "string", "minLength": 1, "maxLength": 128}
_DATE = {"type": "string", "description": "YYYY-MM-DD. Leer lässt die API den heutigen Tag nehmen."}
_UID = {"type": "string", "description": "Firebase-UID oder Klienten-Kennung. Leer heißt: COACH_UID als ?uid= und als X-User-UID. Der Feed und die Entwürfe lesen nur ?uid=."}


def _plan_write_schema(description: str, *, existing: bool = True) -> dict:
    properties = {"client_id": _ID, "payload": {"type": "object", "description": description}}
    if existing:
        properties["plan_id"] = _ID
    return _schema(properties, list(properties))


TOOLS = [
    _tool("coach_health", "Coach-API Status", "Liveness der lokalen Coach-API: Dienst, Port, ob Fitness, Fuel und Relax im Prozess hängen. GET /health.", _schema({}), _health),
    _tool("coach_practice_clients", "Praxis-Klienten", "Klienten und Kontakte der lokalen Praxis (Workspace-ID, Name, Rolle, Status). Keine Notizen. GET /api/clients. Nur Loopback der Coach-API.", _schema({}), _practice_clients),
    _tool("coach_practice_client", "Praxis-Klient", "Ein Praxisprofil anhand der Workspace-ID. GET /api/client/{client_id}.", _schema({"client_id": {**_ID, "description": "Workspace-ID aus coach_practice_clients."}}, ["client_id"]), _practice_client),
    _tool("coach_client_plans", "Lokale Trainingspläne", "Trainingspläne eines Praxis-Klienten aus der lokalen Planablage. GET /api/client/{client_id}/plans.", _schema({"client_id": _ID}, ["client_id"]), _client_plans),
    _tool("coach_client_plan", "Ein lokaler Trainingsplan", "Ein Plan eines Praxis-Klienten inklusive Inhalt. GET /api/client/{client_id}/plans/{plan_id}.", _schema({"client_id": _ID, "plan_id": _ID}, ["client_id", "plan_id"]), _client_plan),
    _tool("coach_workout_logs", "Workout-Logs eines Klienten", "Fertige Trainingseinheiten eines Praxis-Klienten aus dem Fitness-Spiegel. GET /api/client/{client_id}/workout/logs.", _schema({"client_id": _ID, "days": {"type": "integer", "minimum": 1, "maximum": 365, "description": "Tage rückwärts. Standard der API ist 28."}}, ["client_id"]), _workout_logs),
    _tool("coach_fitness_clients", "Fitness-Klienten", "Klienten aus der Fitness-Registry plus Session-Ordner: uid, Name, Slug. GET /fitness/clients.", _schema({}), _fitness_clients),
    _tool("coach_profiles", "Coach-Profile", "Anzeigenamen der Fitness-UIDs für den Coach-Feed. GET /fitness/coach/profiles.", _schema({}), _profiles),
    _tool("coach_feed", "Coach-Feed", "Letzte Trainingseinheiten über Klienten: Datum, Block, Übungen, Aufwand, Notiz. GET /fitness/coach/feed.", _schema({"uid": _UID, "limit": {"type": "integer", "minimum": 1, "maximum": 100, "description": "Standard 20."}}), _feed),
    _tool("coach_session", "Trainingstag", "Eine geloggte Session. GET /session. date leer = heute. id nur wenn der Tag mehrere Sessions hat.", _schema({"date": _DATE, "uid": _UID, "id": _ID}), _session),
    _tool("coach_session_history", "Session-Verlauf", "Die letzten Sessions einer UID, neueste zuerst. GET /session/history.", _schema({"uid": _UID, "limit": {"type": "integer", "minimum": 1, "maximum": 50, "description": "Standard 10."}}), _session_history),
    _tool("coach_journal_days", "Journal-Tage", "Welche Journal-Tage existieren (Datum und mtime), ohne den Text. GET /journal/list.", _schema({"uid": _UID}), _journal_days),
    _tool("coach_journal", "Journal-Text", "Freitext eines Journal-Tags. GET /journal. date leer = heute.", _schema({"date": _DATE, "uid": _UID}), _journal),
    _tool("coach_inbox", "Übungs-Inbox", "Entwürfe der Übungs-Inbox (YAML unter der Coach-API). GET /fitness/inbox. Freigaben bleiben in der Inbox-Oberfläche.", _schema({}), _inbox),
    _tool("coach_assigned_plans", "Zugewiesene Fitness-Pläne", "Pläne, die einer Firebase-UID zugewiesen sind. GET /fitness/coach/plans/{client_uid}.", _schema({"client_uid": {**_ID, "description": "Firebase-UID des Klienten."}}, ["client_uid"]), _assigned_plans),
    _tool("coach_plan_progress", "Plan-Fortschritt", "Erledigte Übungen eines zugewiesenen Plans an einem Tag. GET /fitness/coach/plans/{client_uid}/{plan_id}/progress.", _schema({"client_uid": _ID, "plan_id": _ID, "date": _DATE}, ["client_uid", "plan_id"]), _plan_progress),
    _tool("coach_weekly", "Wochenbericht", "Muskelabdeckung einer Kalenderwoche. GET /fitness/weekly. week ist current oder YYYY-Www.", _schema({"week": {"type": "string", "description": "current oder YYYY-Www. Standard current."}}), _weekly),
    _tool("coach_coverage", "Muskelabdeckung", "Gewichtete Muskeltreffer der letzten Tage für eine UID. GET /coverage/detailed.", _schema({"uid": _UID, "days": {"type": "integer", "minimum": 1, "maximum": 90, "description": "Standard 7."}}), _coverage),
    _tool("coach_coaching_notes", "Coaching-Notizen", "Wissensnotizen aus dem Katalog (WhatsApp Wisdom). GET /coaching-notes. Optional nach tag filtern.", _schema({"tag": {"type": "string", "description": "Optionales Schlagwort."}}), _notes),
    _tool("coach_coaching_note", "Eine Coaching-Notiz", "Eine Katalog-Coaching-Notiz. GET /coaching-notes/{note_id}.", _schema({"note_id": _ID}, ["note_id"]), _note),
    _tool("coach_product_signals", "Produkt-Signale", "Offene UX-Reibungspunkte aus den Coaching-Notizen. GET /coaching-notes/product-signals.", _schema({}), _signals),
    _tool("coach_checkins", "Check-in-Rhythmus", "Live-Lage mit Klarnamen: letzte Einheit, Pause, Rhythmus. Schwellen: bis 7 Tage im Rhythmus, 8–14 fällig, ab 15 überfällig. GET /api/org/coaching. Die Coach-API lässt das nur lokal bzw. im Tailnet zu.", _schema({}), _checkins),
    _tool("coach_org_state", "Org-Lage anonym", "Anonymisierte Coaching-Lage (K-/T-Kennungen), heutiger Tag und letzte Owner-Antworten. GET /api/org/state.", _schema({}), _org_state),
    _tool(
        "coach_copilot_chat",
        "Copilot der Zentrale",
        "Der Sidechat der Zentrale ueber denselben Copilot-Pfad wie vos-zentrale (POST /api/copilot/chat): Puls- und Stand-Kontext der Coach-API plus Frage. Antwort des lokalen Modells, Standard-Engine vibe. Schreibt keine Geschaefte.",
        _schema(
            {
                "page": {"type": "string", "minLength": 1, "maxLength": 40, "description": "Seite der Zentrale: lagebrief, leitstand, tisch oder ein Desk wie coo."},
                "question": {"type": "string", "minLength": 1, "maxLength": 2000, "description": "Frage an den Copilot."},
                "context": {"type": "string", "maxLength": 6000, "description": "Optionaler sichtbarer Seitentext (Auszug), wie die Zentrale ihn mitschickt."},
                "history": {
                    "type": "array",
                    "maxItems": 6,
                    "description": "Letzte Dialogrunden, je {role: user|assistant, text}.",
                    "items": {"type": "object", "properties": {"role": {"type": "string", "enum": ["user", "assistant"]}, "text": {"type": "string", "minLength": 1, "maxLength": 4000}}, "required": ["role", "text"], "additionalProperties": False},
                },
                "engine": {"type": "string", "maxLength": 24, "description": "Antwort-Engine. Standard vibe."},
            },
            ["page", "question"],
        ),
        _copilot_chat,
    ),
    _tool("coach_exercise_search", "Übung suchen", "Suche im lokalen Übungskatalog, sonst wger. GET /exercises/search.", _schema({"q": {"type": "string", "minLength": 1, "maxLength": 80}, "limit": {"type": "integer", "minimum": 1, "maximum": 50}}, ["q"]), _search),
    _tool("coach_plan_today", "Heutiger Planvorschlag", "Nächster Block aus dem lokalen plan.json nach der zuletzt geloggten Einheit. GET /plan/today.", _schema({"date": _DATE, "uid": _UID}), _plan_today),
    _tool("coach_drafts", "Check-in-Entwürfe", "Gespeicherte Lücken-Entwürfe (noch nicht versendet). GET /fitness/coach/drafts. Status pending, approved oder dismissed.", _schema({"uid": _UID, "status": {"type": "string", "enum": ["pending", "approved", "dismissed"]}}), _drafts),
    _tool("coach_macrocycles", "Makrozyklen", "Makrozyklen einer Firebase-UID ohne die einzelnen Routinen, nur mit routineCount. GET /fitness/coach/macrocycles/{client_uid}.", _schema({"client_uid": _ID}, ["client_uid"]), _macrocycles),
    _tool("coach_blocks", "Trainingsblöcke", "Bekannte Blöcke (Push, Pull, Legs, …) plus Einheiten aus plan.json. GET /blocks.", _schema({}), _blocks),
    _tool("coach_create_client_plan", "Trainingsplan anlegen", "Legt einen lokalen Planentwurf an.",
          _plan_write_schema("Plan mit name, description, totalWeeks, routines und ggf. microcycles.", existing=False),
          lambda args: _write_client_plan(args, "POST", existing=False), write=True),
    _tool("coach_update_client_plan", "Trainingsplan speichern", "Speichert Änderungen am lokalen Planentwurf.",
          _plan_write_schema("Vollständiger Planinhalt mit expectedUpdatedAt aus coach_client_plan."),
          lambda args: _write_client_plan(args, "PUT"), write=True),
    _tool("coach_release_client_plan", "Planversion freigeben", "Erstellt eine freigegebene lokale Version.",
          _plan_write_schema("expectedUpdatedAt aus coach_client_plan und optionale message."),
          lambda args: _write_client_plan(args, "POST", "/versions"), write=True),
    _tool("coach_deliver_client_plan", "Planversion bereitstellen", "Stellt eine freigegebene Planversion in der Klienten-App bereit.",
          _plan_write_schema("version als Zahl aus headVersion des freigegebenen Plans."),
          lambda args: _write_client_plan(args, "POST", "/deliver"), write=True),
    _tool("coach_review_checkin_draft", "Check-in-Entwurf prüfen", "Setzt den Status eines Check-in-Entwurfs.",
          _schema({"draft_id": _ID, "uid": _ID, "status": {"type": "string", "enum": ["approved", "dismissed"]}},
                  ["draft_id", "uid", "status"]), _review_draft, write=True),
    _tool(
        "coach_feedback",
        "Coach-Feedback schreiben",
        "Schreibt coachFeedback auf eine bestehende Session und spiegelt sie. POST /fitness/coach/feedback. Ein ausdrückliches confirm=false bricht den Schreibaufruf ab.",
        _schema(
            {
                "confirm": {"type": "boolean", "description": "Optional. false bricht den Schreibaufruf ab."},
                "user_id": {**_ID, "description": "Firebase-UID der Session."},
                "session_id": {**_ID, "description": "Session-Dateistamm ohne .json, wie im Feed nach userId__."},
                "text": {"type": "string", "minLength": 1, "maxLength": 4000},
            },
            ["user_id", "session_id", "text"],
        ),
        _feedback,
        write=True,
    ),
]

_BY_NAME = {tool["name"]: tool for tool in TOOLS}


def call_tool(name: str, arguments: dict) -> dict:
    tool = _BY_NAME.get(name)
    if tool is None:
        raise RuntimeError(f"Unbekanntes Werkzeug: {name}")
    method, path, query, body = tool["_build"](arguments or {})
    return _request(method, path, query, body)


def public_tools() -> list[dict]:
    return [{key: value for key, value in tool.items() if key != "_build"} for tool in TOOLS]


def _result(text: str, error: bool = False) -> dict:
    return {"content": [{"type": "text", "text": text}], "isError": error}


def handle(message: dict) -> dict | None:
    method = message.get("method")
    ident = message.get("id")
    if method == "initialize" and ident is not None:
        version = ((message.get("params") or {}).get("protocolVersion")) or PROTOCOL
        if not str(version).startswith("202"):
            version = PROTOCOL
        return {
            "jsonrpc": "2.0",
            "id": ident,
            "result": {
                "protocolVersion": version,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": "coach-api", "version": "1"},
                "instructions": "Coach-Daten nur über diese Werkzeuge von der lokalen coach-api (:9150). Nutze Schreibwerkzeuge für vom Nutzer beauftragte Änderungen.",
            },
        }
    if method == "ping" and ident is not None:
        return {"jsonrpc": "2.0", "id": ident, "result": {}}
    if method == "tools/list" and ident is not None:
        return {"jsonrpc": "2.0", "id": ident, "result": {"tools": public_tools()}}
    if method == "tools/call" and ident is not None:
        params = message.get("params") or {}
        try:
            payload = call_tool(params.get("name") or "", params.get("arguments") or {})
            return {"jsonrpc": "2.0", "id": ident, "result": _result(json.dumps(payload, ensure_ascii=False))}
        except Exception as error:
            print(f"coach-api-mcp {params.get('name')} failed", file=sys.stderr)
            text = str(error).strip() or error.__class__.__name__
            return {"jsonrpc": "2.0", "id": ident, "result": _result(text, error=True)}
    if method and ident is not None and not str(method).startswith("notifications/"):
        return {"jsonrpc": "2.0", "id": ident, "error": {"code": -32601, "message": "Methode nicht unterstützt"}}
    return None


def _read_message(stream) -> tuple[dict | None, bool]:
    global _FRAMED
    line = stream.readline()
    if not line:
        return None, _FRAMED
    if line.lower().startswith(b"content-length:"):
        _FRAMED = True
        length = int(line.split(b":", 1)[1].strip())
        while True:
            extra = stream.readline()
            if extra in (b"\r\n", b"\n", b""):
                break
        body = stream.read(length)
        return json.loads(body.decode()), True
    if not line.strip():
        return {}, _FRAMED
    return json.loads(line.decode()), _FRAMED


def _write_message(stream, message: dict, framed: bool) -> None:
    data = json.dumps(message, ensure_ascii=False).encode()
    if framed:
        stream.write(f"Content-Length: {len(data)}\r\n\r\n".encode() + data)
    else:
        stream.write(data + b"\n")
    stream.flush()


def main() -> int:
    try:
        load_env()
    except RuntimeError as error:
        print(str(error), file=sys.stderr)
        return 1
    raw = sys.stdin.buffer
    out = sys.stdout.buffer
    while True:
        try:
            message, framed = _read_message(raw)
        except (json.JSONDecodeError, ValueError):
            continue
        if message is None:
            return 0
        if not message:
            continue
        try:
            reply = handle(message)
        except Exception as error:
            print(f"coach-api-mcp {message.get('method')} failed", file=sys.stderr)
            ident = message.get("id")
            if ident is None:
                continue
            reply = {"jsonrpc": "2.0", "id": ident, "error": {"code": -32603, "message": str(error).strip() or error.__class__.__name__}}
        if reply is None:
            continue
        _write_message(out, reply, framed)


if __name__ == "__main__":
    raise SystemExit(main())
