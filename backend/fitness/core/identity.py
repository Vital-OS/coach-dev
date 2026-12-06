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
