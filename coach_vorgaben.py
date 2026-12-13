"""Coach-Vorgaben. Eine Zeile ist erledigt, wenn das passende Log schon existiert."""
from __future__ import annotations

import json
import os
import re
from datetime import date, timedelta
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request

from coach_local_plans import (
    clients_root,
    fitness_user_root_for_uid,
    fitness_workout_logs_for_uid,
    local_only,
    plans_module,
)

# shortcut: 400 Tage reichen für die Serie, länger wird erst gelesen wenn ein Klient das überschreitet
LOOKBACK_DAYS = 400
PERIOD_ANCHOR = date(2020, 1, 6)
MAX_TASKS = 12
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
SOURCES = {"fitness": "Training", "fuel": "Ernährung", "journal": "Journal"}


def fuel_root() -> Path:
    return Path(os.getenv("AOS_FUEL_DATA_DIR", str(Path.home() / ".aos" / "fuel"))).expanduser()


def _num(value) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def _day(value) -> date | None:
    text = str(value or "")[:10]
    if not _DATE.fullmatch(text):
        return None
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def period_index(day: date, cadence: str, every: int) -> int:
    if cadence == "weekly":
        monday = day - timedelta(days=day.weekday())
        return (monday - PERIOD_ANCHOR).days // 7
    delta = (day - PERIOD_ANCHOR).days
    if cadence == "every":
        return delta // every
    return delta


def streak_for(days: set[date], cadence: str, every: int, today: date) -> dict:
    met = {period_index(day, cadence, every) for day in days}
    current = period_index(today, cadence, every)
    if current in met:
        cursor, status = current, "met"
    elif (current - 1) in met:
        cursor, status = current - 1, "open"
    else:
        cursor, status = None, "never" if not days else "lapsed"
    length = 0
    while cursor is not None and cursor in met:
        length += 1
        cursor -= 1
    longest = run = 0
    previous = None
    for index in sorted(met):
        run = run + 1 if previous is not None and index == previous + 1 else 1
        previous = index
        longest = max(longest, run)
    unit = {"daily": "Tage", "weekly": "Wochen"}.get(cadence, f"{every} Tage")
    last = max(days).isoformat() if days else None
    return {"current": length, "longest": longest, "unit": unit, "status": status, "lastActive": last}


def project(tasks: list[dict], evidence: dict, today: date, fuel_goal: dict | None = None) -> list[dict]:
    rows = []
    for task in tasks:
        source = task.get("source")
        if source not in SOURCES:
            continue
        match = str(task.get("match") or "").strip()
        needle = match.casefold()
        days = set()
        for hit in evidence.get(source) or []:
            if needle and needle not in str(hit.get("text") or "").casefold():
                continue
            day = hit.get("date")
            if isinstance(day, date):
                days.add(day)
        cadence = task.get("cadence") if task.get("cadence") in {"daily", "weekly", "every"} else "weekly"
        every = int(task.get("every") or (10 if cadence == "every" else 7))
        span = 7
        window = [
            {"date": (today - timedelta(days=offset)).isoformat(), "done": (today - timedelta(days=offset)) in days}
            for offset in range(span - 1, -1, -1)
        ]
        rows.append({
            "id": task.get("id"),
            "name": task.get("name") or "",
            "cadence": cadence,
            "every": every,
            "source": source,
            "sourceLabel": SOURCES[source],
            "match": match,
            "streak": streak_for(days, cadence, every, today),
            "days": window,
            **({"goal": fuel_goal} if source == "fuel" else {}),
        })
    return rows


def normalize_task(body: dict) -> dict:
    if not isinstance(body, dict):
        raise ValueError("Objekt erwartet.")
    name = str(body.get("name") or "").strip()
    if not name or len(name) > 80:
        raise ValueError("Name fehlt oder ist zu lang.")
    cadence = str(body.get("cadence") or "").strip()
    if cadence not in {"daily", "weekly", "every"}:
        raise ValueError("Rhythmus: daily, weekly oder every.")
    source = str(body.get("source") or "").strip()
    if source not in SOURCES:
        raise ValueError("Quelle: fitness, fuel oder journal.")
    every = 1 if cadence == "daily" else 7 if cadence == "weekly" else body.get("every")
    if cadence == "every":
        try:
            every = int(every)
        except (TypeError, ValueError):
            raise ValueError("Abstand in Tagen fehlt.")
        if not 2 <= every <= 30:
            raise ValueError("Abstand zwischen 2 und 30 Tagen.")
    match = str(body.get("match") or "").strip()
    if len(match) > 40:
        raise ValueError("Filter ist zu lang.")
    return {"name": name, "cadence": cadence, "every": every, "source": source, "match": match}


def load_tasks(folder: Path) -> list[dict]:
    raw = plans_module.read(folder / "vorgaben.json") or {}
    tasks = raw.get("tasks") if isinstance(raw, dict) else None
    if not isinstance(tasks, list):
        return []
    return [task for task in tasks if isinstance(task, dict) and task.get("id") and task.get("name")]


def client_uid(folder: Path) -> str | None:
    profile = plans_module.read(folder / "client.json") or {}
    uids = list(profile.get("firebase_uids") or [])
    if profile.get("firebase_uid") and profile["firebase_uid"] not in uids:
        uids.insert(0, profile["firebase_uid"])
    return next((uid for uid in uids if isinstance(uid, str) and uid.strip()), None)


def fitness_evidence(uid: str, start: date) -> list[dict]:
    try:
        workouts, _available, _updated = fitness_workout_logs_for_uid(uid)
    except ValueError:
        return []
    hits = []
    for workout in workouts:
        if not isinstance(workout, dict):
            continue
        state = str(workout.get("sessionState") or "").casefold()
        if state in {"planned", "cancelled", "canceled"}:
            continue
        day = _day(workout.get("date") or workout.get("finished_at") or workout.get("started_at"))
        if day is None or day < start:
            continue
        text = " ".join(str(workout.get(key) or "") for key in ("name", "block", "trainingsart"))
        hits.append({"date": day, "text": text})
    return hits


def fuel_targets(uid: str) -> dict | None:
    """Ziele aus users/{uid}/meta/settings, gesetzt im Fuel-Setup."""
    try:
        from fitness.sync.source import _client
        snap = _client().collection("users").document(uid).collection("meta").document("settings").get()
        data = snap.to_dict() if snap.exists else None
    except Exception:
        return None
    if not isinstance(data, dict):
        return None
    kcal = _num(data.get("kcal_goal"))
    protein = _num(data.get("protein_goal"))
    if kcal <= 0 and protein <= 0:
        return None
    return {"kcal_goal": kcal, "protein_goal": protein}


def day_meets_goal(meals, targets) -> tuple[bool, str]:
    if not isinstance(targets, dict):
        return False, ""
    kcal_goal = _num(targets.get("kcal_goal"))
    protein_goal = _num(targets.get("protein_goal"))
    if kcal_goal <= 0 and protein_goal <= 0:
        return False, ""
    totals = {"kcal": 0.0, "protein": 0.0}
    texts = []
    for meal in meals or []:
        if not isinstance(meal, dict):
            continue
        totals["kcal"] += _num(meal.get("kcal"))
        totals["protein"] += _num(meal.get("protein"))
        if max(_num(meal.get(key)) for key in ("kcal", "protein", "carbs", "fat")) <= 0:
            continue
        texts.append(" ".join(str(meal.get(key) or "") for key in ("description", "notes", "name", "type")))
    if kcal_goal > 0 and totals["kcal"] < kcal_goal:
        return False, ""
    if protein_goal > 0 and totals["protein"] < protein_goal:
        return False, ""
    return True, " ".join(texts)


def fuel_evidence(uid: str, start: date, targets: dict | None = None) -> list[dict]:
    if targets is None:
        targets = fuel_targets(uid)
    folder = fuel_root() / "users" / uid / "nutrition"
    if not folder.is_dir():
        return []
    hits = []
    for path in folder.glob("*.json"):
        day = _day(path.stem)
        if day is None or day < start:
            continue
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        meals = payload.get("meals") if isinstance(payload, dict) else None
        met, text = day_meets_goal(meals, targets)
        if met:
            hits.append({"date": day, "text": text})
    return hits


def journal_evidence(uid: str, start: date) -> list[dict]:
    try:
        folder = fitness_user_root_for_uid(uid) / "journal"
    except ValueError:
        return []
    if not folder.is_dir():
        return []
    hits = []
    for path in folder.glob("*.entries.jsonl"):
        day = _day(path.name[:10])
        if day is None or day < start:
            continue
        bodies = []
        try:
            lines = path.read_text(encoding="utf-8").splitlines()
        except OSError:
            continue
        for line in lines:
            if not line.strip():
                continue
            try:
                entry = json.loads(line)
            except ValueError:
                continue
            if not isinstance(entry, dict):
                continue
            if str(entry.get("source") or "") not in {"freetext", "journal", "session_note"}:
                continue
            body = str(entry.get("body") or "").strip()
            if body:
                bodies.append(body)
        if bodies:
            hits.append({"date": day, "text": "\n".join(bodies)})
    return hits


def collect_evidence(uid: str | None, today: date, fuel_goal: dict | None = None) -> dict:
    if not uid:
        return {"fitness": [], "fuel": [], "journal": []}
    start = today - timedelta(days=LOOKBACK_DAYS)
    return {
        "fitness": fitness_evidence(uid, start),
        "fuel": fuel_evidence(uid, start, fuel_goal),
        "journal": journal_evidence(uid, start),
    }


def create_router(root=None):
    router = APIRouter()
    store = plans_module.LocalPlans(root or clients_root())

    def folder_for(client: str) -> Path:
        try:
            return store.client(client)
        except plans_module.PlanError as error:
            raise HTTPException(error.status, str(error))

    @router.get("/api/client/{client}/vorgaben")
    async def listing(client: str, request: Request):
        local_only(request)
        folder = folder_for(client)
        uid = client_uid(folder)
        today = date.today()
        goal = fuel_targets(uid) if uid else None
        return {
            "ok": True,
            "uid": uid,
            "tasks": project(load_tasks(folder), collect_evidence(uid, today, goal), today, goal),
        }

    @router.post("/api/client/{client}/vorgaben")
    async def add(client: str, request: Request):
        local_only(request)
        folder = folder_for(client)
        try:
            body = await request.json()
            task = normalize_task(body)
        except (ValueError, json.JSONDecodeError) as error:
            raise HTTPException(400, str(error) or "Ungültiges JSON.")
        tasks = load_tasks(folder)
        if len(tasks) >= MAX_TASKS:
            raise HTTPException(400, "Höchstens 12 Vorgaben.")
        task["id"] = uuid4().hex[:12]
        tasks.append(task)
        plans_module.atomic(folder / "vorgaben.json", {"tasks": tasks})
        uid = client_uid(folder)
        today = date.today()
        goal = fuel_targets(uid) if uid else None
        rows = project(tasks, collect_evidence(uid, today, goal), today, goal)
        return {"ok": True, "task": next(row for row in rows if row["id"] == task["id"])}

    @router.delete("/api/client/{client}/vorgaben/{task_id}")
    async def remove(client: str, task_id: str, request: Request):
        local_only(request)
        folder = folder_for(client)
        tasks = load_tasks(folder)
        kept = [task for task in tasks if task.get("id") != task_id]
        if len(kept) == len(tasks):
            raise HTTPException(404, "Vorgabe nicht gefunden.")
        plans_module.atomic(folder / "vorgaben.json", {"tasks": kept})
        return {"ok": True}

    return router
