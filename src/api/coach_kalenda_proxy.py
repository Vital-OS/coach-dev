"""Kalenda-Admin-Proxy für CoachDeck: /api/kalenda/admin/{pfad}.

CoachDeck schickt sein Firebase-ID-Token. Nur Coaches dürfen durch. Der Kalenda-ADMIN_TOKEN
bleibt serverseitig (Umgebungsvariable KALENDA_ADMIN_TOKEN) und erreicht nie den Browser.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import urllib.error
import urllib.request
from typing import Callable

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, Response

DEFAULT_BASE = 'https://kalenda-dev.vercel.app'
PATH_RE = re.compile(r'^[A-Za-z0-9_\-]+(/[A-Za-z0-9_\-]+)*$')
METHODS = ('GET', 'POST', 'PATCH', 'PUT', 'DELETE')


def require_coach(token: str) -> str:
    """Prüft das Firebase-Token und liefert die UID, sonst HTTPException."""
    from coach_auth_role import _firebase, _lookup, decide_role
    db, auth = _firebase()
    try:
        decoded = auth.verify_id_token(token, check_revoked=True)
    except Exception as exc:
        raise HTTPException(401, 'Anmeldung ungültig oder abgelaufen.') from exc
    uid = decoded.get('uid')
    if not uid:
        raise HTTPException(401, 'Anmeldung ungültig.')
    try:
        firestore_role, _ = _lookup(uid, db)
    except Exception as exc:
        raise HTTPException(503, 'Rolle konnte nicht ermittelt werden.') from exc
    role = decide_role(uid, decoded, firestore_role=firestore_role, local_uids=set(), client_status=None)
    if role != 'coach':
        raise HTTPException(403, 'Nur für Coaches.')
    return uid


def forward(method: str, url: str, admin_token: str, body: bytes | None, content_type: str | None):
    """Schickt die Anfrage an Kalenda; liefert (Status, Inhalt, Content-Type)."""
    req = urllib.request.Request(url, data=body, method=method)
    req.add_header('Authorization', f'Bearer {admin_token}')
    if body is not None and content_type:
        req.add_header('Content-Type', content_type)
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            return res.status, res.read(), res.headers.get('Content-Type', 'application/json')
    except urllib.error.HTTPError as err:
        return err.code, err.read(), err.headers.get('Content-Type', 'application/json')
    except Exception as exc:
        raise HTTPException(502, 'Kalenda nicht erreichbar.') from exc


def create_router(check: Callable[[str], str] = require_coach, send=forward) -> APIRouter:
    router = APIRouter()

    @router.api_route('/api/kalenda/admin/{path:path}', methods=list(METHODS), include_in_schema=False)
    async def kalenda_admin(path: str, request: Request):
        auth = request.headers.get('authorization', '')
        if not auth.lower().startswith('bearer ') or not auth[7:].strip():
            raise HTTPException(401, 'Anmeldung fehlt.')
        if not PATH_RE.match(path):
            raise HTTPException(400, 'Pfad ungültig.')
        await asyncio.to_thread(check, auth[7:].strip())
        admin_token = os.environ.get('KALENDA_ADMIN_TOKEN', '')
        if not admin_token:
            raise HTTPException(503, 'Kalenda-Zugang am Server nicht konfiguriert.')
        base = os.environ.get('KALENDA_API_URL', DEFAULT_BASE).rstrip('/')
        query = request.url.query
        url = f'{base}/api/admin/{path}' + (f'?{query}' if query else '')
        body = await request.body() or None
        status, data, ctype = await asyncio.to_thread(
            send, request.method, url, admin_token, body, request.headers.get('content-type'))
        return Response(content=data, status_code=status, media_type=ctype,
                        headers={'Cache-Control': 'no-store'})

    return router
