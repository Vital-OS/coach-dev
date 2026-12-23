"""Rollenvergabe für die Identity Bridge: Firebase-Token (fitness-aos) -> Custom Claims.

POST /api/auth/role  (Authorization: Bearer <Firebase-ID-Token>)

Rolle:
- coach  = Owner-UID, Claim ``coach`` oder ``roles/{uid}.role == "coach"`` (wie die Firestore-Regel isCoach()).
- client = UID steht in ``client.json`` (``firebase_uid`` / ``firebase_uids``, Rolle ``client``) der lokalen
  Klientenablage. Ohne lokale Ablage (Cloud Run) gilt der Fallback ``fitness/{uid}/profile/metadata.clientStatus``,
  wie ihn die Coach-App setzt.
- sonst ``none``.

Setzt die Custom Claims ``role`` und ``client``. Den Claim ``coach`` setzt der Dienst nur auf Coach-Konten
und entfernt ihn nie. Die Firestore-Regeln und der Fallback über ``clientStatus`` bleiben unverändert.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Callable

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

OWNER_UID = '59ole36uNpNwml5H6VDYCXyCME92'
_UID = re.compile(r'[A-Za-z0-9_-]{6,128}')
log = logging.getLogger('coach.auth_role')


def local_client_uids(root) -> set[str] | None:
    """UIDs aller lokalen Klienten mit Rolle client. None, wenn die Ablage fehlt."""
    try:
        if root is None or not root.is_dir():
            return None
    except OSError:
        return None
    result: set[str] = set()
    for folder in root.iterdir():
        try:
            profile = json.loads((folder / 'client.json').read_text('utf-8'))
        except (OSError, ValueError):
            continue
        if not isinstance(profile, dict):
            continue
        status = profile.get('status') or ''
        role = profile.get('role') or ('contact' if status in {'freund', 'interessent', 'lead', 'kontakt'} else 'client')
        if role != 'client':
            continue
        uids = profile.get('firebase_uids') if isinstance(profile.get('firebase_uids'), list) else []
        for uid in [*uids, profile.get('firebase_uid')]:
            if isinstance(uid, str) and _UID.fullmatch(uid):
                result.add(uid)
    return result


def decide_role(uid: str, claims: dict, *, firestore_role: str | None, local_uids: set[str] | None,
                client_status: str | None) -> str:
    if uid == OWNER_UID or claims.get('coach') is True or firestore_role == 'coach':
        return 'coach'
    if local_uids is not None:
        return 'client' if uid in local_uids else 'none'
    return 'client' if client_status == 'client' else 'none'


def merge_claims(existing: dict, role: str) -> dict:
    """Neue Claims; fremde Claims und ein vorhandenes ``coach`` bleiben unberührt."""
    claims = {k: v for k, v in (existing or {}).items() if k not in {'role', 'client'}}
    if role == 'coach':
        claims['coach'] = True
    claims['role'] = role
    claims['client'] = role == 'client'
    return claims


def _firebase():
    """Admin-SDK: lokal mit Schlüsseldatei (get_db), auf Cloud Run mit Application Default Credentials."""
    import firebase_admin
    from firebase_admin import auth, firestore
    from coach_plan_push import CRED_PATH, PROJECT, get_db
    try:
        if CRED_PATH.exists():
            return get_db(), auth
        if not firebase_admin._apps:
            firebase_admin.initialize_app(options={'projectId': PROJECT})
        return firestore.client(), auth
    except Exception as exc:
        log.warning('Firebase-Admin nicht verfügbar', exc_info=True)
        raise HTTPException(503, 'Rollenprüfung am Server nicht verfügbar.') from exc


def _lookup(uid: str, db) -> tuple[str | None, str | None]:
    role_doc = db.collection('roles').document(uid).get()
    firestore_role = (role_doc.to_dict() or {}).get('role') if role_doc.exists else None
    profile = db.collection('fitness').document(uid).collection('profile').document('metadata').get()
    client_status = (profile.to_dict() or {}).get('clientStatus') if profile.exists else None
    return firestore_role, client_status


def resolve_and_apply(token: str, local_root) -> dict:
    db, auth = _firebase()
    try:
        decoded = auth.verify_id_token(token, check_revoked=True)
    except Exception as exc:
        raise HTTPException(401, 'Anmeldung ungültig oder abgelaufen.') from exc
    uid = decoded.get('uid')
    if not uid:
        raise HTTPException(401, 'Anmeldung ungültig.')
    try:
        firestore_role, client_status = _lookup(uid, db)
    except Exception as exc:
        raise HTTPException(503, 'Rolle konnte nicht ermittelt werden.') from exc
    role = decide_role(uid, decoded, firestore_role=firestore_role,
                       local_uids=local_client_uids(local_root), client_status=client_status)
    user = auth.get_user(uid)
    existing = dict(user.custom_claims or {})
    claims = merge_claims(existing, role)
    changed = claims != existing
    if changed:
        auth.set_custom_user_claims(uid, claims)
    return {'role': role, 'claimsUpdated': changed}


def create_router(resolve: Callable[[str, object], dict] = resolve_and_apply, root_provider=None) -> APIRouter:
    router = APIRouter()

    @router.post('/api/auth/role', include_in_schema=False)
    async def auth_role(request: Request):
        header = request.headers.get('authorization', '')
        if not header.lower().startswith('bearer ') or len(header) < 20:
            raise HTTPException(401, 'Anmeldung fehlt.')
        token = header[7:].strip()
        root = None
        if root_provider is not None:
            try:
                root = root_provider()
            except Exception:
                log.warning('Klientenablage nicht lesbar', exc_info=True)
        result = await asyncio.to_thread(resolve, token, root)
        return JSONResponse(result, headers={'Cache-Control': 'no-store'})

    return router
