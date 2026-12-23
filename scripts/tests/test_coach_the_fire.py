"""THE FIRE 4x4-Router: lokale Supabase-Anbindung — Supabase selbst bleibt unberührt."""
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import coach_the_fire


class TheFireRouterTest(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(coach_the_fire.create_router())
        self.local = TestClient(app, base_url="http://127.0.0.1:9150")
        self.remote = TestClient(app, base_url="http://alpha.tail.ts.net")

    def test_missing_key_is_503_with_setup_hint(self):
        with patch.object(coach_the_fire, "_read_env_key", return_value=""):
            response = self.local.get("/api/the-fire/blueprints")
        self.assertEqual(response.status_code, 503)
        self.assertIn("COACH_THE_FIRE_SERVICE_KEY", response.json()["detail"])

    def test_list_and_set_use_the_dedicated_rpcs(self):
        calls = []

        def fake_call(function, payload):
            calls.append((function, payload))
            return []

        with (
            patch.object(coach_the_fire, "_read_env_key", return_value="key"),
            patch.object(coach_the_fire, "_call", side_effect=fake_call),
        ):
            self.assertEqual(self.local.get("/api/the-fire/blueprints").status_code, 200)
            self.assertEqual(calls[0][0], "the_fire_4x4_list_blueprints")

            response = self.local.post(
                "/api/the-fire/blueprint",
                json={"recipient": " Klient@Example.COM ", "enabled": False},
            )
            self.assertEqual(response.status_code, 200)
            self.assertEqual(
                calls[1],
                (
                    "the_fire_4x4_set_blueprint",
                    {"p_recipient": "klient@example.com", "p_days": None, "p_enabled": False},
                ),
            )

    def test_remote_host_and_funnel_blocked(self):
        with patch.object(coach_the_fire, "_read_env_key", return_value="key"):
            self.assertEqual(self.remote.get("/api/the-fire/blueprints").status_code, 403)
            funnel = self.local.get(
                "/api/the-fire/blueprints", headers={"tailscale-funnel-request": "1"}
            )
            self.assertEqual(funnel.status_code, 403)
            self.assertEqual(
                self.remote.post(
                    "/api/the-fire/blueprint", json={"recipient": "k@example.com"}
                ).status_code,
                403,
            )


if __name__ == "__main__":
    unittest.main()
