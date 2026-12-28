"""Fuel-Makros je Klient für das CoachDeck: Tageswerte und Durchschnitt der letzten 7 geloggten Tage.

Quelle: Firestore nutrition/{uid}/logs/{YYYY-MM-DD} (Feld `meals`, je Mahlzeit kcal/protein/carbs/fat).
„Geloggt“ heißt: der Tag hat mindestens eine Mahlzeit. Zukunftstage und ungültige Tag-IDs zählen nicht.
Der Durchschnitt ist je Tag die Summe der Mahlzeiten, gemittelt über die letzten 7 geloggten Tage
(nicht die letzten 7 Kalendertage).
"""
from __future__ import annotations

import re
from datetime import date, datetime
from typing import Any
from zoneinfo import ZoneInfo

VIENNA = ZoneInfo("Europe/Vienna")
DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
KEYS = ("kcal", "protein", "carbs", "fat")
WINDOW = 7


def _num(v: Any) -> float:
    try:
        n = float(v)
    except (TypeError, ValueError):
        return 0.0
    return n if n == n and abs(n) < 100000 else 0.0


def day_totals(doc: dict | None) -> dict | None:
    """Summe je Tag oder None, wenn keine Mahlzeit geloggt ist."""
    meals = [m for m in ((doc or {}).get("meals") or []) if isinstance(m, dict)]
    if not meals:
        return None
    out = {k: round(sum(_num(m.get(k)) for m in meals), 1) for k in KEYS}
    out["meals"] = len(meals)
    out["water_ml"] = int(_num((doc or {}).get("water_ml")))
    return out


def summarize(days: dict[str, dict], today: str) -> dict:
    """days: {YYYY-MM-DD: Tagesdokument}. Rückgabe: today, avg7, lastLoggedDay."""
    logged = {
        d: t for d, doc in days.items()
        if DAY_RE.match(d) and d <= today and (t := day_totals(doc)) is not None
    }
    order = sorted(logged, reverse=True)
    last7 = order[:WINDOW]
    avg = None
    if last7:
        avg = {k: round(sum(logged[d][k] for d in last7) / len(last7)) for k in KEYS}
        avg.update(days=len(last7), von=last7[-1], bis=last7[0])
    return {
        "today": logged.get(today),
        "avg7": avg,
        "lastLoggedDay": order[0] if order else None,
    }


def fetch_days(db, uid: str, limit: int = 60) -> dict[str, dict]:
    docs = db.collection("nutrition").document(uid).collection("logs").stream()
    out: dict[str, dict] = {}
    for d in docs:
        if DAY_RE.match(d.id):
            out[d.id] = d.to_dict() or {}
    # nur die jüngsten Tage behalten (Zukunftstage fallen in summarize() heraus)
    keep = sorted(out, reverse=True)[:limit + 10]
    return {k: out[k] for k in keep}


def last_sixpack(events: list[dict]) -> dict | None:
    """Letzte 6Pack-Einheit aus coach_sixpack.fetch_client(): nur Datum und Programmtag, keine Details."""
    sessions = [e for e in events if e.get("type") in ("session", "session_index") and e.get("date")]
    if not sessions:
        return None
    last = max(sessions, key=lambda e: (str(e.get("date")), str(e.get("ts") or "")))
    data = last.get("data") if isinstance(last.get("data"), dict) else {}
    day = (data.get("program") or {}).get("day") if isinstance(data.get("program"), dict) else None
    return {"date": last["date"], "day": day if isinstance(day, int) else None}


STREAK_DAYS = 28


def sixpack_streak(events: list[dict], today=None) -> dict:
    """Streak und Tagesraster der letzten 28 Tage (älteste zuerst). Aktiv = abgehakter Programmtag oder Einheit."""
    from datetime import timedelta
    import coach_sixpack as sp
    today = today or datetime.now(VIENNA).date()
    days = sp.active_dates(events)
    st = sp.compute_streaks(days, today)
    grid = [
        {"d": (today - timedelta(days=i)).isoformat(), "on": (today - timedelta(days=i)) in days}
        for i in range(STREAK_DAYS - 1, -1, -1)
    ]
    return {"current": st["current"], "longest": st["longest"], "activeDays": st["activeDays"], "grid": grid}


def attach_fuel(pulse: dict, uids_by_client: dict[str, list[str]], get_db=None, today: str | None = None) -> dict:
    """Hängt je Klient im `rhythmus` einen Block `fuel` an. Fehler je Klient bleiben lokal (fuel=None, fuelError)."""
    today = today or datetime.now(VIENNA).date().isoformat()
    if get_db is None:
        from coach_sixpack import _get_db as get_db  # Admin-SDK wie im restlichen Stack
    try:
        db = get_db()
    except Exception as exc:  # noqa: BLE001
        for row in pulse.get("rhythmus") or []:
            row["fuel"] = None
            row["fuelError"] = f"Firestore nicht verfügbar: {exc}"
        return pulse
    for row in pulse.get("rhythmus") or []:
        uids = uids_by_client.get(row.get("id"), [])
        row["appKonto"] = bool(uids)
        if not uids:
            row["fuel"] = None
            continue
        try:
            row["fuel"] = summarize(fetch_days(db, uids[0]), today)
        except Exception as exc:  # noqa: BLE001
            row["fuel"] = None
            row["fuelError"] = str(exc)[:120]
        try:
            from coach_sixpack import fetch_client as sixpack_events
            events = sixpack_events(db, uids[0])
            row["sixpack"] = last_sixpack(events)
            row["sixpackStreak"] = sixpack_streak(events) if events else None
        except Exception as exc:  # noqa: BLE001
            row["fuel"] = None
            row["fuelError"] = str(exc)[:120]
    return pulse


def uids_by_client(root_profiles: list[dict]) -> dict[str, list[str]]:
    return {p["id"]: p.get("uids") or [] for p in root_profiles}
