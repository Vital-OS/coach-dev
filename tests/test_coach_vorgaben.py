"""Vorgaben: Serie aus dem vorhandenen Training-, Ernährungs- und Journal-Log."""
import json
import os
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi import FastAPI

from coach_vorgaben import PERIOD_ANCHOR, create_router, day_meets_goal, period_index, project, streak_for


TODAY = date(2026, 12, 13)  # Sonntag


def hit(day, text=""):
    return {"date": date.fromisoformat(day), "text": text}


class StreakTest(unittest.TestCase):
    def test_today_stays_open_when_yesterday_was_met(self):
        days = {date(2026, 12, 11), date(2026, 12, 12)}
        streak = streak_for(days, "daily", 1, TODAY)
        self.assertEqual(streak["status"], "open")
        self.assertEqual(streak["current"], 2)

    def test_two_empty_days_break_the_run(self):
        days = {date(2026, 12, 10)}
        streak = streak_for(days, "daily", 1, TODAY)
        self.assertEqual(streak["status"], "lapsed")
        self.assertEqual(streak["current"], 0)

    def test_weekly_match_uses_only_the_named_session(self):
        evidence = {"fitness": [hit("2026-12-08", "Push A"), hit("2026-12-09", "Pull")], "fuel": [], "journal": []}
        rows = project(
            [{"id": "p", "name": "Push", "cadence": "weekly", "every": 7, "source": "fitness", "match": "Push"}],
            evidence,
            TODAY,
        )
        self.assertEqual(rows[0]["streak"]["status"], "met")
        self.assertEqual(rows[0]["streak"]["current"], 1)
        self.assertEqual(rows[0]["streak"]["unit"], "Wochen")
        done = {day["date"]: day["done"] for day in rows[0]["days"]}
        self.assertTrue(done["2026-12-08"])
        self.assertFalse(done["2026-12-09"])

    def test_week_stays_open_after_last_week(self):
        evidence = {"fitness": [hit("2026-12-03", "Push")], "fuel": [], "journal": []}
        row = project(
            [{"id": "p", "name": "Push", "cadence": "weekly", "every": 7, "source": "fitness", "match": "Push"}],
            evidence,
            TODAY,
        )[0]
        self.assertEqual(row["streak"]["status"], "open")
        self.assertEqual(row["streak"]["current"], 1)

    def test_every_ten_days_is_met_inside_the_current_window(self):
        start = PERIOD_ANCHOR + timedelta(days=period_index(TODAY, "every", 10) * 10)
        evidence = {"fitness": [hit(start.isoformat(), "Beine")], "fuel": [], "journal": []}
        row = project(
            [{"id": "b", "name": "Beine", "cadence": "every", "every": 10, "source": "fitness", "match": "Beine"}],
            evidence,
            TODAY,
        )[0]
        self.assertEqual(row["streak"]["status"], "met")
        self.assertEqual(row["streak"]["unit"], "10 Tage")

    def test_fuel_day_needs_the_setup_goal(self):
        meals = [{"description": "Reis", "kcal": 600, "protein": 30, "carbs": 70, "fat": 10}]
        self.assertFalse(day_meets_goal(meals, None)[0])
        self.assertFalse(day_meets_goal(meals, {"kcal_goal": 2200, "protein_goal": 140})[0])
        self.assertTrue(day_meets_goal(meals, {"kcal_goal": 500, "protein_goal": 20})[0])
        self.assertFalse(day_meets_goal([{"description": "Wasser"}], {"kcal_goal": 500, "protein_goal": 0})[0])

    def test_fuel_needs_macros_and_journal_needs_text(self):
        evidence = {
            "fitness": [],
            "fuel": [hit("2026-12-13", "Hafer")],
            "journal": [hit("2026-12-13", "Knie ruhig")],
        }
        fuel, journal = project(
            [
                {"id": "f", "name": "Kalorien", "cadence": "daily", "every": 1, "source": "fuel", "match": ""},
                {"id": "j", "name": "Journal", "cadence": "daily", "every": 1, "source": "journal", "match": ""},
            ],
            evidence,
            TODAY,
        )
        self.assertEqual(fuel["streak"]["status"], "met")
        self.assertEqual(journal["streak"]["status"], "met")


class VorgabenHTTPTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        client = self.root / "clients" / "test-client"
        client.mkdir(parents=True)
        (client / "client.json").write_text(json.dumps({"name": "Fixture", "firebase_uid": "fixture-uid"}))
        fitness = self.root / "fitness" / "users" / "fixture-uid"
        fitness.mkdir(parents=True)
        (fitness / "workouts.json").write_text(json.dumps([{
            "id": "push-1",
            "name": "Push A",
            "block": "Push A",
            "finished_at": "2026-12-13T18:00:00+01:00",
            "sessionState": "completed",
            "exercises": [{"name": "Press"}],
        }]))
        fuel_day = self.root / "fuel" / "users" / "fixture-uid" / "nutrition"
        fuel_day.mkdir(parents=True)
        (fuel_day / "2026-12-13.json").write_text(json.dumps({
            "meals": [{"description": "Reis", "kcal": 600, "protein": 30, "carbs": 70, "fat": 10}],
        }))
        (fuel_day / "2026-12-12.json").write_text(json.dumps({"meals": [], "water_ml": 1000}))
        journal = fitness / "journal"
        journal.mkdir()
        (journal / "2026-12-13.entries.jsonl").write_text(
            json.dumps({"id": "freetext-2026-12-13", "source": "freetext", "body": "Tag war ruhig"}) + "\n"
        )
        self.app = FastAPI()
        self.app.include_router(create_router(self.root / "clients"))

    async def test_post_and_read_derived_rows(self):
        env = {"FITNESS_AGENT_HOME": str(self.root / "fitness"), "AOS_FUEL_DATA_DIR": str(self.root / "fuel")}
        goal = {"kcal_goal": 500, "protein_goal": 20}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(self.app), base_url="http://localhost") as client:
            with patch.dict(os.environ, env), patch("coach_vorgaben.fuel_targets", return_value=goal):
                created = await client.post("/api/client/test-client/vorgaben", json={
                    "name": "Push", "cadence": "weekly", "source": "fitness", "match": "Push",
                })
                self.assertEqual(created.status_code, 200, created.text)
                self.assertEqual(created.json()["task"]["streak"]["status"], "met")
                fuel = await client.post("/api/client/test-client/vorgaben", json={
                    "name": "Kalorien", "cadence": "daily", "source": "fuel",
                })
                self.assertEqual(fuel.status_code, 200, fuel.text)
                listing = await client.get("/api/client/test-client/vorgaben")
                rows = {row["name"]: row for row in listing.json()["tasks"]}
                self.assertEqual(rows["Kalorien"]["streak"]["status"], "met")
                self.assertEqual(rows["Kalorien"]["goal"], goal)
                self.assertTrue(rows["Kalorien"]["days"][-1]["done"])
                self.assertFalse(rows["Kalorien"]["days"][-2]["done"])
                gone = await client.delete(f"/api/client/test-client/vorgaben/{rows['Push']['id']}")
                self.assertEqual(gone.status_code, 200)
                left = await client.get("/api/client/test-client/vorgaben")
                self.assertEqual([row["name"] for row in left.json()["tasks"]], ["Kalorien"])


if __name__ == "__main__":
    unittest.main()
