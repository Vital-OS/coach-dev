#!/usr/bin/env python3
"""List coach-api MCP tools over stdio. Optional: call coach_health."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "mcp" / "server.py"


def speak(messages: list[dict], env: dict | None = None) -> list[dict]:
    merged = os.environ.copy()
    if env:
        merged.update(env)
    proc = subprocess.Popen(
        [sys.executable, str(SERVER)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        env=merged,
    )
    raw = "".join(json.dumps(item, ensure_ascii=False) + "\n" for item in messages).encode()
    out, err = proc.communicate(raw, timeout=20)
    if proc.returncode not in (0, None):
        sys.stderr.write(err.decode())
        raise SystemExit(proc.returncode or 1)
    if err.strip():
        sys.stderr.write(err.decode())
    return [json.loads(line) for line in out.decode().splitlines() if line.strip()]


def main() -> int:
    live = "--live" in sys.argv
    messages = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "coach-api-smoke", "version": "1"}}},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
    ]
    if live:
        messages.append({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "coach_health", "arguments": {}}})
    replies = speak(messages)
    by_id = {item["id"]: item for item in replies if "id" in item}
    tools = by_id[2]["result"]["tools"]
    names = [tool["name"] for tool in tools]
    print(f"server: {by_id[1]['result']['serverInfo']['name']}")
    print(f"tools: {len(names)}")
    for name in names:
        print(name)
    if live:
        result = by_id[3]["result"]
        print("coach_health:", result["content"][0]["text"][:500])
        if result.get("isError"):
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
