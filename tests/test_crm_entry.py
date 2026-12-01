"""Klientenliste und Notizen sind die Supabase-Akten, nicht die lokalen Ordner."""
import json
import os
import tempfile
import unittest
from pathlib import Path

Path("/tmp/no-fitness-backend").mkdir(exist_ok=True)
os.environ.setdefault("COACH_BACKEND_ROOT", "/tmp/no-fitness-backend")
os.environ.setdefault("COACH_TASKWARRIOR_SCHEDULER", "0")

from fastapi.testclient import TestClient

from server import create_app

ROOT = Path(__file__).resolve().parents[1]


class CrmEntryTest(unittest.TestCase):
    def test_hub_opens_the_supabase_files(self):
        hub = (ROOT / "app" / "hub.html").read_text()
        self.assertIn('href="./crm.html"', hub)
        self.assertIn("Klientenakten", hub)
        self.assertIn("Nach der Session", hub)
        self.assertIn("./crm.html#/heute", hub)
        page = (ROOT / "app/src/crm/crm-main.js").read_text()
        self.assertIn("listCrmClients", page)
        self.assertIn("addCrmNote", page)
        self.assertIn('kind: "session"', page)
        self.assertIn("https://linear.app/new", page)
        self.assertIn("Klientenakten", page)
        self.assertNotIn("Klientenschmiede CRM", page)
        self.assertNotIn("KLIENT.md", page)
        self.assertNotIn("klienten-python", page)
        stand = (ROOT / "workspaces/_shared/stand.js").read_text()
        self.assertIn("role === 'coo'", stand)
        self.assertIn("kind=eq.session", stand)

    def test_coach_route_serves_the_crm_page(self):
        hosting = json.loads((ROOT / "firebase.json").read_text())
        rewrites = {item["source"]: item["destination"] for item in hosting["hosting"][0]["rewrites"]}
        self.assertEqual(rewrites["/coach/crm"], "/crm.html")
        self.assertEqual(rewrites["/coach/crm/"], "/crm.html")
        self.assertEqual(rewrites["/coach/heute"], "/crm.html")
        self.assertEqual(rewrites["/coach/heute/"], "/crm.html")

        with tempfile.TemporaryDirectory() as tmp:
            coach = Path(tmp)
            (coach / "crm.html").write_text("<!doctype html><title>Akten</title>", encoding="utf-8")
            (coach / "index.html").write_text("<!doctype html><title>Coach</title>", encoding="utf-8")
            app = create_app(
                coach_directory=coach,
                include_fitness_api=False,
                include_fuel_api=False,
            )
            client = TestClient(app)
            response = client.get("/coach/crm")
            self.assertEqual(response.status_code, 200)
            self.assertIn("Akten", response.text)
            heute = client.get("/coach/heute")
            self.assertEqual(heute.status_code, 200)
            self.assertIn("Akten", heute.text)


if __name__ == "__main__":
    unittest.main()
