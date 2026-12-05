"""Advent-Leads-Router: lokale Supabase-Anbindung — Supabase selbst bleibt unberührt."""
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import coach_advent


class AdventRouterTest(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(coach_advent.create_router())
        self.local = TestClient(app, base_url="http://127.0.0.1:9150")
        self.remote = TestClient(app, base_url="http://alpha.tail.ts.net")

    def test_missing_key_is_503_with_setup_hint(self):
        with patch.object(coach_advent, "_read_env_key", return_value=""):
            response = self.local.get("/api/advent/leads")
        self.assertEqual(response.status_code, 503)
        self.assertIn("COACH_SUPABASE_SERVICE_KEY", response.json()["detail"])

    def test_leads_come_from_the_dedicated_table_newest_first(self):
        rows = [{"name": "Test", "email": "test@example.com", "kind": "lead"}]
        with (
            patch.object(coach_advent, "_read_env_key", return_value="key"),
            patch.object(coach_advent, "list_leads", return_value=rows) as leads,
        ):
            response = self.local.get("/api/advent/leads", params={"limit": 42})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), rows)
        leads.assert_called_once_with(42)

    def test_remote_host_and_funnel_blocked(self):
        with patch.object(coach_advent, "_read_env_key", return_value="key"):
            self.assertEqual(self.remote.get("/api/advent/leads").status_code, 403)
            funnel = self.local.get("/api/advent/leads", headers={"tailscale-funnel-request": "1"})
            self.assertEqual(funnel.status_code, 403)


if __name__ == "__main__":
    unittest.main()
