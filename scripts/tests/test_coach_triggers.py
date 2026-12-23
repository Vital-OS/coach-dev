"""Tests für coach_triggers — Trigger-Regeln, Sperrfrist, Eskalation (Issue #46)."""
import json
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "src" / "backend"))

import coach_triggers as ct


TODAY = date(2026, 11, 29)


def _entry(ident, lage, pause, rolle="client"):
    return {"id": ident, "rolle": rolle, "lage": lage, "pauseTage": pause, "letzteEinheit": "2026-10-28"}


class DueTriggersTest(unittest.TestCase):
    def test_only_due_stages_trigger(self):
        rhythm = [
            _entry("a", "im Rhythmus", 2),
            _entry("b", "fällig", 10),
            _entry("c", "überfällig", 20),
            _entry("d", "keine Einheit", None),
        ]
        due = ct.due_triggers(rhythm, {"fired": {}}, TODAY)
        self.assertEqual([d["id"] for d in due], ["b", "c"])

    def test_contacts_never_trigger(self):
        rhythm = [_entry("t-01", "überfällig", 30, rolle="contact")]
        self.assertEqual(ct.due_triggers(rhythm, {"fired": {}}, TODAY), [])

    def test_cooldown_blocks_repeat_same_stage(self):
        state = {"fired": {"b": {"date": (TODAY - timedelta(days=3)).isoformat(), "lage": "fällig"}}}
        rhythm = [_entry("b", "fällig", 13)]
        self.assertEqual(ct.due_triggers(rhythm, state, TODAY), [])

    def test_cooldown_expired_allows_repeat(self):
        state = {"fired": {"b": {"date": (TODAY - timedelta(days=7)).isoformat(), "lage": "fällig"}}}
        rhythm = [_entry("b", "fällig", 17)]
        self.assertEqual(len(ct.due_triggers(rhythm, state, TODAY)), 1)

    def test_escalation_fires_earlier(self):
        # „fällig" vor 2 Tagen ausgelöst, jetzt „überfällig" → neue Stufe, darf auslösen
        state = {"fired": {"b": {"date": (TODAY - timedelta(days=2)).isoformat(), "lage": "fällig"}}}
        rhythm = [_entry("b", "überfällig", 16)]
        self.assertEqual(len(ct.due_triggers(rhythm, state, TODAY)), 1)

    def test_deescalation_does_not_fire(self):
        # war „überfällig", jetzt wieder „fällig" (hat trainiert) → keine neue Meldung
        state = {"fired": {"b": {"date": (TODAY - timedelta(days=2)).isoformat(), "lage": "überfällig"}}}
        rhythm = [_entry("b", "fällig", 9)]
        self.assertEqual(ct.due_triggers(rhythm, state, TODAY), [])


class RunTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.state = Path(self.tmp.name) / "triggers.json"
        self.patches = [patch.object(ct, "state_path", lambda: self.state)]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.tmp.cleanup()

    def _fake_rhythm(self):
        return [_entry("matthias-mayer", "überfällig", 31)]

    def test_dry_run_writes_nothing(self):
        import types
        fake_pulse = types.ModuleType("coach_pulse")
        fake_pulse.build_rhythm = lambda **kw: self._fake_rhythm()
        with patch.dict("sys.modules", {"coach_pulse": fake_pulse}):
            out = ct.run("http://127.0.0.1:1", dry_run=True, today=TODAY)
        self.assertEqual(out["due"], 1)
        self.assertTrue(out["started"][0]["dry_run"])
        self.assertFalse(self.state.exists())

    def test_start_marks_state_and_payload(self):
        import types
        calls = []

        def fake_start(api, trigger):
            calls.append((api, trigger))
            return {"id": "run-1", "title": "t"}

        fake_pulse = types.ModuleType("coach_pulse")
        fake_pulse.build_rhythm = lambda **kw: self._fake_rhythm()
        with patch.dict("sys.modules", {"coach_pulse": fake_pulse}), \
             patch.object(ct, "start_run", fake_start):
            out = ct.run("http://x", today=TODAY)
        self.assertEqual(len(out["started"]), 1)
        state = json.loads(self.state.read_text(encoding="utf-8"))
        self.assertIn("matthias-mayer", state["fired"])
        self.assertEqual(state["fired"]["matthias-mayer"]["lage"], "überfällig")
        # Zweiter Lauf: Sperrfrist greift
        with patch.dict("sys.modules", {"coach_pulse": fake_pulse}), \
             patch.object(ct, "start_run", fake_start):
            out2 = ct.run("http://x", today=TODAY + timedelta(days=1))
        self.assertEqual(out2["due"], 0)

    def test_api_error_leaves_state_untouched(self):
        import types
        import urllib.error

        def failing(api, trigger):
            raise urllib.error.URLError("down")

        fake_pulse = types.ModuleType("coach_pulse")
        fake_pulse.build_rhythm = lambda **kw: self._fake_rhythm()
        with patch.dict("sys.modules", {"coach_pulse": fake_pulse}), \
             patch.object(ct, "start_run", failing):
            out = ct.run("http://x", today=TODAY)
        self.assertEqual(len(out["errors"]), 1)
        state = json.loads(self.state.read_text(encoding="utf-8"))
        self.assertNotIn("matthias-mayer", state.get("fired", {}))


if __name__ == "__main__":
    unittest.main()
