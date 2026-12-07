"""Advent-Vitalpaket — lokale Supabase-Anbindung über coach-api.

Angebot (unabhängig von THE FIRE): Leads der Advent-Kampagne liegen in
public.advent_leads (Supabase-Projekt vos), geschrieben von der
Cloudflare-Pages-Function des Prototyps (vitalos-advent). Diese Route ist
der lokale Lese-Zugang der Coach-Praxis und der C-Suites:

  GET /api/advent/leads   alle Leads, neueste zuerst (limit bis 500)

Zugang nur lokal (Loopback). Service-Key ausschließlich aus der Coach-Umgebung
(COACH_SUPABASE_SERVICE_KEY, sonst COACH_THE_FIRE_SERVICE_KEY) — nie im Repo.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

from fastapi import APIRouter, HTTPException, Request

from coach_csuite import LOCAL_HOSTS, _read_env_key

SUPABASE_URL = os.environ.get("COACH_ADVENT_SUPABASE_URL", "https://flujtgatnpqhfgxfdzxx.supabase.co")
KEY_ENV = "COACH_SUPABASE_SERVICE_KEY"
FALLBACK_KEY_ENV = "COACH_THE_FIRE_SERVICE_KEY"
TABLE = "advent_leads"
MAX_LIMIT = 500
ERRCODE_STATUS = {"42501": 403, "22023": 400, "P0002": 404}


def guard(request: Request) -> None:
    """Nur lokale Aufrufe — Kundendaten sind keine öffentliche Fläche."""
    if "tailscale-funnel-request" in request.headers:
        raise HTTPException(403, "Nicht über Funnel verfügbar.")
    host = request.url.hostname or ""
    client = request.client.host if request.client else ""
    if host not in LOCAL_HOSTS and not (client == "testclient" and host == "testserver"):
        raise HTTPException(403, "Lokaler Coach-Hostname erforderlich.")
    if client not in LOCAL_HOSTS:
        raise HTTPException(403, "Advent-Leads nur lokal (127.0.0.1).")


def _service_key() -> str:
    key = _read_env_key(KEY_ENV) or _read_env_key(FALLBACK_KEY_ENV)
    if not key:
        raise HTTPException(
            503,
            f"{KEY_ENV} (oder {FALLBACK_KEY_ENV}) fehlt: Service-Key des "
            "Supabase-Projekts vos in die Coach-Umgebung eintragen "
            "(~/.config/coach/backend.env) und coach-api neu starten.",
        )
    return key


def list_leads(limit: int = 200) -> list[dict]:
    limit = max(1, min(limit, MAX_LIMIT))
    request = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/{TABLE}"
        "?select=source,name,email,ziel,kind,created_at"
        f"&order=created_at.desc&limit={limit}",
        headers={
            "apikey": _service_key(),
            "authorization": f"Bearer {_service_key()}",
            "accept": "application/json",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            return json.loads(response.read().decode() or "[]")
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

    @router.get("/api/advent/leads")
    def leads(request: Request, limit: int = 200):
        guard(request)
        return list_leads(limit)

    return router
