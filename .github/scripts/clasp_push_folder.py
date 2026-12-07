#!/usr/bin/env python3
"""Einen gas-* Ordner per clasp push schieben, oder sauber überspringen.

Leere scriptId oder fehlendes Secret: ::warning::, Ergebnis „nicht eingerichtet“,
Exit 0. Kein clasp create, kein clasp deploy, keine Script Properties.
Das Secret wird nur nach ~/.clasprc.json geschrieben und nie ausgegeben.
"""

from __future__ import annotations

import json
import os
import re
import shlex
import stat
import subprocess
import sys
from pathlib import Path

FOLDER_RE = re.compile(r"^gas-[A-Za-z0-9._-]+$")
PLACEHOLDERS = {"", "HIER_DIE_SCRIPT_ID_EINTRAGEN"}
ACCOUNTS = {
    "nimmsel23": "CLASPRC_NIMMSEL23",
    "nimmdaniel": "CLASPRC_NIMMDANIEL",
}


def repo_root() -> Path:
    override = os.environ.get("CLASP_REPO_ROOT", "").strip()
    if override:
        return Path(override)
    out = subprocess.check_output(
        ["git", "rev-parse", "--show-toplevel"], text=True
    ).strip()
    return Path(out)


def real_script_id(value: object) -> str:
    if not isinstance(value, str):
        return ""
    text = value.strip()
    if text in PLACEHOLDERS:
        return ""
    return text


def load_json(path: Path) -> dict | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    if isinstance(data, dict):
        return data
    return None


def resolve(folder: Path) -> tuple[str, str, str]:
    """Return (account, script_id, skip_reason). skip_reason empty means push."""
    manifest_path = folder / "clasp-deploy.json"
    if not manifest_path.is_file():
        return "", "", "clasp-deploy.json fehlt"
    manifest = load_json(manifest_path)
    if manifest is None:
        return "", "", "clasp-deploy.json ist kein JSON-Objekt"
    account = str(manifest.get("account") or "").strip()
    script_id = real_script_id(manifest.get("scriptId"))
    if not script_id:
        committed = load_json(folder / ".clasp.json")
        if committed:
            script_id = real_script_id(committed.get("scriptId"))
    if account not in ACCOUNTS:
        shown = account or "leer"
        return account, script_id, f"Konto '{shown}' ist nicht nimmsel23 oder nimmdaniel"
    if not script_id:
        return account, "", "scriptId leer"
    secret = os.environ.get(ACCOUNTS[account], "")
    if secret.strip() == "":
        return account, script_id, f"Secret {ACCOUNTS[account]} fehlt"
    return account, script_id, ""


def clasp_config(folder: Path, script_id: str) -> dict:
    merged: dict = {}
    for name in (".clasp.json.example", ".clasp.json"):
        data = load_json(folder / name)
        if data:
            merged.update(data)
    merged["scriptId"] = script_id
    merged["rootDir"] = "."
    return merged


def write_summary(folder: str, account: str, result: str) -> None:
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if not summary:
        return
    shown = account or "—"
    text = (
        f"### Clasp push `{folder}`\n\n"
        "| Ordner | Konto | Ergebnis |\n"
        "| --- | --- | --- |\n"
        f"| `{folder}` | {shown} | {result} |\n"
    )
    with open(summary, "a", encoding="utf-8") as handle:
        handle.write(text)


def write_clasprc(secret: str) -> None:
    path = Path.home() / ".clasprc.json"
    flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC
    fd = os.open(path, flags, 0o600)
    try:
        payload = secret if secret.endswith("\n") else secret + "\n"
        os.write(fd, payload.encode("utf-8"))
    finally:
        os.close(fd)
    path.chmod(stat.S_IRUSR | stat.S_IWUSR)


def push_command() -> list[str]:
    override = os.environ.get("CLASP_PUSH_COMMAND", "").strip()
    if override:
        return shlex.split(override)
    return ["npx", "--yes", "@google/clasp@latest", "push", "--force"]


def main() -> int:
    root = repo_root()
    folder_name = os.environ.get("FOLDER", "").strip()
    account = "—"
    result = "fehlgeschlagen"
    try:
        if not FOLDER_RE.fullmatch(folder_name) or not (root / folder_name).is_dir():
            result = "nicht eingerichtet"
            print(f"::warning::{folder_name or '(leer)'}: nicht eingerichtet (kein gas-* Ordner).")
            return 0
        folder = root / folder_name
        account, script_id, reason = resolve(folder)
        if reason:
            result = "nicht eingerichtet"
            print(f"::warning title=clasp::{folder_name}: nicht eingerichtet ({reason}).")
            return 0
        secret = os.environ[ACCOUNTS[account]]
        write_clasprc(secret)
        config = clasp_config(folder, script_id)
        (folder / ".clasp.json").write_text(
            json.dumps(config, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        subprocess.run(push_command(), cwd=folder, check=True)
        result = "gepusht"
        return 0
    except subprocess.CalledProcessError:
        result = "fehlgeschlagen"
        print(f"::error::{folder_name}: clasp push ist fehlgeschlagen.", file=sys.stderr)
        return 1
    finally:
        write_summary(folder_name or "—", account, result)


if __name__ == "__main__":
    sys.exit(main())
