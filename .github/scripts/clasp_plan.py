#!/usr/bin/env python3
"""Welche gas-* Ordner ein Clasp-Lauf schieben soll.

stdout ist nur die Ordnerliste, wenn GITHUB_OUTPUT fehlt (lokaler Test).
In Actions schreibt das Skript steps.plan.outputs.matrix und ::warning::.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path

FOLDER_RE = re.compile(r"^gas-[A-Za-z0-9._-]+$")
ZERO = "0" * 40


def repo_root() -> Path:
    override = os.environ.get("CLASP_REPO_ROOT", "").strip()
    if override:
        return Path(override)
    out = subprocess.check_output(
        ["git", "rev-parse", "--show-toplevel"], text=True
    ).strip()
    return Path(out)


def existing_folders(root: Path) -> list[str]:
    names = [
        path.name
        for path in root.iterdir()
        if path.is_dir() and FOLDER_RE.fullmatch(path.name)
    ]
    return sorted(names)


def warn(message: str, warnings: list[str]) -> None:
    warnings.append(message)
    print(f"::warning::{message}")


def folders_for_dispatch(root: Path, folder_input: str, warnings: list[str]) -> list[str]:
    chosen = (folder_input or "all").strip()
    if chosen == "" or chosen == "all":
        return existing_folders(root)
    if not FOLDER_RE.fullmatch(chosen) or not (root / chosen).is_dir():
        warn(
            f"Ordner '{chosen}' ist kein vorhandener gas-* Ordner. Nichts zu tun.",
            warnings,
        )
        return []
    return [chosen]


def commit_exists(sha: str) -> bool:
    result = subprocess.run(
        ["git", "cat-file", "-e", f"{sha}^{{commit}}"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=False,
    )
    return result.returncode == 0


def folders_for_push(root: Path, before: str, sha: str, warnings: list[str]) -> list[str]:
    base = (before or "").strip()
    if base == "" or base == ZERO or not commit_exists(base):
        if base and base != ZERO:
            warn(
                f"Push-Basis {base} ist nicht im Clone. Vergleiche mit {sha}^.",
                warnings,
            )
        base = f"{sha}^"
        if not commit_exists(sha):
            warn(f"Commit {sha} ist nicht im Clone. Nichts zu tun.", warnings)
            return []
    try:
        diff = subprocess.check_output(
            ["git", "diff", "--name-only", base, sha], text=True
        )
    except subprocess.CalledProcessError:
        warn(f"git diff {base} {sha} ist fehlgeschlagen. Nichts zu tun.", warnings)
        return []
    found: set[str] = set()
    for line in diff.splitlines():
        parts = line.split("/")
        if len(parts) < 2:
            continue
        name = parts[0]
        if not FOLDER_RE.fullmatch(name):
            continue
        if (root / name).is_dir():
            found.add(name)
        else:
            warn(
                f"{name} ist im Push geändert, aber der Ordner ist weg. Übersprungen.",
                warnings,
            )
    return sorted(found)


def select_folders(root: Path | None = None) -> tuple[list[str], list[str]]:
    root = root or repo_root()
    warnings: list[str] = []
    event = os.environ.get("EVENT_NAME", "")
    if event == "workflow_dispatch":
        folders = folders_for_dispatch(
            root, os.environ.get("FOLDER_INPUT", "all"), warnings
        )
    else:
        folders = folders_for_push(
            root,
            os.environ.get("BEFORE_SHA", ""),
            os.environ.get("SHA", "HEAD"),
            warnings,
        )
    return folders, warnings


def write_outputs(folders: list[str], warnings: list[str]) -> None:
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        shown = ", ".join(f"`{name}`" for name in folders) if folders else "keine"
        text = "### Clasp-Plan\n\nOrdner: " + shown + "\n"
        if warnings:
            text += "\n".join(f"- {item}" for item in warnings) + "\n"
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write(text)
    payload = json.dumps(folders, separators=(",", ":"))
    output = os.environ.get("GITHUB_OUTPUT")
    if output:
        with open(output, "a", encoding="utf-8") as handle:
            handle.write(f"matrix<<EOF\n{payload}\nEOF\n")
    else:
        print(payload)


def main() -> int:
    os.chdir(repo_root())
    folders, warnings = select_folders()
    write_outputs(folders, warnings)
    return 0


if __name__ == "__main__":
    sys.exit(main())
