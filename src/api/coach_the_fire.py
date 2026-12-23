"""THE FIRE 4x4 — gesonderter Supabase-Zugang über coach-api (Vitaltrainer Issue #31).

Produkt-Logins der Käufer liegen in public.the_fire_blueprints (Supabase-Projekt vos).
Diese Routen sind der lokale Backdoor der Coach-Praxis — vor allem für die C-Suites:

  GET   /api/the-fire/blueprints   alle Freigaben (recipient, enabled, days)
  POST  /api/the-fire/blueprint    Plan ändern/freischalten/entziehen
        {"recipient": "klient@example.com", "days": [...], "enabled": true}
        days weglassen = nur Freigabe/Entzug, Plan bleibt unverändert.

days = genau 4 Schwerpunkte, jeder mit focus (Text) und exercises (Liste mit name,
optional dose/note). Die dedizierten RPCs the_fire_4x4_list_blueprints /
the_fire_4x4_set_blueprint validieren und autorisieren serverseitig in Supabase;
die bestehende Plan-Generierung (coach-dev/plan-dev) bleibt unberührt.

Aufruf (lokal):
  curl -s http://127.0.0.1:9150/api/the-fire/blueprints
  curl -s -X POST http://127.0.0.1:9150/api/the-fire/blueprint \\
    -H 'content-type: application/json' \\
    -d '{"recipient":"klient@example.com","enabled":false}'

Zugang nur lokal (Loopback). Der Service-Key liegt ausschließlich in der
Coach-Umgebung (COACH_THE_FIRE_SERVICE_KEY, z. B. ~/.env/fitness.env oder
~/.config/coach/backend.env) — nie im Repo oder Client.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from coach_csuite import LOCAL_HOSTS, _read_env_key

SUPABASE_URL = os.environ.get("COACH_THE_FIRE_SUPABASE_URL", "https://flujtgatnpqhfgxfdzxx.supabase.co")
KEY_ENV = "COACH_THE_FIRE_SERVICE_KEY"
RPC_LIST = "the_fire_4x4_list_blueprints"
RPC_SET = "the_fire_4x4_set_blueprint"
RECIPIENT_MAX = 320
DAYS_MAX = 200_000
# Postgres-Errcodes der RPC → HTTP. Alles Unbekannte ist ein Client-Fehler.
ERRCODE_STATUS = {"42501": 403, "22023": 400, "P0002": 404}


def guard(request: Request) -> None:
    """Nur lokale Aufrufe — der Backdoor ist keine öffentliche Fläche."""
    if "tailscale-funnel-request" in request.headers:
        raise HTTPException(403, "Nicht über Funnel verfügbar.")
    host = request.url.hostname or ""
    client = request.client.host if request.client else ""
    if host not in LOCAL_HOSTS and not (client == "testclient" and host == "testserver"):
        raise HTTPException(403, "Lokaler Coach-Hostname erforderlich.")
    if client not in LOCAL_HOSTS:
        raise HTTPException(403, "THE FIRE nur lokal (127.0.0.1).")


class BlueprintBody(BaseModel):
    recipient: str
    days: list[dict[str, Any]] | None = None
    enabled: bool = True


def _call(function: str, payload: dict[str, Any]) -> Any:
    key = _read_env_key(KEY_ENV)
    if not key:
        raise HTTPException(
            503,
            f"{KEY_ENV} fehlt: Service-Key des Supabase-Projekts vos in die "
            "Coach-Umgebung eintragen (~/.config/coach/backend.env) und coach-api neu starten.",
        )
    request = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/rpc/{function}",
        data=json.dumps(payload).encode(),
        headers={
            "apikey": key,
            "authorization": f"Bearer {key}",
            "content-type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return json.loads(response.read().decode() or "null")
    except urllib.error.HTTPError as error:
        try:
            details = json.loads(error.read().decode())
        except Exception:
            details = {}
        if not isinstance(details, dict):
            details = {}
        status = ERRCODE_STATUS.get(str(details.get("code", "")), 400)
        raise HTTPException(
            status, details.get("message", "") or f"Supabase lehnte ab ({error.code})."
        ) from error
    except urllib.error.URLError as error:
        raise HTTPException(502, f"Supabase nicht erreichbar: {error.reason}") from error


def create_router() -> APIRouter:
    router = APIRouter()

    @router.get("/api/the-fire/blueprints")
    def blueprints(request: Request):
        guard(request)
        return _call(RPC_LIST, {})

    @router.post("/api/the-fire/blueprint")
    def set_blueprint(body: BlueprintBody, request: Request):
        guard(request)
        recipient = body.recipient.strip().lower()
        if not recipient or len(recipient) > RECIPIENT_MAX:
            raise HTTPException(422, "recipient fehlt.")
        if body.days is not None and len(json.dumps(body.days)) > DAYS_MAX:
            raise HTTPException(413, "days sind zu groß.")
        return _call(
            RPC_SET,
            {"p_recipient": recipient, "p_days": body.days, "p_enabled": body.enabled},
        )

    return router
