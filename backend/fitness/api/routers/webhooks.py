"""Webhooks von externen Systemen → Firestore `inquiries`.

Aktuell: Supabase-Signup-Webhook (Migration signup_inquiries_webhook.sql).
Neue Registrierungen (z. B. Google-Sign-up) erscheinen so im Coach-Anfragen-Tab,
bevor der User als Klient/Freund freigeschaltet wird. Der Coach schaltet frei,
indem er den User in Supabase zugordnet (coach_clients active bzw. the_fire_blueprints).
"""

from __future__ import annotations

import os
import re

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(tags=["webhooks"])

INQUIRIES_COLLECTION = "inquiries"
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class SignupPayload(BaseModel):
    userId: str = Field(min_length=1, max_length=128)
    email: str = Field(default="", max_length=200)
    displayName: str = Field(default="", max_length=120)
    provider: str = Field(default="", max_length=40)
    createdAt: str | None = None


def _db():
    from fitness.firestore._db import get_db

    return get_db()


def _check_secret(x_webhook_secret: str | None) -> None:
    expected = os.environ.get("COACH_WEBHOOK_SECRET", "")
    if not expected or x_webhook_secret != expected:
        raise HTTPException(status_code=401, detail="invalid webhook secret")


@router.post("/webhooks/supabase-signup")
def supabase_signup(payload: SignupPayload, x_webhook_secret: str | None = Header(default=None)):
    _check_secret(x_webhook_secret)
    email = payload.email.strip().lower()
    if email and not EMAIL_RE.match(email):
        raise HTTPException(status_code=422, detail="invalid email")

    # Idempotent pro Supabase-User: erneute Zustellung (Retry) legt kein Duplikat an.
    existing = (
        _db()
        .collection(INQUIRIES_COLLECTION)
        .where("source", "==", "signup")
        .where("signupUserId", "==", payload.userId)
        .limit(1)
        .stream()
    )
    for snap in existing:
        return {"ok": True, "id": snap.id, "duplicate": True}

    from firebase_admin import firestore as fa_firestore

    provider = payload.provider or "supabase"
    doc_ref = _db().collection(INQUIRIES_COLLECTION).document()
    doc_ref.set(
        {
            "name": payload.displayName.strip() or email or "Unbekannt",
            "email": email,
            "phone": "",
            "message": f"Neue Registrierung via {provider} — Zugang freischalten?",
            "source": "signup",
            "type": "zugang_anfragen",
            "signupUserId": payload.userId,
            "status": "new",
            "createdAt": fa_firestore.SERVER_TIMESTAMP,
        }
    )
    return {"ok": True, "id": doc_ref.id, "duplicate": False}
