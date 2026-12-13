"""Translate Vibe's stdio MCP session to EspoCRM's stateless MCP endpoint."""

import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

from server import PROTOCOL, _NoRedirect, _read_message, _write_message

URL = "http://127.0.0.1:8082/api/v1/Mcp/vitalos"


def handle(message: dict, key: str) -> dict | None:
    if "id" not in message:
        return None
    reply = {"jsonrpc": "2.0", "id": message["id"]}
    method = message.get("method")
    if method == "initialize":
        reply["result"] = {
            "protocolVersion": (message.get("params") or {}).get("protocolVersion") or PROTOCOL,
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": {"name": "espocrm", "version": "1"},
        }
    elif method == "ping":
        reply["result"] = {}
    elif method in ("tools/list", "tools/call"):
        request = urllib.request.Request(URL, json.dumps(message).encode(), {
            "Content-Type": "application/json",
            "X-Api-Key": key,
            "MCP-Protocol-Version": "2026-07-28",
        })
        try:
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())
            with opener.open(request, timeout=15) as response:
                return json.load(response)
        except (OSError, ValueError) as error:
            status = f"HTTP {error.code}" if isinstance(error, urllib.error.HTTPError) else "keine gültige Antwort"
            reply["error"] = {"code": -32000, "message": f"EspoCRM-MCP: {status}"}
    else:
        reply["error"] = {"code": -32601, "message": "Methode nicht unterstützt"}
    return reply


def main() -> None:
    key = Path(sys.argv[1]).read_text(encoding="utf-8").strip()
    while True:
        try:
            message, framed = _read_message(sys.stdin.buffer)
        except (ValueError, UnicodeError):
            continue
        if message is None:
            return
        reply = handle(message, key)
        if reply is not None:
            _write_message(sys.stdout.buffer, reply, framed)


if __name__ == "__main__":
    main()
