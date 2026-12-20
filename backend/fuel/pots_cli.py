"""fuel pots & kitchen — CLI für die Cloud-Collections der Fuel-App (Firestore).

Töpfe: users/{uid}/fuel_pots/{potId} — ein gekochtes Gericht (ganzer Topf), tageweise
gegessene Anteile (fraction 0..1). Ein Anteil wird wie im Töpfe-Tab der Webapp als
Mahlzeit im Tages-Log (nutrition/{uid}/logs/{date}) mit pot_id/pot_fraction
geschrieben — die Logik entspricht src/client/lib/potsLogic.js + potsPersist.js.

Küche: users/{uid}/fuel_pantry (Vorrat) und users/{uid}/fuel_shopping
(Einkaufszettel) — Dokument-Shape wie src/client/lib/db/firestore/pantry.js.

Default-UID ist der Owner (fuel-Backend ist Single-User); überschreibbar per
--uid oder Env FUEL_UID.
"""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone
from math import floor
from typing import Optional

import typer
from rich.console import Console
from rich.table import Table

from .firestore import get_fs

OWNER_UID = "59ole36uNpNwml5H6VDYCXyCME92"  # Daniel (nimmsel23@gmail.com) — Single-User-Backend
EPS = 0.005  # unter einem halben Prozent gilt der Topf als leer (wie potsLogic.js)
console = Console()

pots_app = typer.Typer(help="Töpfe: gekochte Gerichte anlegen und tageweise Anteile loggen.")
kitchen_app = typer.Typer(help="Küche: Vorrat (pantry) und Einkaufszettel (shopping).")


# ── gemeinsame Helfer ─────────────────────────────────────────────────────────

def _uid(uid: Optional[str]) -> str:
    return uid or os.getenv("FUEL_UID") or OWNER_UID


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _today() -> str:
    return datetime.now().astimezone().strftime("%Y-%m-%d")


def _norm_date(value: str) -> str:
    value = (value or "").strip()
    return value if value else _today()


def _parse_fraction(value: str) -> float:
    """Anteil: 0.25 · 1/4 · 25% · ¼ …"""
    v = (value or "").strip().replace(",", ".")
    presets = {"¼": "0.25", "½": "0.5", "¾": "0.75", "⅓": "1/3", "⅔": "2/3",
               # "alles/rest": 100 % — _clamp_fraction kappt auf den tatsächlichen Rest des Topfs
               "alles": "1", "ganz": "1", "ganzer": "1", "rest": "1", "all": "1"}
    v = presets.get(v.lower(), v)
    if not v:
        raise typer.BadParameter("Anteil fehlt (z. B. 0.25, 1/4 oder 25%)")
    try:
        if v.endswith("%"):
            return float(v[:-1].strip()) / 100
        if "/" in v:
            a, b = v.split("/", 1)
            return float(a.strip()) / float(b.strip())
        return float(v)
    except (ValueError, ZeroDivisionError):
        raise typer.BadParameter(f"Ungültiger Anteil: {value!r}")


def _pct(fraction: float) -> str:
    return f"{round((fraction or 0) * 100)} %"


def _r4(v: float) -> float:
    return round(v, 4)


def _js_round(value: float, factor: float = 1.0, digits: int = 0) -> float:
    """Math.round der Webapp: halbe Werte nach oben (532.5 → 533), nicht Banker's."""
    scale = 10**digits
    return floor((value or 0) * factor * scale + 0.5) / scale


# ── Firestore-Pfade ──────────────────────────────────────────────────────────

def _pots_col(fs, uid):
    return fs.collection("users").document(uid).collection("fuel_pots")


def _log_doc(fs, uid, date: str):
    return fs.collection("nutrition").document(uid).collection("logs").document(date)


def _week_cache_doc(fs, uid, date: str):
    iso = datetime.fromisoformat(date).isocalendar()
    key = f"{iso[0]}-W{iso[1]:02d}"
    return fs.collection("nutrition").document(uid).collection("weekMicrosCache").document(key)


def _list_pots(fs, uid) -> list[dict]:
    snap = _pots_col(fs, uid).stream()
    pots = [{**d.to_dict(), "id": d.id} for d in snap]
    pots = [p for p in pots if not p.get("owner_uid") or p["owner_uid"] == uid]
    pots.sort(key=lambda p: (p.get("cooked_on") or "", p.get("created_at") or ""), reverse=True)
    return pots


def _find_pot(pots: list[dict], ref: str) -> dict:
    if not ref:
        raise typer.BadParameter("Topf-Referenz fehlt (ID oder Name)")
    for p in pots:
        if p["id"] == ref:
            return p
    hits = [p for p in pots if ref.lower() in (p.get("name") or "").lower()]
    if len(hits) == 1:
        return hits[0]
    if len(hits) > 1:
        names = ", ".join(f'{p["name"]} ({p["id"][:8]}…)' for p in hits)
        raise typer.BadParameter(f"Name nicht eindeutig: {names}")
    raise typer.BadParameter(f"Kein Topf gefunden für {ref!r}")


def _save_pot(fs, uid: str, pot: dict) -> None:
    payload = {k: v for k, v in pot.items() if v is not None}
    payload["owner_uid"] = uid
    payload["updated_at"] = _now_iso()
    _pots_col(fs, uid).document(pot["id"]).set(payload)


# ── Topf-Mathe (potsLogic.js) ────────────────────────────────────────────────

def _eaten(pot: dict) -> float:
    return _r4(sum((d or {}).get("fraction") or 0 for d in (pot.get("days") or {}).values()))


def _remaining(pot: dict) -> float:
    rest = _r4(1 - _eaten(pot))
    return 0 if rest < EPS else rest


def _max_fraction(pot: dict, date: str) -> float:
    day = (pot.get("days") or {}).get(date) or {}
    return _r4(_remaining(pot) + (day.get("fraction") or 0))


def _clamp_fraction(pot: dict, date: str, fraction: float) -> float:
    if fraction <= 0:
        return 0.0
    clamped = _r4(min(fraction, _max_fraction(pot, date)))
    return 0.0 if clamped < EPS else clamped


def _pot_meal_fields(pot: dict, fraction: float) -> dict:
    """Mahlzeit für den gegessenen Anteil — wie potMealFields() in potsLogic.js."""
    macros = pot.get("macros") or {}
    meta = pot.get("micros_meta") or None
    meal = {
        "kcal": _js_round(macros.get("kcal") or 0, fraction),
        "protein": _js_round(macros.get("protein") or 0, fraction, 1),
        "carbs": _js_round(macros.get("carbs") or 0, fraction, 1),
        "fat": _js_round(macros.get("fat") or 0, fraction, 1),
        "type": "meal",
        "description": f'{pot.get("name")} ({_pct(fraction)} vom Topf)',
        "notes": "",
        "pot_id": pot["id"],
        "pot_fraction": fraction,
        "source": (meta or {}).get("source") or "pot",
    }
    if pot.get("micros"):
        meal["micros"] = {k: None if v is None else _js_round(v, fraction, 6) for k, v in pot["micros"].items()}
    if meta:
        m = dict(meta)
        m["scaling_factor"] = (meta.get("scaling_factor") or 1) * fraction
        meal["micros_meta"] = m
    if pot.get("components"):
        meal["components"] = [
            {**c, **{k: _js_round(c[k], fraction, 6) for k in ("amount_g", "kcal", "protein", "carbs", "fat") if c.get(k) is not None}}
            for c in pot["components"]
        ]
    return meal


def _logged_at_for(date: str, today: str) -> str:
    if date == today:
        return _now_iso()
    local = datetime.fromisoformat(f"{date}T18:00:00").astimezone()
    return local.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


# ── Tages-Log schreiben (wie api.js cloud-POST + saveNutritionLog) ─────────────

def _read_log(fs, uid, date: str) -> dict:
    snap = _log_doc(fs, uid, date).get()
    return snap.to_dict() or {} if snap.exists else {}


def _save_log_meals(fs, uid: str, date: str, meals: list[dict]) -> None:
    """Tages-Log mit neuer Mahlzeiten-Liste schreiben; Mikros-Caches verfallen."""
    import firebase_admin.firestore as fbf

    existing = _read_log(fs, uid, date)
    payload = dict(existing)
    payload["meals"] = meals
    payload["owner_uid"] = payload.get("owner_uid") or uid
    payload["updated_at"] = fbf.SERVER_TIMESTAMP
    _log_doc(fs, uid, date).set(payload, merge=True)
    # Mikros-Tages- und Wochen-Cache invalidieren (wie saveNutritionLog/invalidateWeekMicroCache)
    _log_doc(fs, uid, date).set({"micro_totals": fbf.DELETE_FIELD, "micro_totals_complete": fbf.DELETE_FIELD}, merge=True)
    _week_cache_doc(fs, uid, date).set({"complete": False}, merge=True)


def _upsert_meal(fs, uid: str, date: str, meal: dict) -> None:
    meals = _read_log(fs, uid, date).get("meals") or []
    meals = [m for m in meals if m.get("id") != meal["id"]]
    meals.append(meal)
    _save_log_meals(fs, uid, date, meals)


def _delete_meal(fs, uid: str, date: str, meal_id: str) -> None:
    meals = _read_log(fs, uid, date).get("meals") or []
    _save_log_meals(fs, uid, date, [m for m in meals if m.get("id") != meal_id])


# ── fuel pots ─────────────────────────────────────────────────────────────────

def _pot_row(pot: dict) -> tuple:
    macros = pot.get("macros") or {}
    days = pot.get("days") or {}
    day_str = ", ".join(f"{d} {_pct(v.get('fraction') or 0)}" for d, v in sorted(days.items())) or "—"
    return (
        pot.get("name") or "?",
        pot.get("cooked_on") or "?",
        str(macros.get("kcal") or 0),
        f'{macros.get("protein") or 0:g}/{macros.get("carbs") or 0:g}/{macros.get("fat") or 0:g}',
        _pct(_eaten(pot)),
        _pct(_remaining(pot)),
        day_str,
    )


@pots_app.command("list")
def pots_list(uid: Optional[str] = typer.Option(None, "--uid", help="Firebase-UID (Default: Owner)")):
    """Alle Töpfe mit Rest-Anteil."""
    fs = get_fs()
    pots = _list_pots(fs, _uid(uid))
    if not pots:
        console.print("[dim]Noch keine Töpfe.[/dim]")
        return
    table = Table(title=f"Töpfe · {_uid(uid)}")
    for col in ("Topf", "Gekocht", "kcal", "P/C/F g", "Gegessen", "Rest", "Tage"):
        table.add_column(col)
    for pot in pots:
        table.add_row(*_pot_row(pot))
    console.print(table)


@pots_app.command("show")
def pots_show(ref: str, uid: Optional[str] = typer.Option(None, "--uid")):
    """Details eines Topfs (ID oder Name)."""
    fs = get_fs()
    pot = _find_pot(_list_pots(fs, _uid(uid)), ref)
    console.print_json(__import__("json").dumps(pot, ensure_ascii=False, default=str))


@pots_app.command("add")
def pots_add(
    name: str = typer.Argument(..., help="Name des Gerichts"),
    kcal: float = typer.Option(0, "--kcal", help="Gesamt kcal des Topfs (entfällt bei --zutat)"),
    zutat: list[str] = typer.Option(None, "--zutat", "-z", help="Zutat aus dem Katalog: id=Gramm (mehrfach), z. B. -z clever_parboiled_reis_roh=500 -z freiland_ei_m_roh=5x50 — berechnet Makros+Mikros"),
    protein: float = typer.Option(0, "--protein", help="Gesamt Protein g"),
    carbs: float = typer.Option(0, "--carbs", help="Gesamt Carbs g"),
    fat: float = typer.Option(0, "--fat", help="Gesamt Fett g"),
    ingredients: str = typer.Option("", "--ingredients", help="Zutaten des Topfs"),
    cooked_on: str = typer.Option(None, "--cooked-on", help="Kochtag YYYY-MM-DD (Default: heute)"),
    eat: str = typer.Option(None, "--eat", help="Schon gegessen am Kochtag: 0.25 · 1/4 · 25%"),
    uid: Optional[str] = typer.Option(None, "--uid"),
):
    """Topf anlegen (Gesamtwerte für den GANZEN Topf) und optional Erst-Anteil loggen."""
    if kcal <= 0 and not zutat:
        raise typer.BadParameter("--kcal muss > 0 sein (oder --zutat id=Gramm angeben)")
    fs = get_fs()
    uid = _uid(uid)
    cooked_on = _norm_date(cooked_on)
    computed = None
    if zutat:
        from .pot_zutaten import compute_pot, ingredients_text, load_catalog, parse_zutat
        try:
            specs = [parse_zutat(z) for z in zutat]
            catalog = load_catalog(fs)
            computed = compute_pot(specs, catalog)
        except (ValueError, KeyError) as e:
            raise typer.BadParameter(str(e.args[0]))
        kcal = computed["macros"]["kcal"]
        ingredients = ingredients or ingredients_text(specs, catalog)
    pot = {
        "id": str(uuid.uuid4()),
        "name": name.strip(),
        "ingredients": (ingredients or "").strip(),
        "cooked_on": cooked_on,
        "macros": {"kcal": round(kcal), "protein": round(protein, 1), "carbs": round(carbs, 1), "fat": round(fat, 1)},
        "days": {},
        "created_at": _now_iso(),
    }
    if computed:
        pot["macros"] = computed["macros"]
        pot["micros"] = computed["micros"]
        pot["micros_meta"] = computed["micros_meta"]
        pot["components"] = computed["components"]
    _save_pot(fs, uid, pot)
    console.print(f'[green]Topf angelegt[/green] {pot["name"]} ({_pct(1)} · {pot["macros"]["kcal"]} kcal · {pot["id"][:8]}…)')
    if eat:
        _eat_pot(fs, uid, pot, cooked_on, _parse_fraction(eat))


def _eat_pot(fs, uid: str, pot: dict, date: str, raw_fraction: float) -> float:
    """Anteil eines Tages setzen (0 = wieder entfernen) — Topf zuerst, dann Log."""
    fraction = _clamp_fraction(pot, date, raw_fraction)
    days = dict(pot.get("days") or {})
    prev = days.get(date) or {}
    meal_id = prev.get("meal_id")

    if fraction <= 0:
        if not prev:
            return 0.0
        days.pop(date, None)
        pot = {**pot, "days": days}
        _save_pot(fs, uid, pot)
        if meal_id:
            _delete_meal(fs, uid, date, meal_id)
            console.print(f"[yellow]{date}: Anteil entfernt, Mahlzeit gelöscht ({meal_id[:8]}…)[/yellow]")
        else:
            console.print(f"[yellow]{date}: Anteil entfernt[/yellow]")
        return 0.0

    # Topf zuerst (verweist nie auf eine Mahlzeit, die es nicht gibt):
    if not meal_id:
        meal_id = str(uuid.uuid4())
    days[date] = {"fraction": fraction, "meal_id": meal_id}
    pot = {**pot, "days": days}
    _save_pot(fs, uid, pot)

    # Log nachziehen — fehlt die verknüpfte Mahlzeit (im Log-Tab gelöscht), neu anlegen (frische ID):
    log_meals = _read_log(fs, uid, date).get("meals") or []
    if prev.get("meal_id") and not any(m.get("id") == prev["meal_id"] for m in log_meals):
        meal_id = str(uuid.uuid4())
        days[date] = {"fraction": fraction, "meal_id": meal_id}
        pot = {**pot, "days": days}
        _save_pot(fs, uid, pot)

    meal = {"id": meal_id, **_pot_meal_fields(pot, fraction), "logged_at": _logged_at_for(date, _today())}
    _upsert_meal(fs, uid, date, meal)
    macros = pot.get("macros") or {}
    console.print(
        f"[green]{date}: {_pct(fraction)} geloggt[/green] → {meal['description']} "
        f"({meal['kcal']} kcal · P {meal['protein']} · C {meal['carbs']} · F {meal['fat']})"
    )
    console.print(f"[dim]Rest im Topf: {_pct(_remaining(pot))} von {macros.get('kcal')} kcal[/dim]")
    return fraction


@pots_app.command("eat")
def pots_eat(
    ref: str = typer.Argument(..., help="Topf-ID oder Name"),
    fraction: str = typer.Argument(..., help="Anteil: 0.25 · 1/4 · 25% · ¼ (0 = entfernen)"),
    day: str = typer.Option(None, "--day", "--tag", help="YYYY-MM-DD (Default: heute)"),
    uid: Optional[str] = typer.Option(None, "--uid"),
):
    """Anteil für einen Tag loggen (überschreibt den bisherigen Anteil des Tages)."""
    fs = get_fs()
    uid = _uid(uid)
    pot = _find_pot(_list_pots(fs, uid), ref)
    date = _norm_date(day)
    _eat_pot(fs, uid, pot, date, _parse_fraction(fraction))


@pots_app.command("again")
def pots_again(
    ref: Optional[str] = typer.Argument(None, help="Topf-ID oder Name (Default: zuletzt gekochter Topf)"),
    percent: float = typer.Option(100, "--percent", "-p", help="Menge in % des ursprünglichen Topfs (25–200)"),
    eat: str = typer.Option(None, "--eat", help="Heute gleich essen: 0.25 · 1/4 · 25% · alles"),
    day: str = typer.Option(None, "--day", "--tag", help="Kochtag YYYY-MM-DD (Default: heute)"),
    uid: Optional[str] = typer.Option(None, "--uid"),
):
    """Topf nochmal kochen (wie 'Nochmal kochen' im Töpfe-Tab) und optional gleich Anteil loggen.

    Beispiel: fuel pots again "Reis mit Eiern" --eat alles
    """
    if not 25 <= percent <= 200:
        raise typer.BadParameter("--percent muss zwischen 25 und 200 liegen")
    fs = get_fs()
    uid = _uid(uid)
    pots = _list_pots(fs, uid)
    if not pots:
        raise typer.BadParameter("Noch kein Topf zum Wiederholen vorhanden")
    src = _find_pot(pots, ref) if ref else pots[0]
    factor = percent / 100
    cooked_on = _norm_date(day)
    m = src.get("macros") or {}
    pct = round(percent)
    ing = src.get("ingredients") or ""
    pot = {
        "id": str(uuid.uuid4()),
        "name": src.get("name"),
        "ingredients": ing if (pct == 100 or not ing) else f"{ing}\n(Menge: {pct} % des ursprünglichen Topfs)",
        "cooked_on": cooked_on,
        "macros": {
            "kcal": _js_round(m.get("kcal") or 0, factor),
            "protein": _js_round(m.get("protein") or 0, factor, 1),
            "carbs": _js_round(m.get("carbs") or 0, factor, 1),
            "fat": _js_round(m.get("fat") or 0, factor, 1),
        },
        "days": {},
        "created_at": _now_iso(),
    }
    if src.get("micros"):
        pot["micros"] = {k: None if v is None else _js_round(v, factor, 6) for k, v in src["micros"].items()}
    if src.get("micros_meta"):
        pot["micros_meta"] = src["micros_meta"]
    if src.get("components"):
        pot["components"] = [
            {**c, **{k: _js_round(c[k], factor, 6) for k in ("amount_g", "kcal", "protein", "carbs", "fat") if c.get(k) is not None}}
            for c in src["components"]
        ]
    _save_pot(fs, uid, pot)
    console.print(f'[green]Nochmal gekocht[/green] {pot["name"]} ({pct} % · {pot["macros"]["kcal"]:g} kcal · {pot["id"][:8]}…)')
    if eat:
        _eat_pot(fs, uid, pot, cooked_on, _parse_fraction(eat))


@pots_app.command("zutaten")
def pots_zutaten(
    ref: str = typer.Argument(..., help="Topf-ID oder Name"),
    zutat: list[str] = typer.Option(..., "--zutat", "-z", help="id=Gramm (mehrfach); ersetzt die Zutatenliste"),
    uid: Optional[str] = typer.Option(None, "--uid"),
):
    """Topf aus Katalog-Zutaten neu berechnen (Makros+Mikros) und geloggte Tagesanteile nachziehen."""
    from .pot_zutaten import compute_pot, ingredients_text, load_catalog, parse_zutat
    fs = get_fs()
    uid = _uid(uid)
    pot = _find_pot(_list_pots(fs, uid), ref)
    try:
        specs = [parse_zutat(z) for z in zutat]
        catalog = load_catalog(fs)
        computed = compute_pot(specs, catalog)
    except (ValueError, KeyError) as e:
        raise typer.BadParameter(str(e.args[0]))
    old = (pot.get("macros") or {}).get("kcal")
    pot = {**pot, **computed, "ingredients": ingredients_text(specs, catalog)}
    _save_pot(fs, uid, pot)
    console.print(f'[green]Topf neu berechnet[/green] {pot["name"]}: {old} → {pot["macros"]["kcal"]} kcal · {len(pot["micros"])} Mikros')
    for date, entry in sorted((pot.get("days") or {}).items()):
        _eat_pot(fs, uid, pot, date, entry.get("fraction") or 0)


@pots_app.command("rm")
def pots_rm(
    ref: str = typer.Argument(..., help="Topf-ID oder Name"),
    uid: Optional[str] = typer.Option(None, "--uid"),
):
    """Topf löschen (bereits geloggte Mahlzeiten bleiben im Log)."""
    fs = get_fs()
    uid = _uid(uid)
    pots = _list_pots(fs, uid)
    pot = _find_pot(pots, ref)
    _pots_col(fs, uid).document(pot["id"]).delete()
    console.print(f'[yellow]Topf gelöscht:[/yellow] {pot.get("name")}')


# ── Küche ─────────────────────────────────────────────────────────────────────

CATEGORIES = {
    "obst_gemuese": "Obst & Gemüse", "milch_eier": "Milch, Käse & Eier",
    "fleisch_fisch": "Fleisch, Wurst & Fisch", "getreide": "Reis, Nudeln & Brot",
    "konserven": "Konserven & Vorrat", "tiefkuehl": "Tiefkühl",
    "gewuerze": "Öle, Gewürze & Soßen", "snacks": "Snacks & Süßes",
    "getraenke": "Getränke", "sonstiges": "Sonstiges",
}
UNIT_MAP = {
    "g": ("g", 1), "gr": ("g", 1), "gramm": ("g", 1), "dag": ("g", 10),
    "kg": ("g", 1000), "kilo": ("g", 1000), "kilogramm": ("g", 1000),
    "ml": ("ml", 1), "cl": ("ml", 10), "dl": ("ml", 100), "l": ("ml", 1000), "liter": ("ml", 1000),
    "stk": ("Stk", 1), "stück": ("Stk", 1), "stueck": ("Stk", 1), "st": ("Stk", 1), "x": ("Stk", 1),
    "pkg": ("Pkg", 1), "packung": ("Pkg", 1), "packungen": ("Pkg", 1),
}


def _normalize_category(value: str) -> str:
    v = (value or "").strip().lower()
    if v in CATEGORIES:
        return v
    for key, label in CATEGORIES.items():
        if label.lower() == v:
            return key
    return "sonstiges"


def _to_base_unit(qty: float, unit: str) -> tuple[float, str]:
    base, factor = UNIT_MAP.get((unit or "").strip().lower().rstrip("."), ("Stk", 1))
    amount = qty if qty and qty > 0 else 1
    return round(amount * factor * 100) / 100, base


def _display_name(value: str) -> str:
    t = " ".join((value or "").split())
    return (t[0].upper() + t[1:]) if t else ""


def _norm_name(value: str) -> str:
    return " ".join((value or "").lower().split())


def _format_qty(qty: float, unit: str) -> str:
    q = round(qty or 0, 2)
    if unit == "g" and q >= 1000:
        return f"{round(q / 1000, 2):g} kg"
    if unit == "ml" and q >= 1000:
        return f"{round(q / 1000, 2):g} l"
    return f"{q:g} {unit}"


def _list_col(fs, uid, kind: str) -> list[dict]:
    snap = fs.collection("users").document(uid).collection(kind).stream()
    items = [{**d.to_dict(), "id": d.id} for d in snap]
    items = [i for i in items if not i.get("owner_uid") or i["owner_uid"] == uid]
    items.sort(key=lambda i: (i.get("done") or False, (i.get("created_at") or "")), reverse=False)
    return items


def _find_item(items: list[dict], ref: str) -> dict:
    if not ref:
        raise typer.BadParameter("Referenz fehlt (ID oder Name)")
    for i in items:
        if i["id"] == ref:
            return i
    hits = [i for i in items if ref.lower() in (i.get("name") or "").lower()]
    if len(hits) == 1:
        return hits[0]
    if not hits:
        raise typer.BadParameter(f"Nichts gefunden für {ref!r}")
    raise typer.BadParameter("Name nicht eindeutig: " + ", ".join(i["name"] for i in hits))


def _save_items(fs, uid, kind: str, items: list[dict]) -> None:
    for item in items:
        payload = {k: v for k, v in item.items() if v is not None}
        payload["owner_uid"] = uid
        payload["updated_at"] = _now_iso()
        fs.collection("users").document(uid).collection(kind).document(item["id"]).set(payload)


pantry_app = typer.Typer(help="Vorrat (fuel_pantry).")
shopping_app = typer.Typer(help="Einkaufszettel (fuel_shopping).")
kitchen_app.add_typer(pantry_app, name="pantry")
kitchen_app.add_typer(shopping_app, name="shopping")


@pantry_app.command("list")
def pantry_list(uid: Optional[str] = typer.Option(None, "--uid")):
    """Vorratsposten je Kategorie."""
    fs = get_fs()
    uid = _uid(uid)
    items = _list_col(fs, uid, "fuel_pantry")
    if not items:
        console.print("[dim]Vorrat leer.[/dim]")
        return
    table = Table(title=f"Vorrat · {uid}")
    for col in ("Name", "Menge", "Kategorie", "Gekauft", "Läuft ab"):
        table.add_column(col)
    for i in sorted(items, key=lambda x: x.get("category") or ""):
        table.add_row(
            i.get("name") or "?", _format_qty(i.get("qty") or 0, i.get("unit") or "Stk"),
            CATEGORIES.get(i.get("category") or "", "Sonstiges"),
            i.get("bought_on") or "—", i.get("expires_on") or "—",
        )
    console.print(table)


@pantry_app.command("add")
def pantry_add(
    name: str = typer.Argument(..., help="Lebensmittel"),
    qty: float = typer.Argument(..., help="Menge"),
    unit: str = typer.Argument("Stk", help="g · kg · ml · l · Stk · Pkg"),
    category: str = typer.Option("sonstiges", "--category", "-c", help="Kategorie (Key oder Label)"),
    expires_on: str = typer.Option("", "--expires-on", help="MHD YYYY-MM-DD"),
    store: str = typer.Option("", "--store", help="Geschäft"),
    uid: Optional[str] = typer.Option(None, "--uid"),
):
    """Vorratsposten anlegen; gleicher Name + Einheit wird aufaddiert."""
    fs = get_fs()
    uid = _uid(uid)
    qty_base, unit_base = _to_base_unit(qty, unit)
    items = _list_col(fs, uid, "fuel_pantry")
    target = next(
        (i for i in items if (i.get("qty") or 0) > 0 and _norm_name(i.get("name") or "") == _norm_name(name) and i.get("unit") == unit_base),
        None,
    )
    if target:
        target["qty"] = round((target.get("qty") or 0) + qty_base, 2)
        target["updated_at"] = _now_iso()
        _save_items(fs, uid, "fuel_pantry", [target])
        console.print(f'[green]Aufgefüllt:[/green] {target["name"]} → {_format_qty(target["qty"], unit_base)}')
        return
    item = {
        "id": str(uuid.uuid4()),
        "name": _display_name(name),
        "category": _normalize_category(category),
        "qty": qty_base,
        "unit": unit_base,
        "bought_on": _today(),
        "source": "cli",
        "created_at": _now_iso(),
        "updated_at": _now_iso(),
    }
    if expires_on:
        item["expires_on"] = _norm_date(expires_on)
    if store:
        item["store"] = store
    _save_items(fs, uid, "fuel_pantry", [item])
    console.print(f'[green]Vorrat angelegt:[/green] {item["name"]} · {_format_qty(qty_base, unit_base)} ({CATEGORIES[item["category"]]})')


@pantry_app.command("rm")
def pantry_rm(ref: str, uid: Optional[str] = typer.Option(None, "--uid")):
    """Vorratsposten löschen."""
    fs = get_fs()
    uid = _uid(uid)
    item = _find_item(_list_col(fs, uid, "fuel_pantry"), ref)
    fs.collection("users").document(uid).collection("fuel_pantry").document(item["id"]).delete()
    console.print(f'[yellow]Vorrat gelöscht:[/yellow] {item.get("name")}')


@shopping_app.command("list")
def shopping_list(uid: Optional[str] = typer.Option(None, "--uid")):
    """Offene Zettel-Posten."""
    fs = get_fs()
    uid = _uid(uid)
    items = [i for i in _list_col(fs, uid, "fuel_shopping") if not i.get("done")]
    if not items:
        console.print("[dim]Einkaufszettel leer.[/dim]")
        return
    table = Table(title=f"Einkaufszettel · {uid}")
    for col in ("Name", "Menge", "Kategorie"):
        table.add_column(col)
    for i in items:
        table.add_row(i.get("name") or "?", i.get("qty_text") or "—", CATEGORIES.get(i.get("category") or "", "Sonstiges"))
    console.print(table)


@shopping_app.command("add")
def shopping_add(
    name: str = typer.Argument(..., help="Was kaufen?"),
    qty_text: str = typer.Option("", "--qty", help="Mengentext, z. B. '2 Pkg'"),
    category: str = typer.Option("sonstiges", "--category", "-c"),
    uid: Optional[str] = typer.Option(None, "--uid"),
):
    """Posten auf den Einkaufszettel."""
    fs = get_fs()
    uid = _uid(uid)
    open_names = {_norm_name(i.get("name") or "") for i in _list_col(fs, uid, "fuel_shopping") if not i.get("done")}
    if _norm_name(name) in open_names:
        console.print(f'[dim]Steht schon offen auf dem Zettel:[/dim] {name}')
        return
    item = {
        "id": str(uuid.uuid4()),
        "name": _display_name(name),
        "done": False,
        "source": "cli",
        "created_at": _now_iso(),
        "updated_at": _now_iso(),
        "category": _normalize_category(category),
    }
    if qty_text:
        item["qty_text"] = qty_text
    _save_items(fs, uid, "fuel_shopping", [item])
    console.print(f'[green]Auf den Zettel:[/green] {item["name"]}')


@shopping_app.command("done")
def shopping_done(ref: str, uid: Optional[str] = typer.Option(None, "--uid")):
    """Posten abhaken (gekauft)."""
    fs = get_fs()
    uid = _uid(uid)
    item = _find_item(_list_col(fs, uid, "fuel_shopping"), ref)
    item["done"] = True
    item["done_at"] = _now_iso()
    _save_items(fs, uid, "fuel_shopping", [item])
    console.print(f'[green]Abgehakt:[/green] {item.get("name")}')


@shopping_app.command("rm")
def shopping_rm(ref: str, uid: Optional[str] = typer.Option(None, "--uid")):
    """Posten vom Zettel löschen."""
    fs = get_fs()
    uid = _uid(uid)
    item = _find_item(_list_col(fs, uid, "fuel_shopping"), ref)
    fs.collection("users").document(uid).collection("fuel_shopping").document(item["id"]).delete()
    console.print(f'[yellow]Gelöscht:[/yellow] {item.get("name")}')
