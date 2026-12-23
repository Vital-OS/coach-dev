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


if __name__ == "__main__":
    unittest.main()
