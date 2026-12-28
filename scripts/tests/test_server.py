"""Isolated Coach gateway checks; never use a live catalog backend or user data."""
from contextlib import asynccontextmanager
import gzip
import json
from unittest.mock import patch
import tempfile
import unittest
from pathlib import Path

import httpx

from server import create_app


class CoachServerTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="coach-server-test-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.catalog = self.root / "catalog"
        self.coach = self.root / "coach"
        for path, text in [(self.catalog, "catalog"), (self.coach, "coach")]:
            path.mkdir()
            (path / "index.html").write_text(text)
        (self.coach / "coach-centre.html").write_text("coach")
        self.requests = []

    @asynccontextmanager
    async def client(self, handler=None, backend_urls=None, include_fitness_api=False,
                     include_fuel_api=False, upstream_url="http://catalog.test:9150"):
        def backend(request):
            self.requests.append(request)
            return handler(request) if handler else httpx.Response(200, stream=httpx.ByteStream(b'{"ok":true}'))
        # Gateway-Tests default ohne lokale Domain-APIs, damit Proxy-Fixtures greifen.
        # Hub aus: Tests erwarten Catalog auf / ohne ~/.local/vital-hub.
        app = create_app(catalog_directory=self.catalog, coach_directory=self.coach,
                         hub_directory=self.root / "no-hub",
                         upstream_url=upstream_url, backend_urls=backend_urls,
                         transport=httpx.MockTransport(backend),
                         include_fitness_api=include_fitness_api,
                         include_fuel_api=include_fuel_api)
        # Gateway tests use synthetic workspaces and must not start the real local scheduler.
        with patch.dict("os.environ", {"COACH_TASKWARRIOR_SCHEDULER": "0"}):
            async with app.router.lifespan_context(app):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://testserver", follow_redirects=True) as client:
                    yield client

    async def test_ui_mounts_and_missing_assets(self):
        async with self.client() as client:
            self.assertEqual((await client.get("/")).text, "catalog")
            self.assertEqual((await client.get("/catalog-ui/")).text, "catalog")
            self.assertEqual((await client.get("/coach/")).text, "coach")
            self.assertEqual((await client.get("/coach", follow_redirects=False)).headers["location"], "/coach/centre")
            self.assertEqual((await client.head("/")).content, b"")
            self.assertEqual((await client.get("/assets/missing.js")).status_code, 404)
            self.assertEqual((await client.get("/coach/assets/missing.js")).status_code, 404)
            self.assertTrue((await client.get("/_coach/health")).json()["catalog_ready"])
        self.assertFalse(self.requests)

    async def test_local_frontends(self):
        with patch("pathlib.Path.home", return_value=self.root):
            async with self.client() as client:
                for name in ("fitness", "fuel", "relax"):
                    dist = self.root / ".local" / f"{name}-dev" / "dist"
                    url = f"/{name}/"
                    self.assertEqual((await client.get(url)).status_code, 503)
                    dist.mkdir(parents=True)
                    (dist / "index.html").write_text(name)
                    self.assertEqual((await client.get(url)).text, name)
                    self.assertEqual((await client.get(url+"missing.js")).status_code, 404)
                self.assertTrue((await client.get("/_coach/health")).json()["fitness_frontend_ready"])
                self.assertEqual((await client.get("/api/jobs/bookmarks")).status_code, 403)

    async def test_fitness_path_legacy_spa_via_env(self):
        spa = self.root / "fitness-spa"
        spa.mkdir()
        (spa / "index.html").write_text("legacy-spa")
        with patch.dict("os.environ", {"COACH_FITNESS_FRONTEND_DIR": str(spa)}):
            async with self.client() as client:
                self.assertEqual((await client.get("/fitness/")).text, "legacy-spa")
        self.assertFalse(self.requests)

    async def test_proxy_preserves_payload_query_status_and_cookies(self):
        def reply(request):
            return httpx.Response(409, headers=[("set-cookie", "a=1"), ("set-cookie", "b=2")],
                                  stream=httpx.ByteStream(b'{"detail":"conflict"}'))
        async with self.client(reply) as client:
            response = await client.post("/fitness/inbox/item/approve?source=a%2Fb", content=b'{"approved":true}',
                                   headers={"content-type": "application/json", "connection": "x-private", "x-private": "drop"})
            self.assertEqual(response.status_code, 409)
            self.assertEqual(response.headers.get_list("set-cookie"), ["a=1", "b=2"])
            request = self.requests[0]
            self.assertEqual(str(request.url), "http://catalog.test:9150/fitness/inbox/item/approve?source=a%2Fb")
            self.assertEqual(request.content, b'{"approved":true}')
            self.assertNotIn("x-private", request.headers)

    async def test_compressed_response_is_not_corrupted(self):
        packed = gzip.compress(b'{"ok":true}')
        async with self.client(lambda request: httpx.Response(200, headers={"content-encoding": "gzip", "content-length": str(len(packed))},
                                                      stream=httpx.ByteStream(packed))) as client:
            self.assertEqual((await client.get("/api/fitness/health")).json(), {"ok": True})

    async def test_backend_failure_does_not_hide_local_health(self):
        def unavailable(request):
            raise httpx.ConnectError("unavailable", request=request)
        async with self.client(unavailable) as client:
            self.assertEqual((await client.get("/api/fitness/health")).status_code, 502)
            self.assertEqual((await client.get("/_coach/health")).status_code, 200)

    async def test_static_paths_cannot_escape_build_or_follow_external_symlinks(self):
        (self.root / "secret.txt").write_text("secret")
        (self.catalog / "leak.txt").symlink_to(self.root / "secret.txt")
        async with self.client() as client:
            for path in ["/leak.txt", "/%2e%2e%2fsecret.txt", "/coach/%2e%2e%2fsecret.txt"]:
                self.assertEqual((await client.get(path)).status_code, 403, path)

    async def test_missing_catalog_does_not_fall_back_to_cloud_ui(self):
        (self.catalog / "index.html").unlink()
        async with self.client() as client:
            self.assertEqual((await client.get("/")).status_code, 503)
            self.assertEqual((await client.get("/coach/")).text, "coach")

    async def test_domains_route_to_their_own_backend_and_preserve_suffix(self):
        origins = {"fuel": "http://fuel.test:4000", "relax": "http://relax.test:9123"}
        async with self.client(backend_urls=origins) as client:
            for incoming, outgoing in [
                ("/api/fuel/nutrition?date=2026-10-21", "http://fuel.test:4000/nutrition?date=2026-10-21"),
                ("/fuel-api/journal", "http://fuel.test:4000/journal"),
                ("/api/relax/techniques", "http://relax.test:9123/techniques"),
                ("/relax-api/health", "http://relax.test:9123/health"),
                ("/api/fitness/exercise/a%2Fb", "http://catalog.test:9150/exercise/a%2Fb"),
                ("/api/%66uel/nutrition", "http://fuel.test:4000/nutrition"),
                ("/api/workouts", "http://catalog.test:9150/api/workouts"),
                ("/session?uid=fixture", "http://catalog.test:9150/session?uid=fixture"),
            ]:
                self.assertEqual((await client.get(incoming)).status_code, 200)
                self.assertEqual(str(self.requests[-1].url), outgoing)

    async def test_readiness_reports_each_domain_without_changing_liveness(self):
        def reply(request):
            return httpx.Response(503 if request.url.host == "relax.test" else 200,
                                  stream=httpx.ByteStream(b'{}'))
        async with self.client(reply, {"relax": "http://relax.test:9123"}) as client:
            response = (await client.get("/_coach/backends")).json()
            self.assertFalse(response["ok"])
            self.assertTrue(response["backends"]["fitness"]["ready"])
            self.assertFalse(response["backends"]["relax"]["ready"])
            self.assertEqual((await client.get("/health")).json()["service"], "coach")

    async def test_relax_is_mounted_in_process_when_no_worker_is_configured(self):
        async with self.client(backend_urls={}, upstream_url=None) as client:
            health = (await client.get("/health")).json()
            self.assertEqual(health.get("relax_api"), "local")
            readiness = (await client.get("/_coach/backends")).json()
            self.assertTrue(readiness["backends"]["relax"]["ready"])
            self.assertEqual(readiness["backends"]["relax"]["mode"], "local")

    async def test_local_fitness_api_serves_inbox_without_upstream(self):
        async with self.client(backend_urls={}, upstream_url=None, include_fitness_api=True) as client:
            health = (await client.get("/health")).json()
            self.assertEqual(health.get("fitness_api"), "local")
            response = await client.get("/fitness/inbox")
            self.assertEqual(response.status_code, 200)
            self.assertTrue(response.json().get("ok"))
            self.assertIn("items", response.json())

    async def test_local_fuel_api_serves_health_without_upstream(self):
        async with self.client(backend_urls={}, upstream_url=None, include_fuel_api=True) as client:
            health = (await client.get("/health")).json()
            self.assertEqual(health.get("fuel_api"), "local")
            for path in ("/api/fuel/health", "/fuel-api/health"):
                response = await client.get(path)
                self.assertEqual(response.status_code, 200, path)
                self.assertEqual(response.json().get("status"), "ok")
            self.assertFalse(self.requests)

    async def test_cloud_mode_disables_public_fuel_api(self):
        with patch.dict("os.environ", {"COACH_FUEL_API_ENABLED": "0"}):
            async with self.client(backend_urls={}, upstream_url=None, include_fuel_api=True) as client:
                for method, path in [
                    ("GET", "/api/fuel/health"),
                    ("POST", "/api/fuel/nutrition/log"),
                    ("GET", "/fuel-api/supplements/log"),
                    ("POST", "/fuel-api/supplements/log"),
                    ("GET", "/nutrition"),
                    ("POST", "/supplements/log"),
                    ("POST", "/api/%66uel/nutrition/log"),
                ]:
                    response = await client.request(
                        method, path, content=b"{}" if method == "POST" else None,
                        headers={"content-type": "application/json"} if method == "POST" else {},
                    )
                    self.assertEqual(response.status_code, 403, f"{method} {path}")
                self.assertEqual((await client.get("/health")).json().get("fuel_api"), "unavailable")
                self.assertFalse(self.requests)

    async def test_registry_can_add_a_domain_without_server_code_changes(self):
        async with self.client(backend_urls={"skills": "http://skills.test:9300"}) as client:
            self.assertEqual((await client.get("/api/skills/health")).status_code, 200)
            self.assertEqual(str(self.requests[-1].url), "http://skills.test:9300/health")

    async def test_client_entry_and_api_precede_gateway(self):
        clients=self.root/'clients'
        (clients/'fixture').mkdir(parents=True)
        (clients/'fixture/client.json').write_text(json.dumps({'name':'Fixture'}))
        ui=self.root/'legacy-ui'/'schmiede'
        ui.mkdir(parents=True)
        (ui/'klienten.html').write_text('<html><head></head><body>Legacy ClientForge</body></html>')
        with patch.dict('os.environ',{'CLIENTS_ROOT':str(clients),'KLIENTEN_UI_ROOT':str(ui.parent)}):
            async with self.client() as client:
                for path in ['/k/fixture', '/k/fixture/']:
                    response=await client.get('http://localhost'+path+'?embed=1&client=wrong',follow_redirects=False)
                    self.assertEqual(response.status_code,200)
                    self.assertIn('Legacy ClientForge',response.text)
                    self.assertIn('<base href="/_klienten/">',response.text)
                # Root-Slugs sind keine Klienten mehr (nur /k/<slug>/).
                for path in ['/fixture', '/fixture/', '/missing']:
                    bare = await client.get('http://localhost' + path, follow_redirects=False)
                    self.assertEqual(bare.status_code, 404, path)
                    self.assertNotIn('Legacy ClientForge', bare.text)
                    self.assertNotIn('Klient nicht gefunden', bare.text)
                response=await client.get('http://localhost/api/client/fixture/plans')
                self.assertEqual(response.json(),{'plans':[]})
                self.assertEqual(response.headers['cache-control'],'no-store')
                legacy=await client.get('http://localhost/k/fixture/plan')
                self.assertEqual(legacy.status_code,200)
                self.assertIn('data',legacy.json())
                self.assertEqual((await client.get('http://localhost/k/unknown/plan')).status_code,404)
        self.assertFalse(self.requests)

    async def test_clientforge_explicit_firestore_push(self):
        clients = self.root / "clients"
        (clients / "fixture").mkdir(parents=True)
        (clients / "fixture" / "client.json").write_text('{"name":"Fixture"}')
        with patch.dict("os.environ", {"CLIENTS_ROOT": str(clients)}), patch(
            "coach_legacy_clients.run_plan_push", return_value=(0, {"written": ["plan-a"]})
        ) as push:
            async with self.client() as client:
                response = await client.post("http://localhost/k/fixture/plan/push?dry_run=true")
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json(), {"ok": True, "written": ["plan-a"]})
                push.assert_awaited_once_with("fixture", True)
                push.reset_mock()
                for url, headers, status in [
                    ("http://localhost/k/missing/plan/push", {}, 404),
                    ("http://localhost/k/fixture/plan/push", {"Origin": "https://other.test"}, 403),
                    ("http://localhost/k/fixture/plan/push", {"tailscale-funnel-request": "1"}, 403),
                ]:
                    self.assertEqual((await client.post(url, headers=headers)).status_code, status)
                push.assert_not_awaited()
                for result, status in [
                    ((1, {"error": "keine FIREBASE_UID"}), 409),
                    ((1, {"error": "Firestore unavailable"}), 502),
                ]:
                    push.return_value = result
                    response = await client.post("http://localhost/k/fixture/plan/push")
                    self.assertEqual(response.status_code, status)
                    self.assertFalse(response.json()["ok"])
                    self.assertEqual(response.json()["error"], result[1]["error"])

    async def test_self_proxy_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "points back to Coach"):
            create_app(backend_urls={"fitness": "http://127.0.0.1:9150"})

    async def test_website_src_is_served_like_former_public_coach(self):
        """website/ submodule is reachable on root and under /website/ (:9150)."""
        from server import ROOT as coach_root
        self.assertTrue((coach_root / "website" / "src" / "vitalos.html").is_file())
        async with self.client() as client:
            root = await client.get("/vitalos.html")
            self.assertEqual(root.status_code, 200)
            self.assertIn("VitalOS", root.text)
            prefixed = await client.get("/website/vitalos.html")
            self.assertEqual(prefixed.status_code, 200)
            self.assertIn("VitalOS", prefixed.text)
            self.assertEqual((await client.get("/website/")).status_code, 200)
            # Eigene Site-URL, kein 302 auf /website/
            for url in ("/website/vitaltrainer", "/website/vitaltrainer/", "/vitaltrainer/", "/vitaltrainer"):
                page = await client.get(url, follow_redirects=False)
                self.assertEqual(page.status_code, 200, url)
                self.assertIn("Vitaltraining", page.text)
            self.assertEqual((await client.get("/portal.html")).status_code, 200)

    async def test_vital_hub_public_is_root_when_present(self):
        """Ehem. :8788 Vital Centre liegt auf /; Catalog bleibt /catalog-ui/."""
        hub = self.root / "hub"
        hub.mkdir()
        (hub / "index.html").write_text("<title>Vital Centre</title>")
        (hub / "jobs").mkdir()
        (hub / "jobs" / "index.html").write_text("jobs-hub")
        def backend(request):
            self.requests.append(request)
            return httpx.Response(200, stream=httpx.ByteStream(b'{"ok":true}'))
        app = create_app(catalog_directory=self.catalog, coach_directory=self.coach,
                         hub_directory=hub, upstream_url="http://catalog.test:9150",
                         transport=httpx.MockTransport(backend), include_fitness_api=False)
        with patch.dict("os.environ", {"COACH_TASKWARRIOR_SCHEDULER": "0"}):
            async with app.router.lifespan_context(app):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app),
                                             base_url="http://testserver", follow_redirects=True) as client:
                    self.assertIn("Vital Centre", (await client.get("/")).text)
                    self.assertEqual((await client.get("/jobs/")).text, "jobs-hub")
                    self.assertEqual((await client.get("/catalog-ui/")).text, "catalog")


if __name__ == "__main__":
    unittest.main()
