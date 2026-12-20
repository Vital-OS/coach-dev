"""Topf aus Zutaten berechnen: Σ(Gramm × Wert pro 100 g) aus dem Zutaten-Katalog.

Katalog = catalogs/nutrition/ingredients/*.json (fuel-dev) bzw. Firestore
`knowledge/ingredients/items/{id}` (siehe `fuel ingredient sync`). Makros UND Mikros
entstehen im selben Schritt; unbekannte Mikros bleiben unbekannt (nie 0), damit
„nicht erfasst" und „ist 0" unterscheidbar bleiben. Jede Komponente trägt ihr
`per_100g`-Profil mit, damit die PWA den Topf später ohne Katalog neu rechnen kann.
Doku: fuel-dev docs/ZUTATEN-DB-TEST.md, Issues fuel-dev#106 / coach-dev#263.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path

from .paths import REPO_DIR

INGREDIENTS_DIR = REPO_DIR / "catalogs" / "nutrition" / "ingredients"
FIRESTORE_PATH = ("knowledge", "ingredients", "items")
MACRO_KEYS = ("kcal", "protein", "carbs", "fat")


def _r(v: float, n: int = 2) -> float:
    return round(v + 0.0, n)


def load_local_catalog(directory: Path | None = None) -> dict[str, dict]:
    d = directory or INGREDIENTS_DIR
    out: dict[str, dict] = {}
    for f in sorted(d.glob("*.json")):
        item = json.loads(f.read_text(encoding="utf-8"))
        if item.get("id"):
            out[item["id"]] = item
    return out


def load_catalog(fs=None, directory: Path | None = None) -> dict[str, dict]:
    """Lokale Dateien haben Vorrang, Firestore füllt fehlende Zutaten auf."""
    cat = load_local_catalog(directory)
    if fs is not None:
        try:
            for doc in fs.collection(FIRESTORE_PATH[0]).document(FIRESTORE_PATH[1]).collection(FIRESTORE_PATH[2]).stream():
                cat.setdefault(doc.id, doc.to_dict() or {})
        except Exception:  # Offline → lokaler Katalog reicht
            pass
    return cat


def parse_zutat(spec: str) -> tuple[str, float]:
    """'clever_parboiled_reis_roh=500' | 'freiland_ei_m_roh=5x50' | '...=250g' → (id, Gramm)."""
    if "=" not in spec:
        raise ValueError(f"Zutat '{spec}': erwartet id=Gramm (z. B. basmati_reis_roh=500)")
    ident, amount = spec.split("=", 1)
    m = re.fullmatch(r"\s*(?:(\d+(?:[.,]\d+)?)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*g?\s*", amount)
    if not m:
        raise ValueError(f"Menge '{amount}' nicht lesbar (500, 250g oder 5x50)")
    count = float(m.group(1).replace(",", ".")) if m.group(1) else 1.0
    grams = count * float(m.group(2).replace(",", "."))
    if grams <= 0:
        raise ValueError(f"Menge für '{ident}' muss > 0 sein")
    return ident.strip(), grams


def per_100g(item: dict) -> dict:
    """Katalogeintrag → flaches Profil pro 100 g (Makros + Mikros, fiber → fiber_g)."""
    macros = item.get("macros") or {}
    prof: dict = {k: macros.get(k) for k in MACRO_KEYS}
    micros = dict(item.get("micros") or {})
    if macros.get("fiber") is not None and "fiber_g" not in micros:
        micros["fiber_g"] = macros["fiber"]
    prof.update({k: v for k, v in micros.items() if v is not None})
    return prof


def compute_pot(zutaten: list[tuple[str, float]], catalog: dict[str, dict]) -> dict:
    """→ {macros, micros, micros_meta, components} für den GANZEN Topf."""
    totals: dict[str, float] = {}
    comps = []
    for ident, grams in zutaten:
        item = catalog.get(ident)
        if not item:
            raise KeyError(f"Zutat '{ident}' nicht im Katalog (fuel ingredient add / sync)")
        prof = per_100g(item)
        f = grams / 100.0
        for k, v in prof.items():
            totals[k] = totals.get(k, 0.0) + v * f
        comps.append({
            "name": item.get("name") or ident,
            "ingredient_id": ident,
            "qty_text": f"{grams:g} g",
            "amount_g": _r(grams, 1),
            **{k: _r((prof.get(k) or 0) * f, 1) for k in MACRO_KEYS},
            "per_100g": prof,
            "micros_source": item.get("source") or "catalog",
        })
    micros = {k: _r(v, 4) for k, v in totals.items() if k not in MACRO_KEYS}
    macros = {"kcal": round(totals.get("kcal", 0)), **{k: _r(totals.get(k, 0), 1) for k in ("protein", "carbs", "fat")}}
    meta = {
        "source": "ingredient_catalog",
        "method": "ingredients_sum",
        "reference_grams": _r(sum(g for _, g in zutaten), 1),
        "scaling_factor": 1,
        "resolved_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "ingredient_ids": [i for i, _ in zutaten],
    }
    return {"macros": macros, "micros": micros, "micros_meta": meta, "components": comps}


def ingredients_text(zutaten: list[tuple[str, float]], catalog: dict[str, dict]) -> str:
    return ", ".join(f"{g:g} g {catalog[i].get('name') or i}" for i, g in zutaten)
