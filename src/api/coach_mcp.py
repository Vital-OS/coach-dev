"""Local stdio MCP for the Coach API.

Vibe, Claude and Grok start this process. It calls only the loopback
coach-api and returns the slim stand: titles, status, issue names.
Klienten-Stammdaten (CRM) gehören nicht hierher: dafür gibt es den MCP `klienten`.
Run text, client notes and plan bodies stay on the API.
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

ROLES = ("coo", "cmo", "cso", "cpo", "cto", "cfo")
PROTOCOL = "2024-11-05"
DROP = {"preview", "context", "artifact", "events", "message", "systemPrompt", "skills", "clientContext"}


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
    {
        "name": "coach_client_chats",
        "title": "WhatsApp-Chats eines Klienten",
        "description": "Nur lesend: passende lokale WhatsApp-Chats (Kennung und Anzeigename) zu einem Klienten. Keine Nachrichten, keine Telefonnummern, kein Senden.",
        "inputSchema": {
            "type": "object",
            "properties": {"client_id": {"type": "string", "description": "Klientenkennung, z. B. matthias-mayer"}},
            "required": ["client_id"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True, "destructiveHint": False, "openWorldHint": False},
    },
]


def all_tools() -> list[dict]:
    return list(TOOLS)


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
    if name == "coach_client_chats":
        client_id = str((arguments or {}).get("client_id") or "")
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,63}", client_id):
            raise RuntimeError("client_id fehlt oder ist ungültig.")
        return _api(f"/api/client/{urllib.parse.quote(client_id)}/copilot/chats")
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
                    "Klienten-Stammdaten (CRM) gibt es hier nicht, dafür den MCP klienten. "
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
