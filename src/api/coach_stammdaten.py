"""Stammdaten-API auf clientctl (C).

Loopback/Tailnet only. Gleiche Logik wie `coach client` / klienten-mcp —
kein zweiter Write-Pfad. Mount: /api/stammdaten/*

Danach (B): coach-mcp spricht klienten_* gegen diese Routen.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request

from coach_local_plans import clients_root, local_only

CLIENTCTL_LIB = Path(
    os.getenv("CLIENTCTL_LIB", str(Path.home() / ".local" / "Klienten" / "lib"))
).expanduser()


def _ensure_clientctl():
    if str(CLIENTCTL_LIB) not in sys.path:
        sys.path.insert(0, str(CLIENTCTL_LIB))
    try:
        from clientctl import rename, store
        from clientctl.model import CONTACT_EDITABLE, EDITABLE
    except ImportError as error:
        raise HTTPException(503, f"clientctl nicht ladbar unter {CLIENTCTL_LIB}: {error}") from error
    return rename, store, EDITABLE, CONTACT_EDITABLE


def _ensure_insight():
    """Briefing/Überfällig laufen über clientctl.insight (ruft das eigenständige `praxis`, nur lesend)."""
    if str(CLIENTCTL_LIB) not in sys.path:
        sys.path.insert(0, str(CLIENTCTL_LIB))
    try:
        from clientctl import insight
    except ImportError as error:
        raise HTTPException(503, f"clientctl nicht ladbar unter {CLIENTCTL_LIB}: {error}") from error
    return insight


def _root_env() -> None:
    os.environ["CLIENTS_ROOT"] = str(clients_root())


async def _guard(request: Request):
    local_only(request)


def create_router() -> APIRouter:
    router = APIRouter(prefix="/api/stammdaten", dependencies=[Depends(_guard)])

    @router.get("")
    @router.get("/")
    def list_clients():
        _, store, _, _ = _ensure_clientctl()
        _root_env()
        return {"ok": True, "clients": store.list_profiles()}

    @router.get("/fields")
    def fields():
        _, _, editable, contact = _ensure_clientctl()
        return {"ok": True, "editable": editable, "contact": contact}

    @router.get("/root")
    def root_path():
        return {"ok": True, "path": str(clients_root())}

    @router.get("/overdue")
    def overdue(days: int = 14, include_contacts: bool = False):
        insight = _ensure_insight()
        _root_env()
        try:
            return {"ok": True, "clients": insight.overdue_data(days, include_contacts)}
        except insight.InsightError as error:
            raise HTTPException(502, str(error)) from error

    @router.get("/{client_id}/briefing")
    def briefing(client_id: str, days: int = 14):
        insight = _ensure_insight()
        _root_env()
        try:
            return {"ok": True, "briefing": insight.briefing_data(client_id, days)}
        except insight.InsightError as error:
            raise HTTPException(404 if "Kein Klient" in str(error) else 502, str(error)) from error

    @router.get("/{client_id}/path")
    def client_path(client_id: str):
        _, store, _, _ = _ensure_clientctl()
        _root_env()
        try:
            return {"ok": True, "path": str(store.client_dir(client_id))}
        except Exception as error:
            raise HTTPException(404, str(error)) from error

    @router.get("/{client_id}")
    def show(client_id: str):
        _, store, _, _ = _ensure_clientctl()
        _root_env()
        try:
            return {"ok": True, "client": store.read(client_id)}
        except Exception as error:
            raise HTTPException(404, str(error)) from error

    @router.post("")
    @router.post("/")
    async def create(request: Request):
        _, store, _, _ = _ensure_clientctl()
        _root_env()
        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(400, "Objekt erwartet")
        try:
            profile = store.create(
                str(body.get("name") or ""),
                client_id=body.get("client_id") or None,
                status=body.get("status") or None,
                role=body.get("role") or None,
                firebase_uid=body.get("firebase_uid") or None,
                phone=body.get("phone") or None,
                whatsapp_jid=body.get("whatsapp_jid") or None,
            )
        except Exception as error:
            raise HTTPException(400, str(error)) from error
        return {"ok": True, "client": profile}

    @router.patch("/{client_id}")
    async def patch(client_id: str, request: Request):
        _, store, _, _ = _ensure_clientctl()
        _root_env()
        body = await request.json()
        patches = body.get("patches") if isinstance(body, dict) else None
        if not isinstance(patches, dict) or not patches:
            raise HTTPException(400, 'erwartet {"patches": {"key": "wert", ...}}')
        str_patches = {str(k): "" if v is None else str(v) for k, v in patches.items()}
        try:
            profile = store.update(client_id, str_patches)
        except Exception as error:
            raise HTTPException(400, str(error)) from error
        return {"ok": True, "client": profile}

    @router.post("/{client_id}/rename")
    async def rename_client(client_id: str, request: Request):
        rename_mod, _, _, _ = _ensure_clientctl()
        _root_env()
        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(400, "Objekt erwartet")
        new_id = str(body.get("new_id") or "")
        apply = bool(body.get("apply"))
        plan = rename_mod.plan_rename(client_id, new_id)
        payload = {
            "ok": plan.ok,
            "dry_run": not apply,
            "plan": {
                "old_id": plan.old_id,
                "new_id": plan.new_id,
                "source": str(plan.source),
                "dest": str(plan.dest),
                "changes": [
                    {"kind": c.kind, "path": c.path, "detail": c.detail} for c in plan.changes
                ],
                "warnings": list(plan.warnings),
            },
        }
        if not plan.ok or not apply:
            if plan.ok and not apply:
                payload["hint"] = "Zum Ausführen apply=true setzen."
            return payload
        try:
            changes = rename_mod.apply_rename(plan, dry_run=False)
        except Exception as error:
            raise HTTPException(400, str(error)) from error
        payload["applied"] = [
            {"kind": c.kind, "path": c.path, "detail": c.detail} for c in changes
        ]
        payload["dry_run"] = False
        return payload

    @router.post("/{client_id}/delete")
    async def delete_client(client_id: str, request: Request):
        _, store, _, _ = _ensure_clientctl()
        _root_env()
        body = await request.json()
        if not isinstance(body, dict):
            body = {}
        apply = bool(body.get("apply"))
        purge = bool(body.get("purge"))
        try:
            profile = store.read(client_id)
        except Exception as error:
            raise HTTPException(404, str(error)) from error
        preview = {
            "ok": True,
            "dry_run": not apply,
            "client_id": client_id,
            "name": profile.get("name"),
            "action": "purge" if purge else "archive",
        }
        if not apply:
            preview["hint"] = "Zum Ausführen apply=true setzen."
            return preview
        try:
            result = store.delete(client_id, purge=purge)
        except Exception as error:
            raise HTTPException(400, str(error)) from error
        return {"ok": True, "dry_run": False, **result}

    @router.post("/{client_id}/workout")
    async def log_client_workout(client_id: str, request: Request):
        """Gleicher Schreibweg wie `coach client workout` → `coach workout log`."""
        _ensure_clientctl()
        from clientctl.workout import WorkoutError, log_workout

        body = await request.json()
        if not isinstance(body, dict):
            raise HTTPException(400, "Objekt erwartet")
        exercises = body.get("exercises")
        if isinstance(exercises, str):
            exercises = [exercises]
        if not isinstance(exercises, list):
            raise HTTPException(400, "exercises muss eine Liste von Übungsnamen sein")
        try:
            return log_workout(
                client_id,
                [str(item) for item in exercises],
                date=body.get("date") or None,
                block=str(body.get("block") or ""),
                location=str(body.get("location") or ""),
                duration=str(body.get("duration") or ""),
                dry_run=bool(body.get("dry_run")),
            )
        except WorkoutError as error:
            raise HTTPException(400, str(error)) from error

    return router
