"""Tests für coach_pulse — Rhythmus/Queue/Entscheide (Issue #46)."""
import json
import sqlite3
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import coach_pulse as cp


TODAY = date(2026, 11, 29)


def _workout(days_ago: int, ident: str) -> dict:
    day = TODAY - timedelta(days=days_ago)
    return {"id": ident, "finished_at": f"{day.isoformat()}T18:00:00+01:00", "sessionState": "saved"}


class RhythmTest(unittest.TestCase):
    def test_thresholds_match_praxisboard(self):
        self.assertEqual(cp._rhythm([_workout(3, "a")], TODAY)["lage"], "im Rhythmus")
        self.assertEqual(cp._rhythm([_workout(10, "a")], TODAY)["lage"], "fällig")
        self.assertEqual(cp._rhythm([_workout(31, "a")], TODAY)["lage"], "überfällig")
        self.assertEqual(cp._rhythm([], TODAY)["lage"], "keine Einheit")

    def test_counts_and_last(self):
        rows = [_workout(1, "a"), _workout(8, "b"), _workout(15, "c")]
        r = cp._rhythm(rows, TODAY)
        self.assertEqual(r["einheiten"], 3)
        self.assertEqual(r["letzteEinheit"], (TODAY - timedelta(days=1)).isoformat())
        self.assertEqual(r["pauseTage"], 1)

    def test_running_sessions_are_ignored(self):
        row = _workout(1, "a")
        row["sessionState"] = "running"
        self.assertEqual(cp._rhythm([row], TODAY)["lage"], "keine Einheit")


class BuildRhythmTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        for slug, name, role, uid in (
            ("matthias-mayer", "Matthias", "client", "uid-a"),
            ("test-eins", "Testperson", "contact", "uid-t"),
            ("bin", "bin", "client", None),  # Skriptordner ohne UID
        ):
            folder = root / slug
            folder.mkdir()
            profile = {"name": name, "role": role, "coach_visible": True}
            if uid:
                profile["firebase_uid"] = uid
            (folder / "client.json").write_text(json.dumps(profile), encoding="utf-8")
        self.root = root

    def tearDown(self):
        self.tmp.cleanup()

    def test_anonymized_ids_and_sorting(self):
        workouts = {
            "uid-a": [_workout(31, "a")],   # überfällig
            "uid-t": [_workout(2, "t")],    # im Rhythmus
        }

        def fake_logs(uid):
            return workouts.get(uid, []), uid in workouts, None

        with patch.dict("sys.modules", {"coach_local_plans": type(sys)("coach_local_plans")}):
            import sys as _s
            _s.modules["coach_local_plans"].fitness_workout_logs_for_uid = fake_logs
            rows = cp.build_rhythm(root=self.root, today=TODAY, anonymize=True)
        ids = [r["id"] for r in rows]
        self.assertIn("K-01", ids)
        self.assertIn("T-01", ids)
        self.assertNotIn("matthias-mayer", json.dumps(rows))
        # überfällig zuerst
        self.assertEqual(rows[0]["lage"], "überfällig")
        # Eintrag ohne UID bekommt „keine Einheit"
        ohne_uid = next(r for r in rows if r["lage"] == "keine Einheit")
        self.assertTrue(ohne_uid["id"].startswith("K-"))


class QueueStateTest(unittest.TestCase):
    def _db(self, rows):
        tmp = tempfile.NamedTemporaryFile(suffix=".sqlite3", delete=False)
        tmp.close()
        conn = sqlite3.connect(tmp.name)
        conn.execute("CREATE TABLE runs (id TEXT PRIMARY KEY, data TEXT NOT NULL)")
        for row in rows:
            conn.execute("INSERT INTO runs VALUES (?, ?)", (row["id"], json.dumps(row)))
        conn.commit()
        conn.close()
        return Path(tmp.name)

    def test_pending_count_and_oldest(self):
        path = self._db([
            {"id": "1", "status": "pending_approval", "createdAt": "2026-11-28T08:00:00+00:00"},
            {"id": "2", "status": "pending_approval", "createdAt": "2026-11-29T08:00:00+00:00"},
            {"id": "3", "status": "completed", "createdAt": "2026-11-27T08:00:00+00:00"},
        ])
        state = cp.queue_state(path)
        self.assertTrue(state["available"])
        self.assertEqual(state["pendingApproval"], 2)
        self.assertEqual(state["oldestPendingAt"], "2026-11-28T08:00:00+00:00")
        self.assertEqual(state["runs"], 3)

    def test_missing_db(self):
        self.assertEqual(cp.queue_state(Path("/nonexistent/x.sqlite3")), {"available": False})


class DecisionsStateTest(unittest.TestCase):
    def test_parses_without_coach_org(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "ANTWORTEN.md"
            path.write_text(
                "- 2026-11-28 09:12 · Entscheid k01-checkin: angenommen — check-in für k-01\n"
                "- 2026-11-28 09:30 · Zeile: Ruhe bewahren\n",
                encoding="utf-8",
            )
            state = cp.decisions_state(path)
        self.assertTrue(state["available"])
        self.assertEqual(state["total"], 2)
        self.assertEqual(state["recent"][0]["kind"], "Zeile")  # neueste zuerst


class CommitAndPushTest(unittest.TestCase):
    """Der Push muss synchron laufen — ein Daemon-Thread würde beim oneshot-Prozessende abgerissen.

    git-Aufruffolge in _commit_and_push:
      add → diff --cached --quiet → commit → pull --rebase --autostash → push
    """

    def _git(self, returncodes):
        calls = []
        def fake_run(cmd, **kwargs):
            calls.append(" ".join(str(c) for c in cmd))
            m = MagicMock()
            m.returncode = returncodes[len(calls) - 1]
            m.stdout = m.stderr = b""
            return m
        return calls, fake_run

    def _target(self, tmp):
        vos = Path(tmp)
        target = vos / "org" / "COACH-PULSE.json"
        target.parent.mkdir(parents=True)
        target.write_text("{}", encoding="utf-8")
        return vos, target

    def test_pushes_synchronously(self):
        with tempfile.TemporaryDirectory() as tmp:
            ws, target = self._target(tmp)
            calls, fake = self._git([0, 1, 0, 0, 0])  # diff rc 1 = es gibt Änderungen
            with patch.object(cp, "vos_repo_root", return_value=ws), \
                 patch.object(cp.subprocess, "run", side_effect=fake), \
                 patch("threading.Thread") as thread_cls:
                ok = cp._commit_and_push(target, "msg")
            self.assertTrue(ok)
            self.assertTrue(any("push" in c for c in calls), calls)
            self.assertTrue(any("pull" in c and "--rebase" in c for c in calls), calls)
            thread_cls.assert_not_called()  # kein Hintergrund-Thread

    def test_push_failure_returns_false(self):
        with tempfile.TemporaryDirectory() as tmp:
            ws, target = self._target(tmp)
            calls, fake = self._git([0, 1, 0, 0, 1])  # push schlägt fehl
            with patch.object(cp, "vos_repo_root", return_value=ws), \
                 patch.object(cp.subprocess, "run", side_effect=fake):
                self.assertFalse(cp._commit_and_push(target, "msg"))

    def test_nothing_staged_skips_push(self):
        with tempfile.TemporaryDirectory() as tmp:
            ws, target = self._target(tmp)
            calls, fake = self._git([0, 0])  # diff rc 0 = nichts gestagt
            with patch.object(cp, "vos_repo_root", return_value=ws), \
                 patch.object(cp.subprocess, "run", side_effect=fake):
                self.assertTrue(cp._commit_and_push(target, "msg"))
            self.assertEqual(len(calls), 2)  # add + diff, kein commit/pull/push


class PulsePathsTest(unittest.TestCase):
    def test_pulse_publish_path_under_vos_org(self):
        with tempfile.TemporaryDirectory() as tmp:
            vos = Path(tmp)
            with patch.object(cp, "vos_repo_root", return_value=vos):
                self.assertEqual(cp.pulse_publish_path(), vos / "org" / "COACH-PULSE.json")

    def test_default_antworten_path_under_vos_org(self):
        with tempfile.TemporaryDirectory() as tmp:
            vos = Path(tmp)
            with patch.object(cp, "vos_repo_root", return_value=vos):
                antworten = vos / "org" / "ANTWORTEN.md"
                antworten.parent.mkdir(parents=True)
                antworten.write_text("- 2026-11-28 09:12 · Zeile: test\n", encoding="utf-8")
                state = cp.decisions_state()
                self.assertTrue(state["available"])


if __name__ == "__main__":
    unittest.main()
