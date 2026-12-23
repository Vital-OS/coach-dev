"""Local stdio MCP for the Coach API.

Vibe, Claude and Grok start this process. It calls only the loopback
coach-api and returns the slim stand: titles, status, issue names.
Stammdaten (klienten_*) gehen über /api/stammdaten (clientctl).
Run text, client notes and plan bodies stay on the API.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROLES = ("coo", "cmo", "cso", "cpo", "cto", "cfo")
PROTOCOL = "2024-11-05"
DROP = {"preview", "context", "artifact", "events", "message", "systemPrompt", "skills", "clientContext"}
CLIENTCTL_LIB = Path(
    os.getenv("CLIENTCTL_LIB", str(Path.home() / ".local" / "Klienten" / "lib"))
).expanduser()


def api_base() -> str:
    raw = os.environ.get("COACH_API", "http://127.0.0.1:9150").strip()
    host = (urllib.parse.urlparse(raw).hostname or "").lower()
    if host not in {"127.0.0.1", "localhost", "::1"}:
        raise RuntimeError("coach-mcp spricht nur mit der coach-api auf diesem Laptop.")
    return raw.rstrip("/")


def _api(path: str, *, method: str = "GET", body: dict | None = None) -> dict:
    data = None
    headers = {}
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(
        api_base() + path, data=data, headers=headers, method=method
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as error:
        detail = error.read().decode(errors="replace")
        try:
            detail = json.loads(detail).get("detail") or detail
        except json.JSONDecodeError:
            pass
        raise RuntimeError(f"coach-api {error.code}: {detail}") from error
    except urllib.error.URLError as error:
        raise RuntimeError("coach-api ist nicht erreichbar. Der Dienst auf diesem Laptop muss laufen.") from error


def _get(path: str) -> dict:
    return _api(path)


def _keep(item: dict, keys: tuple[str, ...]) -> dict:
    return {key: item.get(key) for key in keys if key in item}


def slim_stand(payload: dict) -> dict:
    runs = []
    for item in payload.get("runs") or []:
        if not isinstance(item, dict):
            continue
        row = _keep(item, ("id", "workspaceId", "status", "title", "revision", "skillId", "updatedAt", "createdAt"))
        row = {key: value for key, value in row.items() if key not in DROP}
        runs.append(row)
    issues = [
        _keep(item, ("identifier", "role", "title", "state", "url", "updated_at"))
        for item in payload.get("issues") or []
        if isinstance(item, dict)
    ]
    clients = [
        _keep(item, ("id", "full_name", "status"))
        for item in payload.get("clients") or []
        if isinstance(item, dict)
    ]
    return {
        "ok": True,
        "role": payload.get("role"),
        "source": payload.get("source"),
        "runs": runs,
        "issues": issues,
        "clients": clients,
    }


def slim_clients(payload: dict) -> dict:
    rows = []
    for item in payload.get("clients") or []:
        if isinstance(item, dict):
            rows.append(_keep(item, ("id", "name", "role", "status", "openJobs")))
    return {"ok": True, "clients": rows}


def roles_payload() -> dict:
    return {
        "api": list(ROLES),
        "subjects": {
            "coo": "Klienten, nur Name und Status über dieses Werkzeug",
            "cmo": "Angebote sind das Thema. Der Lauf lädt sie noch nicht von selbst.",
            "cso": "Verkäufe sind das Thema. Der Lauf lädt sie noch nicht von selbst.",
            "cpo": "Produkte sind das Thema. Der Lauf lädt sie noch nicht von selbst.",
            "cto": "Issues im Stand sind Linear-ELD, keine GitHub-Issues.",
            "cfo": "cfo_entries in Supabase. Stripe ist eine Zahlungsquelle, kein Live-Abruf.",
        },
        "deskOnly": ["cro", "senior-ceo"],
    }


TOOLS = [
    {
        "name": "coach_roles",
        "title": "Coach-Rollen",
        "description": "Die sechs API-Arbeitsflächen und die zwei Desks ohne Workspace. Kein Netzaufruf.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
        "annotations": {"readOnlyHint": True, "destructiveHint": False, "openWorldHint": False},
    },
    {
        "name": "coach_stand",
        "title": "Rollenstand",
        "description": "Stand einer Rolle aus der lokalen Queue und dem Supabase-Spiegel: Auftragstitel, Status, Linear-Issues, Klientennamen. Kein Entwurf, keine Notiz, kein Plan.",
        "inputSchema": {
            "type": "object",
            "properties": {"role": {"type": "string", "enum": list(ROLES), "description": "coo, cmo, cso, cpo, cto oder cfo"}},
            "required": ["role"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True, "destructiveHint": False, "openWorldHint": False},
    },
    {
        "name": "coach_clients",
        "title": "Klientenliste",
        "description": "Personen der COO-Ablage: Kennung, Name, Rolle, Status, offene Aufträge. Keine Notizen und keine Pläne.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
        "annotations": {"readOnlyHint": True, "destructiveHint": False, "openWorldHint": False},
    },
    {
        "name": "coach_pulse",
        "title": "Coach-Puls",
        "description": "Gemessene Lage von diesem Laptop: Rhythmus mit K- und T-Kennungen, Queue, letzte Entscheide. Keine Klarnamen im Rhythmus.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
        "annotations": {"readOnlyHint": True, "destructiveHint": False, "openWorldHint": False},
    },
]


def _klienten_tools() -> list[dict]:
    """Tools aus clientctl.registry — Surface bleibt mit klienten-mcp synchron."""
    if str(CLIENTCTL_LIB) not in sys.path:
        sys.path.insert(0, str(CLIENTCTL_LIB))
    try:
        from clientctl.registry import mcp_tools
    except ImportError:
        return []
    return mcp_tools()


def all_tools() -> list[dict]:
    return [*TOOLS, *_klienten_tools()]


def call_klienten(cmd: str, args: dict) -> dict:
    """Stammdaten über /api/stammdaten (clientctl hinter der API)."""
    if cmd == "list":
        return _get("/api/stammdaten")
    if cmd == "show":
        cid = urllib.parse.quote(str(args.get("client_id") or ""), safe="")
        return _get(f"/api/stammdaten/{cid}")
    if cmd == "fields":
        return _get("/api/stammdaten/fields")
    if cmd == "path":
        cid = args.get("client_id")
        if cid:
            return _get(f"/api/stammdaten/{urllib.parse.quote(str(cid), safe='')}/path")
        return _get("/api/stammdaten/root")
    if cmd == "create":
        return _api("/api/stammdaten", method="POST", body=args)
    if cmd == "set":
        cid = urllib.parse.quote(str(args.get("client_id") or ""), safe="")
        return _api(
            f"/api/stammdaten/{cid}",
            method="PATCH",
            body={"patches": args.get("patches") or {}},
        )
    if cmd == "rename":
        old_id = urllib.parse.quote(str(args.get("old_id") or ""), safe="")
        return _api(
            f"/api/stammdaten/{old_id}/rename",
            method="POST",
            body={"new_id": args.get("new_id"), "apply": bool(args.get("apply"))},
        )
    if cmd == "delete":
        cid = urllib.parse.quote(str(args.get("client_id") or ""), safe="")
        return _api(
            f"/api/stammdaten/{cid}/delete",
            method="POST",
            body={"apply": bool(args.get("apply")), "purge": bool(args.get("purge"))},
        )
    if cmd == "briefing":
        cid = urllib.parse.quote(str(args.get("client_id") or ""), safe="")
        return _get(f"/api/stammdaten/{cid}/briefing?days={int(args.get('days') or 14)}")
    if cmd == "overdue":
        flag = "true" if args.get("include_contacts") else "false"
        return _get(f"/api/stammdaten/overdue?days={int(args.get('days') or 14)}&include_contacts={flag}")
    if cmd == "workout":
        cid = urllib.parse.quote(str(args.get("client_id") or ""), safe="")
        return _api(
            f"/api/stammdaten/{cid}/workout",
            method="POST",
            body={
                "exercises": args.get("exercises") or [],
                "date": args.get("date"),
                "block": args.get("block") or "",
                "location": args.get("location") or "",
                "duration": args.get("duration") or "",
                "dry_run": bool(args.get("dry_run")),
            },
        )
    raise RuntimeError(f"Unbekanntes klienten-Werkzeug: {cmd}")


def call_tool(name: str, arguments: dict) -> dict:
    if name == "coach_roles":
        return roles_payload()
    if name == "coach_stand":
        role = str((arguments or {}).get("role") or "")
        if role not in ROLES:
            raise RuntimeError("Rolle muss coo, cmo, cso, cpo, cto oder cfo sein.")
        return slim_stand(_get(f"/api/csuite/stand?workspaceId={urllib.parse.quote(role)}"))
    if name == "coach_clients":
        return slim_clients(_get("/api/csuite/coo/overview"))
    if name == "coach_pulse":
        from coach_pulse import copilot_pulse
        return copilot_pulse()
    if name.startswith("klienten_"):
        return call_klienten(name[len("klienten_") :], arguments or {})
    raise RuntimeError(f"Unbekanntes Werkzeug: {name}")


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
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "coach", "version": "2"},
                "instructions": (
                    "Coach lokal über diese Werkzeuge. coach_pulse = gemessene Lage. "
                    "klienten_* = Stammdaten und klienten_workout über /api/stammdaten; "
                    "rename/delete brauchen apply=true. Workout-Namen ohne erfundene Sätze. "
                    "Freigaben, Entwürfe und Coaching-Notizen bleiben in der Coach-Oberfläche."
                ),
            },
        }
    if method == "ping" and ident is not None:
        return {"jsonrpc": "2.0", "id": ident, "result": {}}
    if method == "tools/list" and ident is not None:
        return {"jsonrpc": "2.0", "id": ident, "result": {"tools": all_tools()}}
    if method == "tools/call" and ident is not None:
        params = message.get("params") or {}
        try:
            payload = call_tool(params.get("name") or "", params.get("arguments") or {})
            body = json.dumps(payload, ensure_ascii=False)
            return {"jsonrpc": "2.0", "id": ident, "result": _result(body)}
        except RuntimeError as error:
            print(f"coach-mcp {params.get('name')} failed", file=sys.stderr)
            return {"jsonrpc": "2.0", "id": ident, "result": _result(str(error), error=True)}
    if method and ident is not None and not str(method).startswith("notifications/"):
        return {"jsonrpc": "2.0", "id": ident, "error": {"code": -32601, "message": "Methode nicht unterstützt"}}
    return None


def main() -> int:
    raw = sys.stdin.buffer
    out = sys.stdout.buffer
    while True:
        line = raw.readline()
        if not line:
            return 0
        try:
            message = json.loads(line.decode())
        except json.JSONDecodeError:
            continue
        reply = handle(message)
        if reply is None:
            continue
        out.write(json.dumps(reply, ensure_ascii=False).encode() + b"\n")
        out.flush()
