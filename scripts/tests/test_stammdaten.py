"""Stammdaten-API wraps clientctl (list/show/set dry rename)."""
from __future__ import annotations

import json
import os
import tempfile
import unittest
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient


class StammdatenApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        client = self.root / "ada"
        client.mkdir()
        (client / "client.json").write_text(
            json.dumps({"id": "ada", "name": "Ada", "status": "freund"}, ensure_ascii=False),
            encoding="utf-8",
        )
        os.environ["CLIENTS_ROOT"] = str(self.root)
        from coach_stammdaten import create_router

        app = FastAPI()
        app.include_router(create_router())
        self.client = TestClient(app, base_url="http://127.0.0.1:9150")

    def tearDown(self):
        self.tmp.cleanup()

    def test_list_show_patch_rename_dry_run(self):
        listed = self.client.get("/api/stammdaten")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.json()["clients"][0]["id"], "ada")

        shown = self.client.get("/api/stammdaten/ada")
        self.assertEqual(shown.status_code, 200)
        self.assertEqual(shown.json()["client"]["name"], "Ada")

        patched = self.client.patch(
            "/api/stammdaten/ada",
            json={"patches": {"status": "aktiv"}},
        )
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.json()["client"]["status"], "aktiv")

        rename = self.client.post(
            "/api/stammdaten/ada/rename",
            json={"new_id": "ada-lovelace", "apply": False},
        )
        self.assertEqual(rename.status_code, 200)
        body = rename.json()
        self.assertTrue(body["dry_run"])
        self.assertTrue((self.root / "ada" / "client.json").exists())

    def test_briefing_and_overdue_via_praxis(self):
        import stat
        import sys
        fake = self.root / "praxis-fake"
        fake.write_text(
            f"#!{sys.executable}\nimport json, sys\na = sys.argv[1:]\n"
            "if a[0] == 'briefing' and a[1] == 'nobody':\n"
            "    sys.stderr.write(\"Fehler: Kein Klient 'nobody'\\n\"); sys.exit(1)\n"
            "print(json.dumps({'id': a[1], 'args': a}) if a[0] == 'briefing' else json.dumps([{'id': 'ada', 'args': a}]))\n"
        )
        fake.chmod(fake.stat().st_mode | stat.S_IEXEC)
        os.environ["PRAXIS_BIN"] = str(fake)
        self.addCleanup(os.environ.pop, "PRAXIS_BIN", None)

        ok = self.client.get("/api/stammdaten/ada/briefing?days=7")
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.json()["briefing"]["args"], ["briefing", "ada", "--days", "7", "--json"])

        overdue = self.client.get("/api/stammdaten/overdue?days=3&include_contacts=true")
        self.assertEqual(overdue.status_code, 200)
        self.assertIn("--all", overdue.json()["clients"][0]["args"])

        self.assertEqual(self.client.get("/api/stammdaten/nobody/briefing").status_code, 404)


if __name__ == "__main__":
    unittest.main()
