"""Video-Control-API hinter /videos/api: Health, SSRF-Schutz und ffmpeg-Schnitt."""
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault("COACH_TASKWARRIOR_SCHEDULER", "0")

from fastapi.testclient import TestClient

import video_api
from server import create_app


def make_tiny_video(path: Path) -> None:
    subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
         "-f", "lavfi", "-i", "testsrc=duration=2:size=128x96:rate=10",
         "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", str(path)],
        check=True, capture_output=True,
    )


class VideoApiTest(unittest.TestCase):
    def setUp(self):
        self._cache = tempfile.TemporaryDirectory()
        self.addCleanup(self._cache.cleanup)
        patcher = mock.patch.dict(os.environ, {"COACH_VIDEO_CACHE": self._cache.name})
        patcher.start()
        self.addCleanup(patcher.stop)
        with tempfile.TemporaryDirectory() as tmp:
            coach = Path(tmp)
            (coach / "index.html").write_text("<!doctype html><title>Coach</title>", encoding="utf-8")
            self.client = TestClient(create_app(
                coach_directory=coach,
                include_fitness_api=False,
                include_fuel_api=False,
            ))

    def test_health_reports_ffmpeg_and_cache(self):
        response = self.client.get("/videos/api/health")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["ok"])
        self.assertIsInstance(body["ffmpeg"], bool)
        self.assertEqual(body["cache"]["files"], 0)

    def test_rejects_internal_urls(self):
        for url in ("http://127.0.0.1:9150/x", "http://localhost/x",
                    "http://100.100.1.1/x", "file:///etc/passwd", "ftp://example.com/x"):
            response = self.client.post("/videos/api/cache", json={"url": url})
            self.assertEqual(response.status_code, 400, url)

    def test_cut_roundtrip_reuses_cache_and_reports_duration(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "source.mp4"
            make_tiny_video(source)
            with mock.patch.object(video_api, "fetch_to_cache", return_value=source) as fetch:
                response = self.client.post("/videos/api/cut", json={
                    "url": "https://firebasestorage.googleapis.com/example.mp4", "start": 0.2, "end": 1.2,
                })
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["content-type"], "video/mp4")
            self.assertAlmostEqual(float(response.headers["X-Duration-Seconds"]), 1.0, delta=0.3)
            fetch.assert_called_once()
            # Gleicher Ausschnitt noch einmal: ffmpeg-Ergebnis kommt aus dem Cache.
            with mock.patch.object(video_api, "fetch_to_cache", return_value=source) as fetch:
                again = self.client.post("/videos/api/cut", json={
                    "url": "https://firebasestorage.googleapis.com/example.mp4", "start": 0.2, "end": 1.2,
                })
            self.assertEqual(again.status_code, 200)
            self.assertEqual(again.content, response.content)

    def test_cut_rejects_invalid_ranges(self):
        response = self.client.post("/videos/api/cut", json={
            "url": "https://firebasestorage.googleapis.com/example.mp4", "start": 5, "end": 2,
        })
        self.assertEqual(response.status_code, 400)
        response = self.client.post("/videos/api/cut", json={
            "url": "https://firebasestorage.googleapis.com/example.mp4", "start": 0, "end": 61,
        })
        self.assertEqual(response.status_code, 400)

    def test_unknown_cache_id_is_404(self):
        self.assertEqual(self.client.get("/videos/api/cache/deadbeef").status_code, 404)
        # Pfad-Validierung direkt: "../etc" und Sonderzeichen werden abgewiesen,
        # bevor irgendein Dateisystempfad gebaut wird.
        with self.assertRaises(Exception):
            video_api.cached_path("../etc")
        with self.assertRaises(Exception):
            video_api.cached_path("dead beef")


if __name__ == "__main__":
    unittest.main()
