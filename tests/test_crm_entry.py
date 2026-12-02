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
    def test_workspace_is_separate_from_firebase(self):
        hub = (ROOT / 'workspace-ui/hub.html').read_text()
        self.assertIn('./practice.html', hub)
        self.assertFalse((ROOT / 'app/crm.html').exists())
        hosting = json.loads((ROOT / 'firebase.json').read_text())
        self.assertFalse(any(r['source'].startswith('/coach/') for r in hosting['hosting'][0]['rewrites']))

    def test_coach_route_serves_the_workspace_page(self):
        with tempfile.TemporaryDirectory() as tmp:
            coach = Path(tmp)
            (coach / "practice.html").write_text("<!doctype html><title>Akten</title>", encoding="utf-8")
            (coach / "index.html").write_text("<!doctype html><title>Coach</title>", encoding="utf-8")
            app = create_app(
                coach_directory=coach,
                workspace_directory=coach,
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
