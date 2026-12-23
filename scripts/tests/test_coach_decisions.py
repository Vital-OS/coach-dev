"""Tests für coach_decisions — ANTWORTEN.md → C-Suite-Aufträge (Issue #45)."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src" / "backend"))

import coach_decisions as cd


ANSWERS = """# Antworten des Owners

Aus dem Org-Dashboard über coach-api `/api/org`.

- 2026-11-28 09:12 · Entscheid k01-checkin: angenommen — check-in für matthias-mayer nach 21 Tagen
- 2026-11-28 09:30 · Zeile: Bitte Ruhe bewahren
- 2026-11-28 10:05 · Entscheid k01-preise: abgelehnt — Preise bleiben
- 2026-11-29 06:45 · Entscheid k02-vorbereitung: angenommen — Gesprächsvorbereitung für test-person
"""


class ParseTest(unittest.TestCase):
    def test_parse_rows(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "ANTWORTEN.md"
            path.write_text(ANSWERS, encoding="utf-8")
            rows = cd.parse_answers(path)
        self.assertEqual(len(rows), 4)
        self.assertEqual(rows[0]["kind"], "Entscheid")
        self.assertEqual(rows[0]["id"], "k01-checkin")
        self.assertEqual(rows[1]["kind"], "Zeile")

    def test_missing_file(self):
        self.assertEqual(cd.parse_answers(Path("/nonexistent/ANTWORTEN.md")), [])


class RouteTest(unittest.TestCase):
    def _row(self, kind="Entscheid", text="", ident="x-1"):
        return {"at": "2026-11-28 09:12", "kind": kind, "id": ident, "text": text, "lineno": 1}

    def test_rejected_never_routed(self):
        row = self._row(text="abgelehnt — check-in für wer-auch-immer")
        self.assertIsNone(cd.route(row))

    def test_accepted_checkin_routes_to_coo(self):
        row = self._row(text="angenommen — check-in für matthias-mayer nach 21 Tagen")
        job = cd.route(row)
        self.assertIsNotNone(job)
        self.assertEqual(job["workspaceId"], "coo")
        self.assertEqual(job["skillId"], "draft_checkin_reminder")
        self.assertEqual(job["context"]["clientId"], "matthias-mayer")
        self.assertEqual(job["context"]["daysSince"], 21)

    def test_accepted_prepare_routes_to_deep_dive(self):
        row = self._row(text="angenommen — Gesprächsvorbereitung für test-person")
        job = cd.route(row)
        self.assertEqual(job["skillId"], "deep_dive_notes")
        self.assertEqual(job["context"]["clientId"], "test-person")

    def test_plain_line_unrouted(self):
        row = self._row(kind="Zeile", text="Bitte Ruhe bewahren", ident=None)
        self.assertIsNone(cd.route(row))

    def test_decision_without_status_untouched(self):
        row = self._row(text="unklarer Status")
        self.assertIsNone(cd.route(row))


class ProcessTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.answers = root / "team" / "owner" / "ANTWORTEN.md"
        self.answers.parent.mkdir(parents=True)
        self.answers.write_text(ANSWERS, encoding="utf-8")
        self.state = root / "decisions.json"
        self.patches = [
            patch.object(cd, "answers_file", lambda: self.answers),
            patch.object(cd, "state_path", lambda: self.state),
        ]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.tmp.cleanup()

    def test_dry_run_starts_nothing_and_writes_nothing(self):
        out = cd.process("http://127.0.0.1:1", dry_run=True)
        self.assertFalse(self.state.exists())
        # 2 routbare angenommene Entscheide
        self.assertEqual(len(out["started"]), 2)
        self.assertTrue(all(item.get("dry_run") for item in out["started"]))
        # „Zeile" landet als unrouted-Hinweis
        self.assertEqual(len(out["unrouted"]), 1)

    def test_checkpoint_prevents_double_processing(self):
        calls = []

        def fake_start(api, job):
            calls.append(job)
            return {"id": f"run-{len(calls)}", "title": "t"}

        with patch.object(cd, "start_run", fake_start):
            first = cd.process("http://x")
            second = cd.process("http://x")
        self.assertEqual(len(first["started"]), 2)
        self.assertEqual(len(second["started"]), 0)
        self.assertEqual(second["skipped"], 3)  # 2 angenommen + 1 abgelehnt markiert
        self.assertTrue(self.state.exists())

    def test_api_error_does_not_checkpoint(self):
        import urllib.error

        def failing(api, job):
            raise urllib.error.URLError("down")

        with patch.object(cd, "start_run", failing):
            out = cd.process("http://x")
        self.assertEqual(len(out["errors"]), 2)
        state = json.loads(self.state.read_text(encoding="utf-8"))
        # Fehlgeschlagene Zeilen dürfen nicht als verarbeitet markiert sein
        self.assertNotIn("2026-11-28 09:12 · Entscheid k01-checkin", state["processed"])


if __name__ == "__main__":
    unittest.main()
