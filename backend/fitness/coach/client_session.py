"""Workout-Sessions für Klienten loggen.

Schreibt über die laufende fitness-api (:9150, POST /session), wenn der Klient
eine firebase_uid hat. Sonst lokal unter ~/Klienten/<id>/sessions/.

Der POST ersetzt die Tagesdatei. Deshalb wird die bestehende Session vorher
gelesen und nur um neue Übungen ergänzt. Sätze, Wiederholungen und Gewichte
werden nicht erfunden: ohne Angabe bleibt setsArray leer.
"""
from __future__ import annotations

import json
import re
from datetime import date as _date
from datetime import datetime
from pathlib import Path
from typing import Any

import requests

from fitness.catalog_runtime.index import get_records
from fitness.paths import KLIENTEN_DIR as KLIENTEN_ROOT
from fitness.paths import sessions_dir

API_BASE = "http://127.0.0.1:9150"


class WorkoutLogError(RuntimeError):
    pass


def _client_json(client: str) -> dict[str, Any]:
    path = KLIENTEN_ROOT / client / "client.json"
    if not path.exists():
        raise FileNotFoundError(f"Kein Klient '{client}' unter {path}")
    return json.loads(path.read_text())


def _fold(value: str) -> str:
    text = value.casefold()
    return (
        text.replace("ä", "ae")
        .replace("ö", "oe")
        .replace("ü", "ue")
        .replace("ß", "ss")
    )


def _norm_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", _fold(value))


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", _fold(name)).strip("_") or "exercise"


def _labels(record: Any) -> list[str]:
    raw = [
        record.display_name,
        record.german,
        record.english,
    ]
    return [str(item) for item in raw if item]


def _exact_record(name: str, records: list[Any]) -> Any | None:
    """Nur ein Namensgleicher Katalogeintrag. Fuzzy-Nachbarn wie Dips→Bank-Dips nicht."""
    key = _norm_key(name)
    if not key:
        return None
    hits = [record for record in records if any(_norm_key(label) == key for label in _labels(record))]
    if not hits:
        return None
    if len({record.exercise_id for record in hits}) == 1:
        return hits[0]
    expert = [record for record in hits if record.source == "expert"]
    if len({record.exercise_id for record in expert}) == 1:
        return expert[0]
    return None


def resolve_exercises(exercises: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
    """Namen gegen den Katalog auflösen. IDs, die schon dastehen, bleiben.

    Rückgabe: (Übungen, Bericht). Berichtzeilen haben status
    kept | matched | review | inbox.
    """
    records = get_records()
    resolved: list[dict[str, Any]] = []
    report: list[dict[str, str]] = []
    for raw in exercises:
        exercise = dict(raw)
        name = str(exercise.get("name") or exercise.get("display_name") or "").strip()
        if not name:
            continue
        if exercise.get("id") or exercise.get("exercise_id"):
            exercise.setdefault("setsArray", [])
            exercise.setdefault("name", name)
            resolved.append(exercise)
            report.append({
                "query": name,
                "id": str(exercise.get("id") or exercise.get("exercise_id")),
                "name": name,
                "confidence": "given",
                "status": "kept",
            })
            continue

        record = _exact_record(name, records)
        if record is None:
            singular = re.sub(r"\bsquats\b", "squat", name, flags=re.IGNORECASE)
            if singular != name:
                record = _exact_record(singular, records)
        if record is not None:
            exercise_id = record.exercise_id
            exercise.update({
                "id": exercise_id,
                "name": name,
                "exercise_id_at_log": exercise_id,
                "primaryMuscles": exercise.get("primaryMuscles") or record.primary_muscles or [],
                "secondaryMuscles": exercise.get("secondaryMuscles") or record.secondary_muscles or [],
                "stabilizers": exercise.get("stabilizers") or record.stabilizers or [],
                "equipment": exercise.get("equipment") or record.equipment or [],
            })
            status = "matched"
            if exercise_id.startswith(("wger_", "yuhonas_", "inbox_")) or record.source != "expert":
                exercise.setdefault("inferred", True)
                exercise.setdefault("review_state", "unreviewed")
                status = "review"
        else:
            exercise_id = f"inbox_{_slug(name)}"
            exercise.update({
                "id": exercise_id,
                "name": name,
                "exercise_id_at_log": exercise_id,
                "primaryMuscles": exercise.get("primaryMuscles") or [],
                "secondaryMuscles": exercise.get("secondaryMuscles") or [],
                "stabilizers": exercise.get("stabilizers") or [],
                "equipment": exercise.get("equipment") or [],
                "inferred": True,
                "review_state": "unreviewed",
            })
            status = "inbox"
        exercise.setdefault("setsArray", [])
        exercise.setdefault("source", "coach")
        resolved.append(exercise)
        report.append({
            "query": name,
            "id": exercise_id,
            "name": str(exercise.get("name") or name),
            "confidence": "exact" if status in {"matched", "review"} else "none",
            "status": status,
        })
    return resolved, report


def merge_exercises(
    existing: dict[str, Any] | None,
    incoming: list[dict[str, Any]],
    *,
    block: str = "",
    location: str = "",
    duration: str = "",
    trainingsart: str = "",
    session_mode: str = "",
) -> tuple[dict[str, Any], list[dict[str, str]], list[dict[str, str]]]:
    """Neue Übungen an die Tages-Session hängen. Gleiche ID wird nicht doppelt geschrieben."""
    session = dict(existing or {})
    exercises = [dict(item) for item in (session.get("exercises") or []) if isinstance(item, dict)]
    seen = {str(item.get("id")) for item in exercises if item.get("id")}
    added: list[dict[str, str]] = []
    skipped: list[dict[str, str]] = []
    for raw in incoming:
        exercise = dict(raw)
        exercise.setdefault("setsArray", [])
        exercise_id = str(exercise.get("id") or "")
        label = str(exercise.get("name") or exercise_id)
        if exercise_id and exercise_id in seen:
            skipped.append({"id": exercise_id, "name": label})
            continue
        exercises.append(exercise)
        if exercise_id:
            seen.add(exercise_id)
        added.append({"id": exercise_id, "name": label})
    session["exercises"] = exercises
    if added:
        session["sessionMode"] = session_mode or "strength"
    elif session_mode:
        session["sessionMode"] = session_mode
    if block:
        session["block"] = block
    if location:
        session["location"] = location
    if duration:
        session["duration"] = duration
    if trainingsart:
        session["trainingsart"] = trainingsart
    elif added and not session.get("trainingsart"):
        session["trainingsart"] = "Kraft"
    session.setdefault("sessionGate", {"status": "completed", "startedAt": None, "gps": None, "endedAt": None})
    return session, added, skipped


def _session_file(uid: str, day: str) -> Path:
    return sessions_dir(uid) / f"{day}.json"


def _read_saved(uid: str, day: str) -> dict[str, Any]:
    path = _session_file(uid, day)
    if not path.is_file():
        return {}
    data = json.loads(path.read_text())
    return data if isinstance(data, dict) else {}


def _get_session(uid: str, day: str) -> dict[str, Any]:
    try:
        response = requests.get(
            f"{API_BASE}/session",
            params={"date": day},
            headers={"X-User-UID": uid},
            timeout=10,
        )
        response.raise_for_status()
    except requests.RequestException as exc:
        raise WorkoutLogError(f"Session vom {day} nicht lesbar ({API_BASE}): {exc}") from exc
    body = response.json()
    session = body.get("session") if isinstance(body, dict) else None
    if session is None and isinstance(body, dict):
        session = body.get("data")
    return session if isinstance(session, dict) else {}


def _saved_has_ids(saved: dict[str, Any], ids: list[str]) -> bool:
    present = {str(item.get("id")) for item in (saved.get("exercises") or []) if isinstance(item, dict)}
    return all(exercise_id in present for exercise_id in ids)


def _public_result(
    *,
    mode: str,
    client: str,
    day: str,
    uid: str | None,
    session: dict[str, Any],
    added: list[dict[str, str]],
    skipped: list[dict[str, str]],
    report: list[dict[str, str]] | None = None,
    warning: str = "",
) -> dict[str, Any]:
    result = {
        "ok": True,
        "mode": mode,
        "client": client,
        "date": day,
        "uid": uid,
        "added": added,
        "skipped": skipped,
        "matches": report or [],
        "location": session.get("location") or "",
        "block": session.get("block") or "",
        "preserved_activity": bool(session.get("activity") or session.get("activityAddons")),
        "exercise_count": len(session.get("exercises") or []),
    }
    if warning:
        result["warning"] = warning
    return result


def log_workout(
    client: str,
    exercises: list[dict[str, Any]],
    day: str | None = None,
    block: str = "",
    duration: str = "",
    location: str = "",
    trainingsart: str = "",
    session_mode: str = "",
    dry_run: bool = False,
    report: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Loggt ein Workout. Gibt ein kleines JSON-Resultat zurück, nicht die ganze Session."""
    info = _client_json(client)
    uid = info.get("firebase_uid") or None
    day = day or _date.today().isoformat()

    if uid:
        existing = _get_session(uid, day)
    else:
        staged = KLIENTEN_ROOT / client / "sessions" / f"{day}.json"
        existing = json.loads(staged.read_text()) if staged.is_file() else {}
        if not isinstance(existing, dict):
            existing = {}

    session, added, skipped = merge_exercises(
        existing,
        exercises,
        block=block,
        location=location,
        duration=duration,
        trainingsart=trainingsart,
        session_mode=session_mode,
    )
    session["date"] = day
    if dry_run:
        return _public_result(
            mode="dry-run", client=client, day=day, uid=uid, session=session,
            added=added, skipped=skipped, report=report,
        )

    if uid:
        try:
            response = requests.post(
                f"{API_BASE}/session",
                params={"date": day},
                headers={"X-User-UID": uid},
                json=session,
                timeout=20,
            )
            response.raise_for_status()
        except requests.HTTPError as exc:
            saved = _read_saved(uid, day)
            wanted = [item["id"] for item in added if item.get("id")]
            if saved and _saved_has_ids(saved, wanted):
                status = exc.response.status_code if exc.response is not None else "?"
                return _public_result(
                    mode="api", client=client, day=day, uid=uid, session=saved,
                    added=added, skipped=skipped, report=report,
                    warning=f"API antwortete {status}, die Tagesdatei enthält die Übungen trotzdem",
                )
            raise WorkoutLogError(f"Session-POST fehlgeschlagen: {exc}") from exc
        except requests.RequestException as exc:
            raise WorkoutLogError(f"fitness-api nicht erreichbar ({API_BASE}): {exc}") from exc
        saved = _read_saved(uid, day) or session
        return _public_result(
            mode="api", client=client, day=day, uid=uid, session=saved,
            added=added, skipped=skipped, report=report,
        )

    out_dir = KLIENTEN_ROOT / client / "sessions"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / f"{day}.json"
    session["saved_at"] = datetime.utcnow().isoformat()
    session["_staged_reason"] = "kein firebase_uid in client.json — noch nicht app-sichtbar"
    out_file.write_text(json.dumps(session, indent=2, ensure_ascii=False))
    result = _public_result(
        mode="staged", client=client, day=day, uid=None, session=session,
        added=added, skipped=skipped, report=report,
    )
    result["path"] = str(out_file)
    return result
