"""Tailnet-Login für die Firebase-Coach-App (standardmäßig AUS).

Der Owner im Tailnet bekommt hier ein Firebase-Custom-Token für die bestehende `OWNER_UID`
(`coach_workspace_api`), die App meldet sich damit per `signInWithCustomToken` an. Google/E-Mail
bleibt als Rückfall. Gleiche UID = gleiche Daten und Coach-Rolle, nichts wird verlinkt.

  GET  /api/tailnet-login/status   {"available": true}, nur wenn alle Prüfungen bestehen
  POST /api/tailnet-login/token    {"token": "<custom token>", "expiresIn": 3600}

Schalter: `COACH_TAILNET_LOGIN` = erlaubte Tailnet-Login-Adresse(n), Komma-getrennt. Ohne Wert
antworten beide Routen 404. Zusätzlich `COACH_TAILNET_LOGIN_ORIGINS` (Standard:
`https://vos-coach.web.app`) = erlaubte Herkunft der Anfrage.

Prüfungen (alle müssen bestehen):
  * kein `Tailscale-Funnel-Request` (Funnel trägt nie eine Identität),
  * `Tailscale-User-Login` ist eine erlaubte Adresse (setzt nur `tailscale serve`),
  * Absender-IP liegt im Tailnet (uvicorn übernimmt sie hinter Serve aus X-Forwarded-For),
  * Host `*.ts.net`,
  * `Origin` ist vorhanden und exakt eine erlaubte Herkunft (blockiert fremde Webseiten im
    Browser des Owners, auch bei Wildcard-CORS und DNS-Rebinding).

Grenze: Die Header sind für Prozesse auf diesem Rechner fälschbar (direkt an 127.0.0.1:9150). Ein
solcher Prozess läuft unter demselben Benutzer und könnte ohnehin das Dienstkonto
(`~/.env/firebase-fitness.json`) lesen; der Endpunkt gibt ihm nicht mehr Macht. Gegen Webseiten
schützt die Origin-Prüfung. Das Tailnet ist hier der einzige Faktor.
"""
from __future__ import annotations

import asyncio
import logging
import os
import threading
import time
from collections import deque

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

from coach_local_plans import _is_tailnet_ip
from coach_workspace_api import OWNER_UID

log = logging.getLogger("uvicorn.error")

DEFAULT_ORIGINS = "https://vos-coach.web.app"
RATE_LIMIT = 6  # Tokens pro Fenster
RATE_WINDOW = 60.0
TOKEN_LIFETIME = 3600  # Custom Tokens leben bei Firebase fest 1 h; nur zur Anzeige.


def _split(value: str) -> set[str]:
    return {item.strip().lower() for item in value.split(",") if item.strip()}


def allowed_logins() -> set[str]:
    return _split(os.environ.get("COACH_TAILNET_LOGIN", ""))


def allowed_origins() -> set[str]:
    return {origin.rstrip("/") for origin in _split(os.environ.get("COACH_TAILNET_LOGIN_ORIGINS", DEFAULT_ORIGINS))}


def guard(request: Request) -> str:
    """Wirft HTTPException, wenn die Anfrage nicht klar vom Owner im Tailnet kommt. Gibt den Login zurück."""
    logins = allowed_logins()
    if not logins:
        raise HTTPException(404, "Nicht aktiviert.")
    client = request.client.host if request.client else ""
    login = request.headers.get("tailscale-user-login", "").strip().lower()
    origin = (request.headers.get("origin") or "").strip().rstrip("/").lower()
    if "tailscale-funnel-request" in request.headers:
        reason = "funnel"
    elif not login or login not in logins:
        reason = "login"
    elif not _is_tailnet_ip(client):
        reason = "peer"
    elif not (request.url.hostname or "").lower().endswith(".ts.net"):
        reason = "host"
    elif not origin or origin not in allowed_origins():
        reason = "origin"
    else:
        return login
    # Kein Token, keine Login-Adresse im Log; nur Grund, Absender und Herkunft.
    log.warning("tailnet-login abgelehnt: %s (peer=%s origin=%s)", reason, client, origin or "-")
    raise HTTPException(403, "Nicht aus dem Tailnet des Owners.")


class _RateLimit:
    def __init__(self, limit: int = RATE_LIMIT, window: float = RATE_WINDOW):
        self.limit, self.window = limit, window
        self.hits: deque[float] = deque()
        self.lock = threading.Lock()

    def take(self) -> bool:
        now = time.monotonic()
        with self.lock:
            while self.hits and now - self.hits[0] > self.window:
                self.hits.popleft()
            if len(self.hits) >= self.limit:
                return False
            self.hits.append(now)
            return True


def mint_custom_token() -> str:
    from coach_plan_push import get_db
    from firebase_admin import auth

    get_db()  # initialisiert firebase_admin mit dem Dienstkonto; das Token wird lokal signiert
    token = auth.create_custom_token(OWNER_UID)
    return token.decode() if isinstance(token, bytes) else token


def _no_store(payload: dict) -> JSONResponse:
    return JSONResponse(payload, headers={"Cache-Control": "no-store", "Pragma": "no-cache"})


def create_router(mint=mint_custom_token) -> APIRouter:
    router = APIRouter()
    limiter = _RateLimit()

    @router.get("/api/tailnet-login/status", include_in_schema=False)
    async def status(request: Request):
        guard(request)
        return _no_store({"available": True})

    @router.post("/api/tailnet-login/token", include_in_schema=False)
    async def token(request: Request):
        guard(request)
        if not limiter.take():
            raise HTTPException(429, "Zu viele Anmeldungen, bitte kurz warten.")
        try:
            value = await asyncio.to_thread(mint)
        except Exception:
            log.exception("tailnet-login: Token konnte nicht erzeugt werden")
            raise HTTPException(503, "Anmeldung am Server nicht verfügbar.")
        log.info("tailnet-login: Token für Owner-UID ausgestellt (peer=%s)", request.client.host if request.client else "-")
        return _no_store({"token": value, "expiresIn": TOKEN_LIFETIME})

    return router
