"""Tests für coach_weekplan — Montags-Wochenplan-Entwurf (Issue #47)."""
import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import coach_weekplan as cw


MONDAY = date(2026, 11, 30)   # ein Montag
WEEK = cw.iso_week(cw.week_monday(MONDAY))


def _pulse(**over):
    base = {
        "stand": "2026-11-30",
        "rhythmus": [
            {"id": "K-01", "lage": "überfällig", "pauseTage": 31, "letzteEinheit": "2026-10-30"},
            {"id": "K-02", "lage": "im Rhythmus", "pauseTage": 2, "letzteEinheit": "2026-11-28"},
            {"id": "T-01", "lage": "fällig", "pauseTage": 10, "letzteEinheit": "2026-11-20"},
        ],
        "queue": {"pendingApproval": 5},
    }
    base.update(over)
    return base


class WeekCalcTest(unittest.TestCase):
    def test_monday_of_week(self):
        self.assertEqual(cw.week_monday(date(2026, 12, 3)), date(2026, 11, 30))  # Donnerstag → Montag
        self.assertEqual(cw.week_monday(MONDAY), MONDAY)

    def test_iso_week(self):
        self.assertEqual(cw.iso_week(date(2026, 11, 30)), "2026-W49")


class CollectCooTest(unittest.TestCase):
    def test_signals_only_due(self):
        coo = cw.collect_coo(_pulse())
        self.assertTrue(coo["available"])
        self.assertEqual(coo["ueberfaellig"], 1)
        self.assertEqual(coo["faellig"], 1)  # T-01 zählt im Puls als fällig-Signal
        self.assertEqual(len(coo["signale"]), 2)
        self.assertEqual(coo["queuePending"], 5)

    def test_missing_pulse(self):
        self.assertFalse(cw.collect_coo(None)["available"])


class CollectTest(unittest.TestCase):
    def test_reads_optional_contexts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "team/owner").mkdir(parents=True)
            (root / "team/owner/COACH-PULSE.json").write_text(json.dumps(_pulse()), encoding="utf-8")
            (root / "team/cso").mkdir(parents=True)
            (root / "team/cso/CONTEXT.md").write_text("2 offene Interessenten, Next-Step: Rückruf", encoding="utf-8")
            sections = cw.collect(root)
        self.assertTrue(sections["coo"]["available"])
        self.assertTrue(sections["cso"]["available"])
        self.assertIn("Interessenten", sections["cso"]["kontext"])
        self.assertFalse(sections["cfo"]["available"])  # keine Datei → keine Daten


class PromptTest(unittest.TestCase):
    def test_prompt_marks_missing_sections(self):
        sections = {"coo": {"available": False, "hinweis": "fehlt"}, "cso": {"available": False}, "cmo": {"available": False}, "cfo": {"available": False}, "cto": {"available": False}}
        prompt = cw.build_prompt(sections, WEEK, MONDAY)
        self.assertIn(WEEK, prompt)
        self.assertIn("keine Daten", prompt)
        self.assertIn("Vorschlag Tagesblöcke", prompt)

    def test_prompt_includes_signals(self):
        sections = {"coo": cw.collect_coo(_pulse()), "cso": {"available": False}, "cmo": {"available": False}, "cfo": {"available": False}, "cto": {"available": False}}
        prompt = cw.build_prompt(sections, WEEK, MONDAY)
        self.assertIn("K-01", prompt)
        self.assertIn("überfällig", prompt)


class RunTest(unittest.TestCase):
    def test_dry_run_no_call(self):
        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(cw, "state_path", return_value=Path(tmp) / "s.json"):
                out = cw.run("http://x", dry_run=True, today=MONDAY, root=Path(tmp))
        self.assertTrue(out["issued"])
        self.assertTrue(out["dry_run"])
        self.assertFalse((Path(tmp) / "s.json").exists())

    def test_start_marks_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            sp = Path(tmp) / "s.json"
            with patch.object(cw, "state_path", return_value=sp), \
                 patch.object(cw, "start_run", return_value={"id": "run-1"}):
                out = cw.run("http://x", today=MONDAY, root=Path(tmp))
            self.assertEqual(out["runId"], "run-1")
            state = json.loads(sp.read_text(encoding="utf-8"))
            self.assertIn(WEEK, state["issued"])

    def test_no_duplicate_same_week(self):
        with tempfile.TemporaryDirectory() as tmp:
            sp = Path(tmp) / "s.json"
            with patch.object(cw, "state_path", return_value=sp), \
                 patch.object(cw, "start_run", return_value={"id": "run-1"}) as sr:
                cw.run("http://x", today=MONDAY, root=Path(tmp))
                out2 = cw.run("http://x", today=date(2026, 12, 2), root=Path(tmp))  # gleiche Woche
            self.assertEqual(sr.call_count, 1)
            self.assertEqual(out2.get("skipped"), "bereits erzeugt")
            self.assertEqual(out2.get("runId"), "run-1")

    def test_api_error_leaves_state_untouched(self):
        import urllib.error
        with tempfile.TemporaryDirectory() as tmp:
            sp = Path(tmp) / "s.json"
            with patch.object(cw, "state_path", return_value=sp), \
                 patch.object(cw, "start_run", side_effect=urllib.error.URLError("down")):
                out = cw.run("http://x", today=MONDAY, root=Path(tmp))
            self.assertTrue(out["errors"])
            self.assertFalse(out["issued"])
            self.assertFalse(sp.exists())


if __name__ == "__main__":
    unittest.main()
