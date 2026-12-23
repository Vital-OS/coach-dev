"""Buchhaltung PWA sync API + hledger status (coach_buchhaltung)."""
from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient


class BuchhaltungApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "2026.journal").write_text(
            "; test\naccount assets:bank:geschaeftskonto\naccount income:training:einzel\n"
            "account expenses:buero\n\n"
            "2026-01-15  Test Einnahme\n"
            "    assets:bank:geschaeftskonto             100.00 EUR\n"
            "    income:training:einzel                 -100.00 EUR\n",
            encoding="utf-8",
        )
        os.environ["BUCHHALTUNG_ROOT"] = str(self.root)
        os.environ["HLEDGER_JOURNAL_DIR"] = str(self.root)
        from coach_buchhaltung import create_router

        app = FastAPI()
        app.include_router(create_router())
        self.client = TestClient(app, base_url="http://127.0.0.1:9150")

    def tearDown(self):
        self.tmp.cleanup()

    def test_health_upsert_list_export_dry(self):
        health = self.client.get("/api/buchhaltung/health")
        self.assertEqual(health.status_code, 200)
        self.assertTrue(health.json()["ok"])
        self.assertTrue(health.json()["journal"])

        put = self.client.put(
            "/api/buchhaltung/transactions/tx-1",
            json={
                "id": "tx-1",
                "date": "2026-03-01",
                "type": "expense",
                "amount": 12.5,
                "category": "buero",
                "note": "Domain",
                "account": "assets:bank:geschaeftskonto",
            },
        )
        self.assertEqual(put.status_code, 200)
        self.assertEqual(put.json()["id"], "tx-1")

        listed = self.client.get("/api/buchhaltung/transactions")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(len(listed.json()), 1)

        status = self.client.get("/api/buchhaltung/hledger/status")
        self.assertEqual(status.status_code, 200)
        self.assertTrue(status.json()["exists"])

        bal = self.client.get("/api/buchhaltung/hledger/bal")
        self.assertEqual(bal.status_code, 200)
        self.assertIn("assets:bank:geschaeftskonto", bal.text)

        dry = self.client.post("/api/buchhaltung/hledger/export-tx?dry_run=true")
        self.assertEqual(dry.status_code, 200)
        body = dry.json()
        self.assertEqual(body["appended"], 1)
        self.assertIn("pwa_tx_id:tx-1", body["journal"])


if __name__ == "__main__":
    unittest.main()
