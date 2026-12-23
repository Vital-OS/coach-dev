"""GitHub-Schreiben für die Zentrale.

Schreiben läuft über das angemeldete gh-Konto nimmdaniel. Das hat
Schreibrecht auf dem privaten nimmsel23/vos. Der GITHUB_TOKEN in der
Dienstumgebung ist ein anderes Konto und sieht dieses Repo nicht.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
from typing import Any, Callable

from fastapi import HTTPException
from pydantic import BaseModel, Field

REPO = "nimmsel23/vos"
ACCOUNT = "nimmdaniel"


class GitHubWrite(BaseModel):
    action: str = Field(pattern=r"^(list|comment|state|create)$")
    number: int | None = None
    title: str = ""
    body: str = ""
    state: str | None = None
Runner = Callable[[list[str], str | None], str]


def _account_env(binary: str) -> dict[str, str]:
    """nimmdaniel aus gh hosts.yml, nicht den Token der Dienstumgebung."""
    env = os.environ.copy()
    env.pop("GITHUB_TOKEN", None)
    env.pop("GH_TOKEN", None)
    try:
        login = subprocess.run(
            [binary, "auth", "token", "--user", ACCOUNT],
            capture_output=True, text=True, env=env, timeout=15,
        )
    except subprocess.TimeoutExpired as exc:
        raise HTTPException(504, "gh-Login antwortet nicht.") from exc
    token = login.stdout.strip()
    if login.returncode != 0 or not token:
        raise HTTPException(503, "gh-Login nimmdaniel fehlt.")
    env["GH_TOKEN"] = token
    return env


def gh_runner(args: list[str], payload: str | None = None) -> str:
    binary = shutil.which("gh")
    if not binary:
        raise HTTPException(503, "gh ist auf diesem Rechner nicht verfügbar.")
    try:
        proc = subprocess.run(
            [binary, *args],
            input=payload,
            capture_output=True,
            text=True,
            env=_account_env(binary),
            timeout=60,
        )
    except subprocess.TimeoutExpired as exc:
        raise HTTPException(504, "GitHub antwortet nicht.") from exc
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "GitHub hat abgelehnt.").strip()[:400]
        raise HTTPException(502, detail)
    return proc.stdout


def _issue_number(number: int | None) -> int:
    if not isinstance(number, int) or isinstance(number, bool) or number < 1 or number > 10_000_000:
        raise HTTPException(422, "Issue-Nummer fehlt.")
    return number


def _text(value: str, label: str, limit: int) -> str:
    text = value.strip()
    if not text or len(text) > limit:
        raise HTTPException(422, f"{label} fehlt oder ist zu lang.")
    return text


def apply(runner: Runner, action: str, *, number: int | None = None, title: str = "", body: str = "", state: str | None = None) -> dict[str, Any]:
    if action == "list":
        raw = runner(
            ["issue", "list", "--repo", REPO, "--state", "open", "--limit", "100",
             "--json", "number,title,state,labels,assignees,url,updatedAt"],
            None,
        )
        rows = json.loads(raw or "[]")
        if not isinstance(rows, list):
            raise HTTPException(502, "GitHub-Liste ist unlesbar.")
        issues = []
        for row in rows:
            if not isinstance(row, dict) or not isinstance(row.get("number"), int):
                continue
            labels = row.get("labels") or []
            assignees = row.get("assignees") or []
            login = assignees[0].get("login") if assignees and isinstance(assignees[0], dict) else None
            issues.append({
                "number": row["number"],
                "title": str(row.get("title") or ""),
                "state": str(row.get("state") or "open").lower(),
                "labels": [{"name": item.get("name") if isinstance(item, dict) else str(item)} for item in labels],
                "assignee": {"login": login} if login else None,
                "html_url": str(row.get("url") or ""),
                "updated_at": str(row.get("updatedAt") or ""),
            })
        return {"ok": True, "repo": REPO, "issues": issues}

    if action == "comment":
        issue = _issue_number(number)
        text = _text(body, "Kommentar", 10_000)
        raw = runner(
            ["api", "--method", "POST", f"repos/{REPO}/issues/{issue}/comments", "--input", "-"],
            json.dumps({"body": text}),
        )
    elif action == "state":
        issue = _issue_number(number)
        if state not in {"open", "closed"}:
            raise HTTPException(422, "Status ist open oder closed.")
        raw = runner(
            ["api", "--method", "PATCH", f"repos/{REPO}/issues/{issue}", "--input", "-"],
            json.dumps({"state": state}),
        )
    elif action == "create":
        heading = _text(title, "Titel", 200)
        text = _text(body, "Text", 10_000)
        raw = runner(
            ["api", "--method", "POST", f"repos/{REPO}/issues", "--input", "-"],
            json.dumps({"title": heading, "body": text}),
        )
    else:
        raise HTTPException(422, "Unbekannte Aktion.")

    created = json.loads(raw or "{}")
    if not isinstance(created, dict):
        created = {}
    return {
        "ok": True,
        "repo": REPO,
        "number": created.get("number") or number,
        "url": created.get("html_url") or "",
    }
