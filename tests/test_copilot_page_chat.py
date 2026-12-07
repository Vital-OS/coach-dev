import json
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.testclient import TestClient

import coach_client_copilot as copilot


def client():
    app = FastAPI()
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
    app.add_middleware(copilot.PrivateNetworkHeader)
    app.include_router(copilot.router)
    return TestClient(app)


class PageChatTests(unittest.TestCase):
    ORIGIN = "https://vos-zentrale.web.app"

    def test_zentrale_origin_gets_answer_without_echoing_the_page(self):
        secret = "synthetische-kennzahl-41"
        with patch("coach_csuite.cli_path", return_value="/usr/bin/vibe"), \
             patch("coach_csuite.run_engine", return_value=("Die Zahl steht im Auszug.", "vibe")) as run:
            response = client().post("/api/copilot/chat", headers={"Origin": self.ORIGIN}, json={
                "page": "lagebrief", "question": "Was ist offen?", "context": secret, "engine": "vibe",
            })
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["answer"], "Die Zahl steht im Auszug.")
        self.assertNotIn(secret, response.text)
        prompt = json.loads(run.call_args.args[2])
        self.assertEqual(prompt["excerpt"], secret)
        self.assertEqual(prompt["question"], "Was ist offen?")
        self.assertEqual(response.headers["access-control-allow-private-network"], "true")

    def test_foreign_origin_is_rejected_without_calling_the_model(self):
        secret = "fremde-seite-darf-das-nicht-lesen"
        with patch("coach_csuite.run_engine") as run:
            response = client().post("/api/copilot/chat", headers={"Origin": "https://evil.example"}, json={
                "page": "tisch", "question": secret, "context": secret,
            })
        self.assertEqual(response.status_code, 403)
        self.assertNotIn(secret, response.text)
        run.assert_not_called()

    def test_tailnet_owner_reaches_the_page_chat(self):
        with patch("coach_csuite.cli_path", return_value="/usr/bin/vibe"), \
             patch("coach_csuite.run_engine", return_value=("Im Tailnet.", "vibe")):
            response = TestClient(client().app, base_url="https://ideapad.tail7a15d6.ts.net:8443").post(
                "/api/copilot/chat",
                headers={
                    "Origin": self.ORIGIN,
                    "Tailscale-User-Login": "nimmsel23@gmail.com",
                    "X-Forwarded-For": "100.64.0.5",
                },
                json={"page": "tisch", "question": "Was steht an?"},
            )
        self.assertEqual(response.status_code, 200, response.text)
        stranger = TestClient(client().app, base_url="https://ideapad.tail7a15d6.ts.net:8443").post(
            "/api/copilot/chat",
            headers={"Origin": self.ORIGIN, "Tailscale-User-Login": "fremd@example.com"},
            json={"page": "tisch", "question": "Was steht an?"},
        )
        self.assertEqual(stranger.status_code, 403)

    def test_loopback_rejects_a_forwarded_client(self):
        response = client().post("/api/copilot/chat", headers={
            "Origin": self.ORIGIN, "X-Forwarded-For": "100.64.0.5",
        }, json={"page": "tisch", "question": "Was steht an?"})
        self.assertEqual(response.status_code, 403)

    def test_funnel_and_unknown_page_stop_early(self):
        api = client()
        funnel = api.post("/api/copilot/chat", headers={"Tailscale-Funnel-Request": "true", "Origin": self.ORIGIN},
                           json={"page": "leitstand", "question": "Lage?"})
        self.assertEqual(funnel.status_code, 403)
        unknown = api.post("/api/copilot/chat", headers={"Origin": self.ORIGIN},
                            json={"page": "andere", "question": "Lage?"})
        self.assertEqual(unknown.status_code, 422)

    def test_private_network_header_stays_off_for_other_origins(self):
        response = client().options("/api/copilot/chat", headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "POST",
        })
        self.assertNotIn("access-control-allow-private-network", response.headers)

    def test_server_wires_the_header(self):
        from pathlib import Path
        text = Path(__file__).resolve().parents[1].joinpath("server.py").read_text(encoding="utf-8")
        self.assertIn("PrivateNetworkHeader", text)


if __name__ == "__main__":
    unittest.main()
