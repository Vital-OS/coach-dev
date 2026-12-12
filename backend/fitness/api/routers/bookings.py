"""Eigene Terminbuchung („Erstgespräch") — ohne Calendly & Co.

Öffentliche Seite (coach-api bzw. Website):
  GET  /api/bookings/slots  — buchbare Slots (Firestore `booking/slots`, vom Coach gepflegt)
  POST /api/bookings        — Buchungsanfrage, landet als Doc in `inquiries`
                              (source='booking') und erscheint im Coach-Anfragen-Tab.

Geschrieben wird serverseitig mit dem Admin SDK; die Firestore-Rule für
`inquiries` erlaubt ohnehin nur öffentlichen Create (Website-Formular).
"""

from __future__ import annotations

import re
import time
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

router = APIRouter(tags=["bookings"])

INQUIRIES_COLLECTION = "inquiries"
SLOTS_DOC_PATH = ("booking", "slots")
BOOKED_STATUSES = ("new", "confirmed")

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Einfacher In-Memory-Rate-Limiter (pro IP): max. Requests pro Fenster.
RATE_LIMIT = 5
RATE_WINDOW_SECONDS = 60
_rate_buckets: dict[str, list[float]] = {}


class BookingRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=3, max_length=200)
    phone: str = Field(default="", max_length=40)
    message: str = Field(default="", max_length=2000)
    slotId: str = Field(min_length=1, max_length=128)


def _db():
    from fitness.firestore._db import get_db

    return get_db()


def _check_rate_limit(request: Request) -> None:
    ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    bucket = [t for t in _rate_buckets.get(ip, []) if now - t < RATE_WINDOW_SECONDS]
    if len(bucket) >= RATE_LIMIT:
        raise HTTPException(status_code=429, detail="Zu viele Anfragen — bitte später erneut versuchen")
    bucket.append(now)
    _rate_buckets[ip] = bucket


def _parse_slot_start(value) -> datetime | None:
    if value is None:
        return None
    if hasattr(value, "timestamp"):  # Firestore-Timestamp
        return value.timestamp() and datetime.fromtimestamp(value.timestamp(), tz=timezone.utc)
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    return None


def _load_slots() -> list[dict]:
    doc = _db().document(*SLOTS_DOC_PATH).get()
    if not doc.exists:
        return []
    slots = doc.to_dict().get("slots") or []
    return [s for s in slots if isinstance(s, dict) and isinstance(s.get("id"), str)]


def _taken_slot_ids() -> set[str]:
    taken: set[str] = set()
    query = (
        _db()
        .collection(INQUIRIES_COLLECTION)
        .where("source", "==", "booking")
        .where("status", "in", list(BOOKED_STATUSES))
    )
    for snap in query.stream():
        slot_id = snap.to_dict().get("slotId")
        if slot_id:
            taken.add(slot_id)
    return taken


@router.get("/bookings/slots")
def list_slots():
    """Öffentlich: buchbare Slots inkl. Belegt-Flag (abgelaufene Slots ausgeblendet)."""
    now = datetime.now(tz=timezone.utc)
    taken = _taken_slot_ids()
    result = []
    for slot in _load_slots():
        start = _parse_slot_start(slot.get("start"))
        if start is not None and start < now:
            continue
        result.append(
            {
                "id": slot["id"],
                "start": slot.get("start"),
                "label": slot.get("label", ""),
                "taken": slot["id"] in taken,
            }
        )
    result.sort(key=lambda s: str(s.get("start") or ""))
    return {"slots": result}


@router.post("/bookings", status_code=201)
def create_booking(payload: BookingRequest, request: Request):
    """Öffentlich: Buchungsanfrage für ein Erstgespräch anlegen (idempotent pro E-Mail+Slot)."""
    _check_rate_limit(request)
    email = payload.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail="Ungültige E-Mail-Adresse")

    slot = next((s for s in _load_slots() if s["id"] == payload.slotId), None)
    if slot is None:
        raise HTTPException(status_code=404, detail="Slot nicht gefunden")
    start = _parse_slot_start(slot.get("start"))
    if start is not None and start < datetime.now(tz=timezone.utc):
        raise HTTPException(status_code=409, detail="Slot liegt in der Vergangenheit")
    if payload.slotId in _taken_slot_ids():
        raise HTTPException(status_code=409, detail="Slot ist bereits vergeben")

    existing = (
        _db()
        .collection(INQUIRIES_COLLECTION)
        .where("source", "==", "booking")
        .where("email", "==", email)
        .where("slotId", "==", payload.slotId)
        .where("status", "in", list(BOOKED_STATUSES))
        .limit(1)
        .stream()
    )
    for snap in existing:
        return {"ok": True, "id": snap.id, "duplicate": True}

    from firebase_admin import firestore as fa_firestore

    doc_ref = _db().collection(INQUIRIES_COLLECTION).document()
    doc_ref.set(
        {
            "name": payload.name.strip(),
            "email": email,
            "phone": payload.phone.strip(),
            "message": payload.message.strip(),
            "source": "booking",
            "type": "erstgespraech",
            "slotId": payload.slotId,
            "slotStart": slot.get("start"),
            "status": "new",
            "createdAt": fa_firestore.SERVER_TIMESTAMP,
        }
    )
    return {"ok": True, "id": doc_ref.id, "duplicate": False}
