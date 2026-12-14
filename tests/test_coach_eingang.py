"""Eingang kommt aus den Tools, nicht aus org/EINGANG.json."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault("COACH_TASKWARRIOR_SCHEDULER", "0")

from fastapi.testclient import TestClient

import coach_eingang
import coach_zentrale_local as zentrale
from server import create_app


class EingangTests(unittest.TestCase):
    def tearDown(self):
        coach_eingang.reset_cache()

    def test_models_use_the_tool_payload_and_not_a_json_copy(self):
        payload = {
            "geholt": "2026-12-14T18:00:00+00:00",
            "eintraege": [{
                "quelle": "Linear", "id": "VIT-9", "titel": "Angebot schicken",
                "url": "https://linear.app/x/VIT-9", "stand": "Started", "wann": "2026-12-14", "rang": 2,
            }],
            "fehler": [],
            "linear_offen": 1,
            "github_issues_offen": 0,
            "github_prs_offen": None,
        }
        models = coach_eingang._models(payload)
        raw = json.dumps(models)
        self.assertNotIn("EINGANG", raw)
        self.assertNotIn("neuLetzte7Tage", raw)
        self.assertIn("VIT-9", raw)
        self.assertEqual(models["leitstand"]["panels"][0]["wert"], 1)
        self.assertEqual(models["leitstand"]["panels"][2]["wert"], "—")
        self.assertIn("Atlassian", models["lagebrief"]["ausgabe"]["fuss"])

    def test_lagebrief_route_renders_the_live_page(self):
        coach_eingang.reset_cache()
        zentrale.reset_caches()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        shell = root / "shell"
        shell.mkdir()
        (shell / "index.html").write_text("<title>VitalOS Zentrale</title>", encoding="utf-8")
        docs = root / "docs"
        docs.mkdir()
        (root / "registry.json").write_text('{"eintraege":[]}', encoding="utf-8")
        coach = root / "coach"
        coach.mkdir()
        (coach / "index.html").write_text("<title>Coach</title>", encoding="utf-8")
        env = {
            "COACH_ZENTRALE_SHELL": str(shell),
            "COACH_LAGEZELT_REGISTRY": str(root / "registry.json"),
            "COACH_LAGEZELT_DOCS": str(docs),
            "COACH_TASKWARRIOR_SCHEDULER": "0",
        }
        with mock.patch.dict(os.environ, env), mock.patch.object(
            zentrale, "render_page", return_value="<!doctype html><title>Lagebrief</title><p>VIT-9 live</p>",
        ) as render:
            client = TestClient(create_app(
                coach_directory=coach, include_fitness_api=False, include_fuel_api=False,
            ), base_url="http://127.0.0.1:9150")
            page = client.get("/lagezelt/docs/lagebrief")
            old = client.get("/lagezelt/docs/zwischen-lagebrief")
        self.assertEqual(page.status_code, 200)
        self.assertEqual(old.status_code, 200)
        self.assertIn("VIT-9 live", page.text)
        self.assertEqual(render.call_args.args[0], "lagebrief")
        self.assertEqual(page.headers["cache-control"], "no-store")


if __name__ == "__main__":
    unittest.main()
