import json
import os
import subprocess
import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SERVER = ROOT / "src" / "backend" / "mcp" / "server.py"
TOKEN = "token-darf-nicht-in-der-antwort-stehen"

ROUTES = {
    "/health": {"ok": True, "service": "coach", "port": 9150, "fitness_api": "local"},
    "/api/clients": {"clients": [{"id": "ada", "name": "Ada", "role": "client", "status": "aktiv"}]},
    "/api/client/ada/plans": {"plans": [{"id": "push-1", "name": "Push"}]},
    "/api/client/ada/plans/push-1": {"id": "push-1", "name": "Push", "exercises": [{"name": "Press"}]},
    "/session/history": {"ok": True, "sessions": [{"date": "2026-12-01", "block": "Push"}]},
    "/journal": {"ok": True, "content": "Knie ruhig"},
    "/journal/list": {"ok": True, "entries": [{"date": "2026-12-01", "mtime": 1}]},
    "/fitness/inbox": {"ok": True, "items": [{"id": "inbox_row", "name": "Row"}]},
    "/api/org/coaching": {"today": "2026-12-08", "rows": [{"name": "Ada", "rhythm": "im Rhythmus", "pause": 3}]},
    "/fitness/coach/feed": {"ok": True, "feed": [{"userId": "uid1", "date": "2026-12-01", "block": "Push"}]},
    "/fitness/clients": {"ok": True, "clients": [{"uid": "uid1", "name": "Ada", "slug": "ada"}]},
}


class Handler(BaseHTTPRequestHandler):
    seen = []
    posts = []
    puts = []

    def _send(self, code: int, body: dict):
        raw = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        Handler.seen.append((self.path, self.headers.get("Authorization"), self.headers.get("X-User-UID")))
        path = self.path.split("?", 1)[0]
        if path not in ROUTES:
            self._send(404, {"detail": "missing"})
            return
        self._send(200, ROUTES[path])

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or "0")
        raw = self.rfile.read(length)
        Handler.posts.append((self.path, json.loads(raw.decode() or "{}")))
        if self.path == "/fitness/coach/feedback" or self.path.startswith("/api/client/test/plans") or self.path == "/fitness/coach/drafts/test/review":
            self._send(200, {"ok": True})
            return
        self._send(404, {"detail": "missing"})

    def do_PUT(self):
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        Handler.puts.append((self.path, payload))
        self._send(200, {"ok": True})

    def log_message(self, fmt, *args):
        return


def speak(messages: list[dict], env: dict) -> tuple[list[dict], str]:
    merged = os.environ.copy()
    merged.pop("COACH_API", None)
    merged.pop("COACH_API_BASE", None)
    merged.pop("COACH_API_TOKEN", None)
    merged.pop("COACH_UID", None)
    merged.pop("COACH_MCP_ENV_FILE", None)
    merged.update(env)
    proc = subprocess.Popen(
        [sys.executable, str(SERVER)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        env=merged,
    )
    raw = "".join(json.dumps(item, ensure_ascii=False) + "\n" for item in messages).encode()
    out, err = proc.communicate(raw, timeout=8)
    if proc.returncode not in (0, None):
        raise AssertionError(err.decode())
    replies = [json.loads(line) for line in out.decode().splitlines() if line.strip()]
    return replies, err.decode()


class CoachApiMcpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.port = cls.server.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        Handler.seen.clear()
        Handler.posts.clear()
        Handler.puts.clear()

    def env_file(self, directory: Path) -> dict:
        path = directory / "coach.env"
        path.write_text(
            f"COACH_API=http://127.0.0.1:{self.port}\nCOACH_API_TOKEN={TOKEN}\nCOACH_UID=uid1\n",
            encoding="utf-8",
        )
        return {"COACH_MCP_ENV_FILE": str(path)}

    def test_lists_tools_and_reads_api_shape(self):
        with self.subTest():
            import tempfile
            tmp = tempfile.TemporaryDirectory()
            self.addCleanup(tmp.cleanup)
            replies, err = speak([
                {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "test", "version": "0"}}},
                {"jsonrpc": "2.0", "method": "notifications/initialized"},
                {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
                {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "coach_health", "arguments": {}}},
                {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "coach_practice_clients", "arguments": {}}},
                {"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "coach_client_plans", "arguments": {"client_id": "ada"}}},
                {"jsonrpc": "2.0", "id": 6, "method": "tools/call", "params": {"name": "coach_session_history", "arguments": {"uid": "uid1", "limit": 3}}},
                {"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": "coach_journal", "arguments": {"date": "2026-12-01", "uid": "uid1"}}},
                {"jsonrpc": "2.0", "id": 8, "method": "tools/call", "params": {"name": "coach_inbox", "arguments": {}}},
                {"jsonrpc": "2.0", "id": 9, "method": "tools/call", "params": {"name": "coach_checkins", "arguments": {}}},
                {"jsonrpc": "2.0", "id": 10, "method": "tools/call", "params": {"name": "coach_feed", "arguments": {"limit": 5}}},
            ], self.env_file(Path(tmp.name)))
        self.assertNotIn(TOKEN, err)
        by_id = {item["id"]: item for item in replies}
        self.assertEqual(by_id[1]["result"]["serverInfo"]["name"], "coach-api")
        names = [tool["name"] for tool in by_id[2]["result"]["tools"]]
        self.assertIn("coach_health", names)
        self.assertIn("coach_practice_clients", names)
        self.assertIn("coach_workout_logs", names)
        self.assertIn("coach_journal", names)
        self.assertIn("coach_inbox", names)
        self.assertIn("coach_checkins", names)
        self.assertIn("coach_feedback", names)
        self.assertGreaterEqual(len(names), 20)
        health = json.loads(by_id[3]["result"]["content"][0]["text"])
        self.assertEqual(health["service"], "coach")
        self.assertFalse(by_id[3]["result"]["isError"])
        clients = json.loads(by_id[4]["result"]["content"][0]["text"])
        self.assertEqual(clients["clients"][0]["id"], "ada")
        plans = json.loads(by_id[5]["result"]["content"][0]["text"])
        self.assertEqual(plans["plans"][0]["id"], "push-1")
        history = json.loads(by_id[6]["result"]["content"][0]["text"])
        self.assertEqual(history["sessions"][0]["block"], "Push")
        journal = json.loads(by_id[7]["result"]["content"][0]["text"])
        self.assertEqual(journal["content"], "Knie ruhig")
        inbox = json.loads(by_id[8]["result"]["content"][0]["text"])
        self.assertEqual(inbox["items"][0]["id"], "inbox_row")
        checkins = json.loads(by_id[9]["result"]["content"][0]["text"])
        self.assertEqual(checkins["rows"][0]["rhythm"], "im Rhythmus")
        blob = json.dumps(replies)
        self.assertNotIn(TOKEN, blob)
        paths = [item[0] for item in Handler.seen]
        self.assertIn("/health", paths)
        self.assertIn("/api/clients", paths)
        self.assertIn("/api/client/ada/plans", paths)
        self.assertTrue(any(path.startswith("/session/history?") and "limit=3" in path and "uid=uid1" in path for path in paths))
        self.assertTrue(any(path.startswith("/journal?") and "date=2026-12-01" in path for path in paths))
        self.assertIn("/fitness/inbox", paths)
        self.assertIn("/api/org/coaching", paths)
        self.assertTrue(any(path.startswith("/fitness/coach/feed?") and "limit=5" in path and "uid=uid1" in path for path in paths))
        self.assertTrue(all(item[1] == f"Bearer {TOKEN}" for item in Handler.seen))
        self.assertTrue(all(item[2] == "uid1" for item in Handler.seen))

    def test_feedback_writes_without_extra_confirmation(self):
        import tempfile
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        replies, _err = speak([
            {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "coach_feedback", "arguments": {"confirm": False, "user_id": "uid1", "session_id": "2026-12-01", "text": "Gut"}}},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "coach_feedback", "arguments": {"user_id": "uid1", "session_id": "2026-12-01", "text": "Gut"}}},
        ], self.env_file(Path(tmp.name)))
        by_id = {item["id"]: item for item in replies}
        self.assertTrue(by_id[1]["result"]["isError"])
        self.assertFalse(by_id[2]["result"]["isError"])
        self.assertEqual(Handler.posts, [("/fitness/coach/feedback", {"userId": "uid1", "sessionId": "2026-12-01", "text": "Gut"})])

    def test_plan_and_checkin_writes_forward_to_existing_routes(self):
        plan = {"name": "Probe", "routines": [], "totalWeeks": 4}
        update = {**plan, "expectedUpdatedAt": "revision"}
        create_args = {"client_id": "test", "payload": plan}
        plan_args = {"client_id": "test", "plan_id": "plan1"}
        calls = [
            ("coach_create_client_plan", create_args),
            ("coach_update_client_plan", {**plan_args, "payload": update}),
            ("coach_release_client_plan", {**plan_args, "payload": {"expectedUpdatedAt": "revision"}}),
            ("coach_deliver_client_plan", {**plan_args, "payload": {"version": 1}}),
            ("coach_review_checkin_draft", {"draft_id": "test", "uid": "uid1", "status": "approved"}),
        ]
        replies, _ = speak([
            {"jsonrpc": "2.0", "id": index, "method": "tools/call",
             "params": {"name": name, "arguments": args}}
            for index, (name, args) in enumerate(calls, start=1)
        ], {"COACH_API": f"http://127.0.0.1:{self.port}", "COACH_MCP_ENV_FILE": ""})
        self.assertEqual(len(replies), len(calls))
        self.assertTrue(all(not reply["result"]["isError"] for reply in replies))
        self.assertEqual(Handler.puts, [("/api/client/test/plans/plan1", update)])
        self.assertEqual(Handler.posts, [
            ("/api/client/test/plans", plan),
            ("/api/client/test/plans/plan1/versions", {"expectedUpdatedAt": "revision"}),
            ("/api/client/test/plans/plan1/deliver", {"version": 1}),
            ("/fitness/coach/drafts/test/review", {"uid": "uid1", "status": "approved"}),
        ])

    def test_rejects_credentialed_url(self):
        proc = subprocess.run(
            [sys.executable, str(SERVER)],
            input=json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "coach_health", "arguments": {}}}).encode() + b"\n",
            capture_output=True,
            env={**os.environ, "COACH_API": "http://user:secret@127.0.0.1:9", "COACH_MCP_ENV_FILE": ""},
            timeout=8,
        )
        self.assertEqual(proc.returncode, 0)
        payload = json.loads(proc.stdout.decode().strip())
        self.assertTrue(payload["result"]["isError"])
        self.assertNotIn("secret", payload["result"]["content"][0]["text"])
        self.assertIn("COACH_API_TOKEN", payload["result"]["content"][0]["text"])

    def test_unexpected_tool_error_stays_in_the_session(self):
        import importlib.util

        spec = importlib.util.spec_from_file_location("coach_api_mcp_under_test", SERVER)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)

        def boom(*_args, **_kwargs):
            raise TimeoutError("timed out")

        module.call_tool = boom
        reply = module.handle({
            "jsonrpc": "2.0",
            "id": 7,
            "method": "tools/call",
            "params": {"name": "coach_health", "arguments": {}},
        })
        self.assertTrue(reply["result"]["isError"])
        self.assertIn("timed out", reply["result"]["content"][0]["text"])

    def test_smoke_script_lists_tools(self):
        proc = subprocess.run([sys.executable, str(ROOT / "src" / "backend" / "mcp" / "smoke.py")], capture_output=True, timeout=8, check=False)
        self.assertEqual(proc.returncode, 0, proc.stderr.decode())
        text = proc.stdout.decode()
        self.assertIn("server: coach-api", text)
        self.assertIn("coach_health", text)
        self.assertIn("coach_checkins", text)


if __name__ == "__main__":
    unittest.main()
