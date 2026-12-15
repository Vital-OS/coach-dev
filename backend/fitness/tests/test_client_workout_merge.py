"""Namen an eine bestehende Tages-Session hängen, ohne den Finisher zu löschen."""
from __future__ import annotations

import unittest

from fitness.coach.client_session import _exact_record, _slug, merge_exercises


class MergeExercisesTests(unittest.TestCase):
    def test_appends_names_and_keeps_finisher(self):
        existing = {
            "date": "2026-12-08",
            "sessionMode": "cardio",
            "exercises": [],
            "activity": {"type": "hiit", "label": "HIIT ABS", "duration": 6},
            "activityAddons": [{"type": "hiit", "label": "HIIT ABS", "duration": 6}],
            "notes": "6Pack · Tag 1",
        }
        incoming = [
            {"id": "pec", "name": "Pec Deck", "setsArray": []},
            {"id": "dips", "name": "Dips", "setsArray": []},
        ]
        session, added, skipped = merge_exercises(
            existing, incoming, location="FitInn Wien Mitte"
        )
        self.assertEqual([item["name"] for item in added], ["Pec Deck", "Dips"])
        self.assertEqual(skipped, [])
        self.assertEqual(session["activity"]["label"], "HIIT ABS")
        self.assertEqual(session["activityAddons"][0]["duration"], 6)
        self.assertEqual(session["notes"], "6Pack · Tag 1")
        self.assertEqual(session["location"], "FitInn Wien Mitte")
        self.assertEqual(session["sessionMode"], "strength")
        self.assertEqual(session["exercises"][0]["setsArray"], [])
        self.assertNotIn("reps", session["exercises"][0])

    def test_does_not_duplicate_an_id(self):
        existing = {"exercises": [{"id": "dips", "name": "Dips", "setsArray": []}]}
        session, added, skipped = merge_exercises(
            existing, [{"id": "dips", "name": "Dips", "setsArray": []}]
        )
        self.assertEqual(added, [])
        self.assertEqual(skipped[0]["id"], "dips")
        self.assertEqual(len(session["exercises"]), 1)

    def test_only_the_same_name_matches_and_umlauts_stay_in_the_slug(self):
        from types import SimpleNamespace

        dips = SimpleNamespace(
            exercise_id="yuhonas_bench_dips", display_name="Bank-Dips (Bench Dips)",
            german="", english="Bench Dips", source="yuhonas", aliases=[], search_aliases=["Dips"],
        )
        pec = SimpleNamespace(
            exercise_id="wger_1689", display_name="Pec Deck",
            german="Pec Deck", english="Pec Deck", source="wger", aliases=[], search_aliases=[],
        )
        self.assertIsNone(_exact_record("Dips", [dips, pec]))
        self.assertEqual(_exact_record("Pec Deck", [dips, pec]).exercise_id, "wger_1689")
        self.assertEqual(_slug("Überzugmaschine"), "ueberzugmaschine")


if __name__ == "__main__":
    unittest.main()
