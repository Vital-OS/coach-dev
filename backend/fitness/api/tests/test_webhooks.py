import os
import unittest
from unittest.mock import MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from fitness.api.routers import webhooks


class _DocSnap:
    def __init__(self, doc_id, data):
        self.id = doc_id
        self._data = data

    def to_dict(self):
        return self._data


class FakeQuery:
    def __init__(self, docs):
        self._docs = docs

    def where(self, *args):
        return self

    def limit(self, n):
        return self

    def stream(self):
        return iter(self._docs)


class FakeCollection:
    def __init__(self, docs):
        self._docs = docs
        self.created = []

    def document(self, doc_id=None):
        ref = MagicMock()
        ref.id = doc_id or "new-doc-id"
        ref.set = lambda data: self.created.append((ref.id, data))
        return ref

    def where(self, *args):
        return FakeQuery(self._docs)


class FakeDB:
    def __init__(self, inquiries=None):
        self.inquiries = FakeCollection(inquiries or [])

    def collection(self, name):
        assert name == webhooks.INQUIRIES_COLLECTION
        return self.inquiries


class WebhookTests(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()
        patcher_db = patch.object(webhooks, "_db", return_value=self.db)
        patcher_db.start()
        self.addCleanup(patcher_db.stop)
        patcher_env = patch.dict(os.environ, {"COACH_WEBHOOK_SECRET": "test-secret"})
        patcher_env.start()
        self.addCleanup(patcher_env.stop)
        app = FastAPI()
        app.include_router(webhooks.router, prefix="/api")
        self.client = TestClient(app)
        self.headers = {"x-webhook-secret": "test-secret"}
        self.payload = {
            "userId": "00000000-1111-2222-3333-444444444444",
            "email": "Neu@Example.com",
            "displayName": "Neuer User",
            "provider": "google",
        }

    def post(self, payload=None, headers=None):
        return self.client.post(
            "/api/webhooks/supabase-signup",
            json=payload if payload is not None else self.payload,
            headers=headers if headers is not None else self.headers,
        )

    def test_requires_secret(self):
        self.assertEqual(self.post(headers={}).status_code, 401)
        self.assertEqual(self.post(headers={"x-webhook-secret": "falsch"}).status_code, 401)

    def test_signup_lands_in_inquiries(self):
        resp = self.post()
        self.assertEqual(resp.status_code, 200, resp.text)
        self.assertEqual(resp.json()["duplicate"], False)
        _id, data = self.db.inquiries.created[0]
        self.assertEqual(data["source"], "signup")
        self.assertEqual(data["type"], "zugang_anfragen")
        self.assertEqual(data["email"], "neu@example.com")
        self.assertEqual(data["name"], "Neuer User")
        self.assertEqual(data["signupUserId"], self.payload["userId"])
        self.assertEqual(data["status"], "new")
        self.assertIn("google", data["message"])

    def test_idempotent_per_supabase_user(self):
        dup = _DocSnap("inq1", {"source": "signup", "signupUserId": self.payload["userId"]})
        self.db.inquiries = FakeCollection([dup])
        resp = self.post()
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"ok": True, "id": "inq1", "duplicate": True})
        self.assertEqual(self.db.inquiries.created, [])

    def test_rejects_invalid_email(self):
        resp = self.post(payload={**self.payload, "email": "keine-email"})
        self.assertEqual(resp.status_code, 422)


if __name__ == "__main__":
    unittest.main()
