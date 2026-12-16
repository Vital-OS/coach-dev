"""GitHub access for the authenticated Coach Zentrale routes."""

from __future__ import annotations

import json
import os
from typing import Literal
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

VOS_REPOSITORY = "nimmsel23/vos"
_API_BASE = f"https://api.github.com/repos/{VOS_REPOSITORY}"


class GithubAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["list", "create", "comment", "state"]
    number: int | None = Field(default=None, gt=0, strict=True)
    title: str = Field(default="", max_length=200)
    body: str = Field(default="", max_length=10_000)
    state: Literal["open", "closed"] | None = None


def _request(path: str, *, method: str = "GET", data: dict | None = None):
    token = os.environ.get("COACH_ZENTRALE_GITHUB_TOKEN", "").strip()
    if not token:
        raise HTTPException(503, "GitHub-Zugang für Coach ist nicht konfiguriert.")
    request = Request(
        _API_BASE + path,
        data=json.dumps(data).encode() if data is not None else None,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "VitalOS-Coach",
            "X-GitHub-Api-Version": "2022-11-28",
        },
    )
    try:
        with urlopen(request, timeout=10) as response:
            return json.load(response), 'rel="next"' in response.headers.get("Link", "")
    except HTTPError as exc:
        raise HTTPException(502, f"GitHub {VOS_REPOSITORY}: HTTP {exc.code}.") from exc
    except (URLError, OSError, ValueError) as exc:
        raise HTTPException(502, "GitHub ist gerade nicht erreichbar.") from exc


def open_records():
    """Return one bounded page of open issues and PRs, with an explicit truncation flag."""
    rows, truncated = _request("/issues?state=open&per_page=100")
    if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
        raise HTTPException(502, "GitHub hat keine gültige Vorgangsliste geliefert.")
    return rows, truncated


def _run_mutation(action: GithubAction) -> tuple[dict, int | None]:
    body = action.body.strip()
    if action.action == "create":
        title = action.title.strip()
        if not title or not body:
            raise HTTPException(422, "Titel und Beschreibung sind erforderlich.")
        value, _ = _request("/issues", method="POST", data={"title": title, "body": body})
        return value, value.get("number") if isinstance(value, dict) else None

    if action.number is None:
        raise HTTPException(422, "Issue-Nummer fehlt.")
    path = f"/issues/{action.number}"
    if action.action == "comment" and not body:
        raise HTTPException(422, "Kommentar fehlt.")
    if action.action == "state" and not action.state:
        raise HTTPException(422, "Zielstatus fehlt.")

    issue, _ = _request(path)
    if not isinstance(issue, dict) or issue.get("number") != action.number or "pull_request" in issue:
        raise HTTPException(422, "Die Aktion ist auf GitHub-Issues begrenzt.")
    if action.action == "comment":
        value, _ = _request(path + "/comments", method="POST", data={"body": body})
    else:
        value, _ = _request(path, method="PATCH", data={"state": action.state})
    return value, action.number


def run_action(action: GithubAction) -> dict:
    if action.action == "list":
        records, truncated = open_records()
        fields = ("number", "title", "state", "labels", "assignee", "html_url", "updated_at")
        issues = [{key: row.get(key) for key in fields} for row in records if "pull_request" not in row]
        return {"ok": True, "repo": VOS_REPOSITORY, "issues": issues, "truncated": truncated}

    value, number = _run_mutation(action)
    if not isinstance(value, dict) or number is None or not value.get("html_url"):
        raise HTTPException(502, "GitHub hat die Änderung nicht eindeutig bestätigt.")
    return {"ok": True, "repo": VOS_REPOSITORY, "number": number, "url": value["html_url"]}
