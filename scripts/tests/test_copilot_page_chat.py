import json
import unittest
from unittest.mock import patch

from fastapi import FastAPI, HTTPException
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
    STAND = {
        "available": True,
        "runs": [{"id": "run-1", "role": "cto", "status": "queued", "title": "CI"}],
        "issues": [{"identifier": "ELD-9", "role": "cto", "title": "Rot", "state": "Todo"}],
    }

    def setUp(self):
        patcher = patch("coach_client_copilot.page_stand", return_value=self.STAND)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_zentrale_origin_gets_answer_without_echoing_the_page(self):
        secret = "synthetische-kennzahl-41"
        pulse = {"stand": "2026-12-08", "rhythmus": [{"id": "K-01", "lage": "fällig", "pauseTage": 9}]}
        with patch("coach_csuite.cli_path", return_value="/usr/bin/vibe"), \
             patch("coach_client_copilot.page_pulse", return_value=pulse), \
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
        self.assertEqual(prompt["pulse"]["rhythmus"][0]["id"], "K-01")
        self.assertNotIn("Ada", json.dumps(prompt["pulse"]))
        self.assertEqual(prompt["stand"]["issues"][0]["identifier"], "ELD-9")
        self.assertNotIn("full_name", json.dumps(prompt["stand"]))
        self.assertEqual(response.headers["access-control-allow-private-network"], "true")

    def test_a_missing_pulse_still_answers(self):
        with patch("coach_csuite.cli_path", return_value="/usr/bin/vibe"), \
             patch("coach_pulse.copilot_pulse", side_effect=RuntimeError("weg")), \
             patch("coach_csuite.run_engine", return_value=("Ohne Puls.", "vibe")) as run:
            response = client().post("/api/copilot/chat", headers={"Origin": self.ORIGIN}, json={
                "page": "leitstand", "question": "Was ist offen?",
            })
        self.assertEqual(response.status_code, 200, response.text)
        prompt = json.loads(run.call_args.args[2])
        self.assertEqual(prompt["pulse"], {"available": False})

    def test_hub_origin_reaches_the_same_chat(self):
        with patch("coach_csuite.cli_path", return_value="/usr/bin/vibe"), \
             patch("coach_csuite.run_engine", return_value=("Der Centre ist offen.", "vibe")) as run:
            vercel = client().post("/api/copilot/chat", headers={"Origin": "https://vos-coach.vercel.app"}, json={
                "page": "centre", "question": "Was liegt auf dem Tisch?", "engine": "vibe",
            })
            local = client().post("/api/copilot/chat", headers={"Origin": "http://localhost:5904"}, json={
                "page": "centre", "question": "Was liegt auf dem Tisch?",
            })
        self.assertEqual(vercel.status_code, 200, vercel.text)
        self.assertEqual(local.status_code, 200, local.text)
        self.assertEqual(json.loads(run.call_args.args[2])["page"], "centre")
        self.assertEqual(vercel.headers["access-control-allow-private-network"], "true")
        self.assertTrue({"https://vos-coach.web.app", "https://vos-coach.firebaseapp.com"} <= copilot.PAGE_ORIGINS)

    def test_a_model_failure_is_not_reported_as_a_login_problem(self):
        with patch("coach_csuite.cli_path", return_value="/usr/bin/vibe"), \
             patch("coach_csuite.run_engine", side_effect=HTTPException(502, "Engine fehlgeschlagen (1): provider busy")):
            response = client().post("/api/copilot/chat", headers={"Origin": self.ORIGIN}, json={
                "page": "lagebrief", "question": "Was ist offen?", "engine": "vibe",
            })
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("CLI-Anmeldung", response.text)
        self.assertIn("provider busy", response.text)

    def test_a_missing_key_keeps_the_login_hint(self):
        with patch("coach_csuite.cli_path", return_value="/usr/bin/vibe"), \
             patch("coach_csuite.run_engine", side_effect=HTTPException(502, "Missing MISTRAL_API_KEY environment variable")):
            response = client().post("/api/copilot/chat", headers={"Origin": self.ORIGIN}, json={
                "page": "lagebrief", "question": "Was ist offen?", "engine": "vibe",
            })
        self.assertEqual(response.status_code, 502)
        self.assertIn("CLI-Anmeldung", response.text)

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

    def test_private_network_preflight_is_allowed_for_zentrale(self):
        """Chrome from vos-zentrale.web.app sends Access-Control-Request-Private-Network."""
        app = FastAPI()
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["*"],
            allow_methods=["*"],
            allow_headers=["*"],
            allow_private_network=True,
        )
        app.add_middleware(copilot.PrivateNetworkHeader)
        app.include_router(copilot.router)
        response = TestClient(app).options("/api/copilot/chat", headers={
            "Origin": self.ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
            "Access-Control-Request-Private-Network": "true",
        })
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers.get("access-control-allow-private-network"), "true")

    def test_server_wires_the_header(self):
        from pathlib import Path
        text = Path(__file__).resolve().parents[2].joinpath("src", "backend", "server.py").read_text(encoding="utf-8")
        self.assertIn("PrivateNetworkHeader", text)
        self.assertIn("allow_private_network=True", text)


if __name__ == "__main__":
    unittest.main()
