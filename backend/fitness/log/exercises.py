"""Map performed movements to Fitness catalog records before persistence."""
from __future__ import annotations

from fitness.catalog.core.resolver import find_by_id, resolve_query
from fitness.catalog_runtime.index import get_records


def logged_exercise(query: str, records=None, *, by_id: bool = False) -> dict:
    query = query.strip()
    if not query:
        raise ValueError("Übungsname oder Katalog-ID fehlt.")
    records = get_records() if records is None else records
    record = find_by_id(query, records)
    if record is None and not by_id:
        # Workout lists often use English plurals while catalog names are singular.
        singular = query[:-1] if query.lower().endswith("s") else query
        for term in dict.fromkeys((query, singular)):
            match = resolve_query(term, records)
            if match.matched and match.source != "fuzzy":
                record = find_by_id(match.canonical_id, records)
                break
    if record is None:
        raise ValueError(f"Keine eindeutige Katalogzuordnung für {query!r}. Bitte Katalog-ID angeben.")
    return {
        "id": record.exercise_id,
        "name": record.display_name,
        "equipment": list(record.equipment or []),
        "primaryMuscles": list(record.primary_muscles or []),
        "secondaryMuscles": list(record.secondary_muscles or []),
        "stabilizers": list(record.stabilizers or []),
    }
