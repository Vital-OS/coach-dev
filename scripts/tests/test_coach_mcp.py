import json
import os
import subprocess
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BIN = ROOT / "bin" / "coach-mcp"
SECRET = "geheimnisDarfNichtRaus"


class Handler(BaseHTTPRequestHandler):
    def _json(self, body):
        raw = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path.startswith("/api/csuite/stand"):
            self._json({
                "ok": True,
                "role": "coo",
                "source": "supabase",
                "runs": [{
                    "id": "run-1",
                    "workspaceId": "coo",
                    "status": "pending_approval",
                    "title": "Gespräch",
                    "revision": 2,
                    "preview": SECRET,
                    "context": {"clientContext": SECRET},
                }],
                "issues": [{"identifier": "ELD-1", "role": "coo", "title": "Offen", "state": "Todo", "url": "https://linear.app/x"}],
                "clients": [{"id": "ada", "full_name": "Ada", "status": "aktiv", "note": SECRET}],
            })
        elif self.path == "/api/client/ada/copilot/chats":
            self._json({"chats": [{"id": "4300@s.whatsapp.net", "label": "Ada"}], "matchedBy": "phone", "selectionRequired": False, "selectedChatId": "4300@s.whatsapp.net", "search": "4300"})
        elif self.path == "/api/csuite/coo/overview":
            self._json({"clients": [{"id": "ada", "name": "Ada", "role": "client", "status": "aktiv", "openJobs": 1, "notes": SECRET}]})
        else:
            self.send_response(404)
            self.end_headers()

    def log_message(self, fmt, *args):
        return


def speak(port: int, messages: list[dict]) -> list[dict]:
    env = os.environ.copy()
    env["COACH_API"] = f"http://127.0.0.1:{port}"
    proc = subprocess.Popen(
        [str(BIN)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        env=env,
    )
    raw = "".join(json.dumps(item, ensure_ascii=False) + "\n" for item in messages).encode()
    out, err = proc.communicate(raw, timeout=8)
    if proc.returncode not in (0, None):
        raise AssertionError(err.decode())
    return [json.loads(line) for line in out.decode().splitlines() if line.strip()]


class CoachMcpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def test_lists_tools_and_strips_private_text(self):
        port = self.server.server_address[1]
        replies = speak(port, [
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "test", "version": "0"}}},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
            {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "coach_stand", "arguments": {"role": "coo"}}},
            {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "coach_clients", "arguments": {}}},
            {"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "coach_roles", "arguments": {}}},
            {"jsonrpc": "2.0", "id": 6, "method": "tools/call", "params": {"name": "coach_client_chats", "arguments": {"client_id": "ada"}}},
            {"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": "coach_client_chats", "arguments": {"client_id": "../x"}}},
        ])
        by_id = {item["id"]: item for item in replies}
        self.assertEqual(by_id[1]["result"]["serverInfo"]["name"], "coach")
        names = [tool["name"] for tool in by_id[2]["result"]["tools"]]
        self.assertEqual(names[:5], ["coach_roles", "coach_stand", "coach_clients", "coach_pulse", "coach_client_chats"])
        self.assertFalse([name for name in names if name.startswith("klienten_")])
        stand = json.loads(by_id[3]["result"]["content"][0]["text"])
        self.assertEqual(stand["runs"][0]["title"], "Gespräch")
        self.assertNotIn("preview", stand["runs"][0])
        self.assertNotIn(SECRET, json.dumps(stand))
        clients = json.loads(by_id[4]["result"]["content"][0]["text"])
        self.assertEqual(clients["clients"][0]["name"], "Ada")
        self.assertNotIn(SECRET, json.dumps(clients))
        roles = json.loads(by_id[5]["result"]["content"][0]["text"])
        self.assertIn("senior-ceo", roles["deskOnly"])
        chats = json.loads(by_id[6]["result"]["content"][0]["text"])
        self.assertEqual(chats["chats"][0]["label"], "Ada")
        self.assertTrue(by_id[7]["result"]["isError"])

    def test_refuses_a_remote_api(self):
        env = os.environ.copy()
        env["COACH_API"] = "https://example.com"
        proc = subprocess.run(
            [str(BIN)],
            input=json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "coach_clients", "arguments": {}}}).encode() + b"\n",
            capture_output=True,
            env=env,
            timeout=8,
        )
        self.assertEqual(proc.returncode, 0)
        payload = json.loads(proc.stdout.decode().strip())
        self.assertTrue(payload["result"]["isError"])
        self.assertIn("diesem Laptop", payload["result"]["content"][0]["text"])


if __name__ == "__main__":
    unittest.main()
