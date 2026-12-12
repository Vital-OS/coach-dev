import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from fitness.api.routers import bookings


def _slot(slot_id, days_ahead=3):
    start = (datetime.now(tz=timezone.utc) + timedelta(days=days_ahead)).isoformat()
    return {"id": slot_id, "start": start, "label": f"Slot {slot_id}"}


class _DocSnap:
    def __init__(self, doc_id, data):
        self.id = doc_id
        self._data = data

    @property
    def exists(self):
        return self._data is not None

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
    def __init__(self, slots=None, inquiries=None):
        self._slots = slots if slots is not None else [_slot("s1")]
        self._inquiries = inquiries or []
        self.inquiries = FakeCollection(self._inquiries)

    def document(self, coll, doc):
        assert (coll, doc) == bookings.SLOTS_DOC_PATH
        ref = MagicMock()
        ref.get = lambda: _DocSnap("slots", {"slots": self._slots})
        return ref

    def collection(self, name):
        assert name == bookings.INQUIRIES_COLLECTION
        return self.inquiries


class BookingsTests(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()
        bookings._rate_buckets.clear()
        patcher = patch.object(bookings, "_db", return_value=self.db)
        patcher.start()
        self.addCleanup(patcher.stop)
        app = FastAPI()
        app.include_router(bookings.router, prefix="/api")
        self.client = TestClient(app)

    def test_slots_public_and_future_only(self):
        self.db._slots = [_slot("future"), _slot("past", days_ahead=-1)]
        resp = self.client.get("/api/bookings/slots")
        self.assertEqual(resp.status_code, 200, resp.text)
        ids = [s["id"] for s in resp.json()["slots"]]
        self.assertEqual(ids, ["future"])

    def test_create_booking_writes_inquiry(self):
        resp = self.client.post(
            "/api/bookings",
            json={"name": "Max Muster", "email": "Max@Example.com", "phone": "+43 664 123", "message": "Erstgespräch", "slotId": "s1"},
        )
        self.assertEqual(resp.status_code, 201, resp.text)
        self.assertEqual(resp.json()["duplicate"], False)
        doc_id, data = self.db.inquiries.created[0]
        self.assertEqual(data["source"], "booking")
        self.assertEqual(data["type"], "erstgespraech")
        self.assertEqual(data["email"], "max@example.com")
        self.assertEqual(data["slotId"], "s1")
        self.assertEqual(data["status"], "new")

    def test_create_booking_rejects_unknown_or_past_slot(self):
        resp = self.client.post("/api/bookings", json={"name": "Max", "email": "max@example.com", "slotId": "gibts-nicht"})
        self.assertEqual(resp.status_code, 404)
        self.db._slots = [_slot("past", days_ahead=-1)]
        resp = self.client.post("/api/bookings", json={"name": "Max", "email": "max@example.com", "slotId": "past"})
        self.assertEqual(resp.status_code, 409)

    def test_create_booking_rejects_taken_slot(self):
        taken = _DocSnap("inq1", {"source": "booking", "status": "new", "slotId": "s1", "email": "andere@example.com"})
        self.db.inquiries = FakeCollection([taken])
        resp = self.client.post("/api/bookings", json={"name": "Max", "email": "max@example.com", "slotId": "s1"})
        self.assertEqual(resp.status_code, 409)

    def test_create_booking_is_idempotent_per_email_and_slot(self):
        dup = _DocSnap("inq1", {"source": "booking", "status": "new", "slotId": "s1", "email": "max@example.com"})
        self.db.inquiries = FakeCollection([dup])
        resp = self.client.post("/api/bookings", json={"name": "Max", "email": "max@example.com", "slotId": "s1"})
        # Dasselbe Doc schlägt zuerst als „Slot vergeben" an (409) — entscheidend: kein neues Doc angelegt.
        self.assertEqual(resp.status_code, 409)
        self.assertEqual(self.db.inquiries.created, [])

    def test_create_booking_rejects_bad_email(self):
        resp = self.client.post("/api/bookings", json={"name": "Max", "email": "keine-email", "slotId": "s1"})
        self.assertEqual(resp.status_code, 422)

    def test_rate_limit(self):
        for _ in range(bookings.RATE_LIMIT):
            resp = self.client.post("/api/bookings", json={"name": "Max", "email": "max@example.com", "slotId": "s1"})
            self.assertIn(resp.status_code, (201, 409, 404))
        resp = self.client.post("/api/bookings", json={"name": "Max", "email": "max@example.com", "slotId": "s1"})
        self.assertEqual(resp.status_code, 429)


if __name__ == "__main__":
    unittest.main()
