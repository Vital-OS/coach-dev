"""Authenticated cloud data for the Zentrale, using live upstream APIs."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from fastapi import HTTPException

from coach_eingang import _models
from coach_zentrale_github import VOS_REPOSITORY, open_records
from coach_zentrale_linear import _linear

_LINEAR_OPEN = """
query {
  issues(first: 50, orderBy: updatedAt, filter: {
    team: { key: { eq: "ELD" } },
    state: { type: { nin: ["completed", "canceled", "duplicate"] } }
  }) {
    nodes { identifier title url priority updatedAt state { name } }
    pageInfo { hasNextPage }
  }
}
"""


def _linear_items():
    connection = _linear(_LINEAR_OPEN)["issues"]
    rows = [
        {
            "quelle": "Linear", "id": issue["identifier"], "titel": issue["title"],
            "url": issue["url"], "stand": (issue.get("state") or {}).get("name") or "offen",
            "wann": issue["updatedAt"], "rang": issue.get("priority") or 9,
        }
        for issue in connection["nodes"]
    ]
    rows.sort(key=lambda item: (item["rang"], item["id"]))
    return rows, connection["pageInfo"]["hasNextPage"]


def _github_items():
    rows, has_next = open_records()
    return [
        {
            "quelle": "GitHub PR" if "pull_request" in row else "GitHub Issue",
            "id": f"{VOS_REPOSITORY}#{row['number']}", "titel": row["title"],
            "url": row["html_url"], "stand": "offen", "wann": row["updated_at"], "rang": 5,
        }
        for row in rows
    ], has_next


def _source(load):
    try:
        items, has_next = load()
        return items, has_next, None
    except HTTPException as error:
        return [], False, error.detail
    except (KeyError, TypeError, ValueError):
        return [], False, "Unerwartetes Datenformat der Quelle."


def read_eingang() -> dict:
    with ThreadPoolExecutor(max_workers=2) as pool:
        linear_call = pool.submit(_source, _linear_items)
        github_call = pool.submit(_source, _github_items)
        linear, linear_partial, linear_error = linear_call.result()
        github, github_partial, github_error = github_call.result()
    errors = [
        f"{source}: {error}"
        for source, error in (("Linear", linear_error), ("GitHub", github_error))
        if error
    ]
    if linear_partial:
        errors.append("Linear: Weitere offene Vorgänge vorhanden.")
    if github_partial:
        errors.append("GitHub: Weitere offene Vorgänge vorhanden.")
    timestamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    payload = {
        "geholt": timestamp,
        "eintraege": linear + github,
        "fehler": errors,
        "linear_offen": None if linear_error or linear_partial else len(linear),
        "github_issues_offen": None if github_error or github_partial else sum(
            item["quelle"] == "GitHub Issue" for item in github
        ),
        "github_prs_offen": None if github_error or github_partial else sum(
            item["quelle"] == "GitHub PR" for item in github
        ),
    }
    return {"geholt": timestamp, "fehler": errors, "seiten": _models(payload)}
