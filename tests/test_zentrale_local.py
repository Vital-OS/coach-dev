"""Lokale Zentrale: Shell unter /zentrale, Firebase-Init auf dem Laptop."""
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

os.environ.setdefault("COACH_TASKWARRIOR_SCHEDULER", "0")

from fastapi.testclient import TestClient

import coach_zentrale_local as zentrale
from server import create_app

INIT = {
    "apiKey": "test-key",
    "authDomain": "vitalos-prod.firebaseapp.com",
    "projectId": "vitalos-prod",
    "appId": "1:1:web:test",
}
GATE = (
    '<!doctype html><html><head><meta name="role" content="ceo">'
    '<meta name="version" content="ab"><link rel="stylesheet" href="/style.css"></head>'
    '<body><a href="/">Zur Zentrale</a>'
    '<script type="module" src="/role-gate.mjs"></script></body></html>'
)


class ZentraleLocalTests(unittest.TestCase):
    def setUp(self):
        zentrale.reset_caches()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        shell = Path(self.tmp.name)
        (shell / "index.html").write_text(
            '<!doctype html><title>VitalOS Zentrale</title>'
            '<link rel="stylesheet" href="/style.css">'
            '<a class="brand" href="/#/">Zentrale</a>'
            '<button id="btn-login">Mit Google anmelden</button>'
            '<script type="module" src="/app.js"></script>',
            encoding="utf-8",
        )
        (shell / "style.css").write_text("body{color:black}", encoding="utf-8")
        (shell / "app.js").write_text(
            'import { x } from "./org-data.mjs";\n'
            'const pageSlug = () => location.pathname.replace(/\\/index\\.html$/, "/").replace(/^\\/|\\/$/g,"");\n'
            'const link = `<a href="/#/${x}">Übersicht</a><a href="/">zurück</a>`;\n'
            'location.replace("/");\n',
            encoding="utf-8",
        )
        (shell / "org-data.mjs").write_text("export const x = 1;\n", encoding="utf-8")
        (shell / "role-session.mjs").write_text(
            'import { getAuth } from "https://example.invalid/auth.js";\n'
            'const back = document.createElement("a"); back.href="/";\n'
            'location.replace("/");\n',
            encoding="utf-8",
        )
        env = {
            "COACH_ZENTRALE_SHELL": str(shell),
            "COACH_ZENTRALE_INIT_JSON": json.dumps(INIT),
            "COACH_ZENTRALE_GATE_HTML": GATE,
            "COACH_TASKWARRIOR_SCHEDULER": "0",
        }
        self._env = mock.patch.dict(os.environ, env)
        self._env.start()
        self.addCleanup(self._env.stop)
        self.addCleanup(zentrale.reset_caches)
        coach = Path(self.tmp.name) / "coach"
        coach.mkdir()
        (coach / "index.html").write_text("<!doctype html><title>Coach</title>", encoding="utf-8")
        self.client = TestClient(create_app(
            coach_directory=coach,
            include_fitness_api=False,
            include_fuel_api=False,
        ), base_url="http://127.0.0.1:9150")

    def test_shell_and_init_stay_on_the_laptop(self):
        page = self.client.get("/zentrale/")
        self.assertEqual(page.status_code, 200)
        self.assertIn("Mit Google anmelden", page.text)
        self.assertIn('href="/zentrale/style.css"', page.text)
        self.assertIn('src="/zentrale/app.js"', page.text)
        self.assertIn('href="/zentrale/#/"', page.text)
        self.assertEqual(page.headers["cross-origin-opener-policy"], "same-origin-allow-popups")
        self.assertNotIn("vos-zentrale.web.app", page.text)

        brief = self.client.get("/zentrale/lagebrief/")
        self.assertEqual(brief.status_code, 200)
        self.assertIn("Mit Google anmelden", brief.text)

        script = self.client.get("/zentrale/app.js")
        self.assertEqual(script.status_code, 200)
        self.assertIn('const __zbase = "/zentrale"', script.text)
        self.assertIn('href="/zentrale/#/', script.text)
        self.assertIn('href="/zentrale/"', script.text)
        self.assertTrue(script.text.startswith("import "))
        parsed = Path(self.tmp.name) / "app.mjs"
        parsed.write_text(script.text, encoding="utf-8")
        subprocess.run(["node", "--check", str(parsed)], check=True)

        init = self.client.get("/__/firebase/init.json")
        self.assertEqual(init.status_code, 200)
        self.assertEqual(init.json()["projectId"], "vitalos-prod")
        self.assertEqual(init.headers["cache-control"], "no-store")

        gate = self.client.get("/zentrale/ceo/")
        self.assertEqual(gate.status_code, 200)
        self.assertIn('src="/zentrale/role-gate.mjs"', gate.text)
        self.assertIn('href="/zentrale/"', gate.text)

        session = self.client.get("/role-session.mjs")
        self.assertEqual(session.status_code, 200)
        self.assertIn('const __zbase = "/zentrale"', session.text)
        self.assertIn('back.href="/zentrale/"', session.text)

    def test_off_laptop_is_refused(self):
        remote = TestClient(self.client.app, base_url="http://example.com", client=("203.0.113.9", 9))
        self.assertEqual(remote.get("/zentrale/").status_code, 403)
        self.assertEqual(remote.get("/__/firebase/init.json").status_code, 403)
        funnel = TestClient(self.client.app, base_url="http://127.0.0.1:9150")
        refused = funnel.get("/zentrale/lagebrief/", headers={"tailscale-funnel-request": "true"})
        self.assertEqual(refused.status_code, 403)

    def test_missing_shell_is_a_clear_404(self):
        os.environ["COACH_ZENTRALE_SHELL"] = str(Path(self.tmp.name) / "missing")
        response = self.client.get("/zentrale/")
        self.assertEqual(response.status_code, 404)
        self.assertIn("Zentrale-Shell", response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
