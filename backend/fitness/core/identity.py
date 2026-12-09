"""Select the active Fitness account for CLI operations."""
import os
from pathlib import Path

import typer


def resolve_uid(explicit: str | None = None) -> str:
    """--uid > FITNESS_UID > ~/.aos/users/.active-uid. Kein stiller Hardcode-Fallback."""
    candidates = [explicit, os.environ.get("FITNESS_UID")]
    uid_file = Path.home() / ".aos" / "users" / ".active-uid"
    for c in candidates:
        if c and c.strip() and c.strip() != "default":
            return c.strip()
    if uid_file.is_file():
        uid = uid_file.read_text().strip()
        if uid and uid != "default":
            return uid
    raise typer.BadParameter("keine UID: --uid angeben oder FITNESS_UID setzen")


def client_account(uid: str | None, client: str | None) -> str:
    if client is None:
        return resolve_uid(uid)
    if uid is not None:
        raise typer.BadParameter("--client und --uid können nur einzeln verwendet werden.")
    from fitness.data import load_client_registry

    matches = {meta["uid"] for meta in load_client_registry().values() if meta["slug"] == client}
    if len(matches) != 1:
        raise typer.BadParameter(f"Keine eindeutige Firebase-Zuordnung für {client!r}.", param_hint="--client")
    return matches.pop()


def account_label(uid: str) -> str:
    from fitness.data import load_client_registry

    return load_client_registry().get(uid, {}).get("slug") or uid
