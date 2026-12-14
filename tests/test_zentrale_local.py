"""Lagezelt auf der Coach-API: lokale Seiten, kein Firebase-Login."""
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

REGISTRY = {
    "schema": "vos-zentrale/3",
    "oben": [],
    "gruppen": [],
    "eintraege": [{"id": "rolle-ceo", "titel": "Führung", "darstellung": "privat-html"}],
}


class ZentraleLocalTests(unittest.TestCase):
    def setUp(self):
        zentrale.reset_caches()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        shell = root / "shell"
        shell.mkdir()
        (shell / "index.html").write_text(
            '<!doctype html><title>VitalOS Zentrale</title>'
            '<p class="startup" id="startup">Zentrale wird geladen …</p>'
            '<link rel="stylesheet" href="/style.css">'
            '<a class="brand" href="/#/">Zentrale</a>'
            '<h1>VitalOS Zentrale</h1>'
            '<button id="btn-login">Mit Google anmelden</button>'
            '<script type="module" src="/app.js"></script>',
            encoding="utf-8",
        )
        (shell / "style.css").write_text("body{color:black}", encoding="utf-8")
        (shell / "app.js").write_text(
            'import { x } from "./org-data.mjs";\n'
            'const pageSlug = () => location.pathname.replace(/\\/index\\.html$/, "/").replace(/^\\/|\\/$/g,"");\n'
            'async function privateDoc(id) {\n'
            '  if (id === "coach-backend") {\n'
            '    const live = await liveCoachPulse();\n'
            '    if (live) return live;\n'
            '  }\n'
            '  if (cache.has(id)) return cache.get(id);\n'
            '  const user = auth.currentUser;\n'
            '  const snap = await getDocFromServer(doc(db, "docs", id));\n'
            '  if (!user || user !== auth.currentUser) throw new Error("Anmeldung geändert");\n'
            '  const html = snap.exists() ? snap.data().html : "<p>Inhalt fehlt.</p>";\n'
            '  cache.set(id, html);\n'
            '  return html;\n'
            '}\n'
            'const link = `<a href="/#/${x}">Übersicht</a><a href="/">zurück</a>`;\n'
            'const e = registry.eintraege.find((x) => x.id === id);\n'
            'if (e?.darstellung==="role-runtime" || e?.darstellung==="site") { location.replace(e.route); return; }\n'
            'function openView() {\n'
            '  if (!writable) return;\n'
            '}\n'
            'location.replace("/");\n'
            'boot().catch((e) => gate("Start fehlgeschlagen: " + e.message));\n',
            encoding="utf-8",
        )
        (shell / "org-data.mjs").write_text("export const x = 1;\n", encoding="utf-8")
        (shell / "role-session.mjs").write_text(
            'import { getAuth } from "https://example.invalid/auth.js";\n'
            'const back = document.createElement("a"); back.href="/";\n'
            'location.replace("/");\n',
            encoding="utf-8",
        )
        docs = root / "docs"
        docs.mkdir()
        (docs / "rolle-ceo.html").write_text("<h1>Führung lokal</h1>", encoding="utf-8")
        (root / "registry.json").write_text(json.dumps(REGISTRY), encoding="utf-8")
        env = {
            "COACH_ZENTRALE_SHELL": str(shell),
            "COACH_LAGEZELT_REGISTRY": str(root / "registry.json"),
            "COACH_LAGEZELT_DOCS": str(docs),
            "COACH_TASKWARRIOR_SCHEDULER": "0",
        }
        self._env = mock.patch.dict(os.environ, env)
        self._env.start()
        self.addCleanup(self._env.stop)
        self.addCleanup(zentrale.reset_caches)
        coach = root / "coach"
        coach.mkdir()
        (coach / "index.html").write_text("<!doctype html><title>Coach</title>", encoding="utf-8")
        self.client = TestClient(create_app(
            coach_directory=coach,
            include_fitness_api=False,
            include_fuel_api=False,
        ), base_url="http://127.0.0.1:9150")

    def test_lagezelt_reads_local_files_without_firebase(self):
        page = self.client.get("/lagezelt/")
        self.assertEqual(page.status_code, 200)
        self.assertIn("<title>VitalOS Lagezelt</title>", page.text)
        self.assertIn("Lagezelt wird geladen", page.text)
        self.assertIn('href="/lagezelt/style.css"', page.text)
        self.assertIn('src="/lagezelt/app.js"', page.text)
        self.assertIn('href="/lagezelt/#/"', page.text)
        self.assertIn(">Lagezelt</a>", page.text)
        self.assertNotIn("vos-zentrale.web.app", page.text)
        self.assertNotIn(">Zentrale</a>", page.text)
        self.assertNotIn("Mit Google anmelden", page.text)

        script = self.client.get("/lagezelt/app.js")
        self.assertEqual(script.status_code, 200)
        self.assertIn('const __zbase = "/lagezelt"', script.text)
        self.assertIn('fetch(__zbase + "/registry.json"', script.text)
        self.assertIn('fetch(__zbase + "/docs/"', script.text)
        self.assertIn("bootLocal()", script.text)
        self.assertNotIn("boot().catch", script.text)
        self.assertNotIn("getDocFromServer", script.text)
        self.assertNotIn('location.replace(e.route)', script.text)
        self.assertIn("if (!writable || !db) return;", script.text)
        self.assertTrue(script.text.startswith("import "))
        parsed = Path(self.tmp.name) / "app.mjs"
        parsed.write_text(script.text, encoding="utf-8")
        subprocess.run(["node", "--check", str(parsed)], check=True)

        registry = self.client.get("/lagezelt/registry.json")
        self.assertEqual(registry.status_code, 200)
        self.assertEqual(registry.json()["eintraege"][0]["id"], "rolle-ceo")
        self.assertEqual(registry.headers["cache-control"], "no-store")

        doc = self.client.get("/lagezelt/docs/rolle-ceo")
        self.assertEqual(doc.status_code, 200)
        self.assertIn("Führung lokal", doc.text)
        (Path(self.tmp.name) / "docs" / "chatgpt-ceo.html").write_text("<h1>CEO lokal</h1>", encoding="utf-8")
        alias = self.client.get("/lagezelt/docs/ceo")
        self.assertEqual(alias.status_code, 200)
        self.assertIn("CEO lokal", alias.text)
        self.assertEqual(self.client.get("/lagezelt/docs/Nope").status_code, 404)

        role = self.client.get("/lagezelt/ceo/", follow_redirects=False)
        self.assertEqual(role.status_code, 200)
        self.assertIn("/lagezelt/#/ceo", role.text)
        self.assertNotIn("role-gate.mjs", role.text)

        old = self.client.get("/zentrale/ceo/", follow_redirects=False)
        self.assertEqual(old.status_code, 307)
        self.assertEqual(old.headers["location"], "/lagezelt/#/ceo")

        init = self.client.get("/__/firebase/init.json")
        self.assertEqual(init.status_code, 404)
        self.assertIn("kein Firebase-Login", init.text)

    def test_off_laptop_is_refused(self):
        remote = TestClient(self.client.app, base_url="http://example.com", client=("203.0.113.9", 9))
        self.assertEqual(remote.get("/lagezelt/").status_code, 403)
        self.assertEqual(remote.get("/lagezelt/registry.json").status_code, 403)
        funnel = TestClient(self.client.app, base_url="http://127.0.0.1:9150")
        refused = funnel.get("/lagezelt/lagebrief/", headers={"tailscale-funnel-request": "true"})
        self.assertEqual(refused.status_code, 403)

    def test_missing_shell_is_a_clear_404(self):
        os.environ["COACH_ZENTRALE_SHELL"] = str(Path(self.tmp.name) / "missing")
        response = self.client.get("/lagezelt/")
        self.assertEqual(response.status_code, 404)
        self.assertIn("Lagezelt-Shell", response.json()["detail"])


if __name__ == "__main__":
    unittest.main()
