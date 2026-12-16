"""Linear operations used by the authenticated Zentrale routes on coach-api."""
from __future__ import annotations

import json
import urllib.error
import urllib.request
from datetime import datetime, timezone

from fastapi import HTTPException

ISSUE_FIELDS = """id identifier title description url priority dueDate updatedAt
  state { id name type } team { id name key } project { id name }"""
ALLOWED_UPDATE_FIELDS = {
    "title", "description", "stateId", "projectId", "assigneeId", "dueDate", "priority"
}


def _linear(query: str, variables: dict | None = None):
    from coach_workspace_stand import linear_key
    key = linear_key()
    if not key:
        raise HTTPException(503, "LINEAR_API_KEY ist für coach-api nicht konfiguriert.")
    request = urllib.request.Request(
        "https://api.linear.app/graphql",
        data=json.dumps({"query": query, "variables": variables or {}}).encode(),
        headers={"Authorization": key, "Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            payload = json.loads(response.read())
    except urllib.error.HTTPError as error:
        if error.code == 429:
            raise HTTPException(429, "Linear-Limit erreicht. Gleich erneut versuchen.") from error
        if error.code in (400, 401, 403):
            try:
                errors = json.load(error).get("errors", [])
                forbidden = any(entry.get("extensions", {}).get("code") == "FORBIDDEN" for entry in errors)
            except (OSError, ValueError, AttributeError):
                forbidden = False
            if forbidden or error.code in (401, 403):
                raise HTTPException(403, "Der Coach-Zugang hat bei Linear keine Berechtigung für diese Aktion.") from error
            raise HTTPException(502, "Linear hat die Anfrage abgelehnt.") from error
        raise HTTPException(502, "Linear ist gerade nicht erreichbar.") from error
    except (OSError, TimeoutError, ValueError) as error:
        raise HTTPException(502, "Linear ist gerade nicht erreichbar.") from error
    if payload.get("errors") or not payload.get("data"):
        raise HTTPException(502, "Linear hat die Anfrage abgelehnt.")
    return payload["data"]


def _valid_string(value, maximum, required=False):
    return isinstance(value, str) and len(value) <= maximum and (not required or bool(value.strip()))


def _valid_priority(value):
    return isinstance(value, int) and not isinstance(value, bool) and value in (0, 1, 2, 3, 4)


def read_workspace():
    data = _linear("query { teams(first: 50) { nodes { id name key states { nodes { id name type } } projects(first: 100) { nodes { id name state } } } } }")
    teams = [
        {
            "id": team["id"], "name": team["name"], "key": team["key"],
            "states": team.get("states", {}).get("nodes", []),
            "projects": team.get("projects", {}).get("nodes", []),
        }
        for team in data.get("teams", {}).get("nodes", [])
    ]
    issues, cursor = [], None
    for _ in range(5):
        data = _linear(
            f"query($after: String) {{ issues(first: 100, after: $after, orderBy: updatedAt) "
            f"{{ nodes {{ {ISSUE_FIELDS} }} pageInfo {{ hasNextPage endCursor }} }} }}",
            {"after": cursor},
        )
        connection = data.get("issues", {})
        issues.extend(connection.get("nodes", []))
        page = connection.get("pageInfo", {})
        if not page.get("hasNextPage"):
            break
        cursor = page.get("endCursor")
    return {"ok": True, "teams": teams, "issues": issues, "truncated": len(issues) >= 500}


def mutate(body):
    if not isinstance(body, dict) or len(json.dumps(body).encode()) > 16_384:
        raise HTTPException(413, "Eingabe ungültig oder zu groß.")
    operation = body.get("operation")
    value = body.get("input")
    if operation == "create":
        if not isinstance(value, dict) or not _valid_string(value.get("teamId"), 100, True) or not _valid_string(value.get("title"), 250, True):
            raise HTTPException(400, "Titel oder Team fehlt; Eingabe prüfen.")
        if any(not _valid_string(value.get(field), limit) for field, limit in (("description", 10_000), ("projectId", 100)) if field in value):
            raise HTTPException(400, "Ungültige Linear-Eingabe.")
        if "priority" in value and not _valid_priority(value["priority"]):
            raise HTTPException(400, "Ungültige Priorität.")
        create = {field: value[field] for field in ("teamId", "title", "description", "projectId", "priority") if field in value}
        data = _linear(
            f"mutation($input: IssueCreateInput!) {{ issueCreate(input: $input) {{ success issue {{ {ISSUE_FIELDS} }} }} }}",
            {"input": create},
        )
        result = data.get("issueCreate", {})
        if not result.get("success"):
            raise HTTPException(502, "Linear konnte den Vorgang nicht anlegen.")
        return {"ok": True, "issue": result.get("issue")}
    if operation == "update":
        issue_id = body.get("issueId")
        if not _valid_string(issue_id, 100, True) or not isinstance(value, dict) or not value or set(value) - ALLOWED_UPDATE_FIELDS:
            raise HTTPException(400, "Ungültige Änderung.")
        if ("title" in value and not _valid_string(value["title"], 250, True)) or ("description" in value and not _valid_string(value["description"], 10_000)):
            raise HTTPException(400, "Ungültige Änderung.")
        for field in ("stateId", "projectId", "assigneeId", "dueDate"):
            if field in value and not _valid_string(value[field], 100):
                raise HTTPException(400, "Ungültige Änderung.")
        if "priority" in value and not _valid_priority(value["priority"]):
            raise HTTPException(400, "Ungültige Priorität.")
        data = _linear(
            f"mutation($id: String!, $input: IssueUpdateInput!) {{ issueUpdate(id: $id, input: $input) {{ success issue {{ {ISSUE_FIELDS} }} }} }}",
            {"id": issue_id, "input": value},
        )
        result = data.get("issueUpdate", {})
        if not result.get("success"):
            raise HTTPException(502, "Linear konnte den Vorgang nicht ändern.")
        return {"ok": True, "issue": result.get("issue")}
    raise HTTPException(400, "Unbekannte Aktion.")


CPO_COACHING_PROJECT = "64b59afd-dc79-4241-ad7a-52925af17270"
CPO_APP_PROJECT = "6741d83c-ee3a-44d6-8453-5ec203d617ed"
CPO_TECHNICAL_ISSUES = {"ELD-13", "ELD-26", "ELD-17", "ELD-152"}
CPO_PRODUCT_ISSUES = {"ELD-82", "ELD-128", "ELD-166", "ELD-167", "ELD-171", "ELD-174"}
CPO_PRODUCT_LABELS = {"cpo", "pm", "produkt", "product", "discovery"}
ROLE_PROJECTS = {
    "cpo": (CPO_COACHING_PROJECT, CPO_APP_PROJECT),
    "cmo": (
        "2f7d3115-f1d8-4470-9a77-6285b9d4ab54",  # Content
        "d94cff0d-1b88-413a-81e9-77c022d80d19",  # Website & Recht
    ),
    "cso": ("14f6cd30-be66-48dc-84bf-e74a223220b0",),  # CSO / Sales
}
_ROLE_FILTER = """
team: {key: {eq: "ELD"}}, project: {id: {in: $projects}}
"""


def _eld_team():
    result = _linear(
        'query { teams(filter: {key: {eq: "ELD"}}) { nodes { id states { nodes { id name type } } } } }'
    )
    teams = result["teams"]["nodes"]
    if len(teams) != 1:
        raise HTTPException(502, "Linear-Team ELD fehlt oder ist nicht eindeutig.")
    return teams[0]


def _in_role_scope(role, issue):
    if role == "ceo":
        return True
    project_id = (issue.get("project") or {}).get("id")
    if project_id not in ROLE_PROJECTS[role]:
        return False
    if role != "cpo":
        return True
    identifier = issue["identifier"]
    if identifier in CPO_TECHNICAL_ISSUES:
        return False
    return (
        project_id == CPO_COACHING_PROJECT
        or identifier in CPO_PRODUCT_ISSUES
        or issue["title"].lower().startswith(("[cpo]", "[pm]"))
        or any(label["name"].lower() in CPO_PRODUCT_LABELS for label in issue["labels"]["nodes"])
    )


def read_role_workspace(role):
    team = _eld_team()
    after, issues = None, []
    fields = ISSUE_FIELDS
    page_size = 100
    if role == "cpo":
        page_size = 50
        fields += " assignee { name } labels(first: 50) { nodes { name } }"
    if role == "ceo":
        fields += " assignee { name }"
        declaration = "$after: String"
        issue_filter = 'team: {key: {eq: "ELD"}}'
        variables = {}
    else:
        declaration = "$after: String, $projects: [ID!]!"
        issue_filter = _ROLE_FILTER
        variables = {"projects": list(ROLE_PROJECTS[role])}
    query = (
        f"query({declaration}) {{ issues("
        f"first: {page_size}, after: $after, orderBy: updatedAt, filter: {{ {issue_filter} }}"
        f") {{ nodes {{ {fields} }} pageInfo {{ hasNextPage endCursor }} }} }}"
    )
    for _ in range(8):
        result = _linear(query, {**variables, "after": after})["issues"]
        issues.extend(item for item in result["nodes"] if _in_role_scope(role, item))
        page = result["pageInfo"]
        if not page["hasNextPage"]:
            break
        after = page["endCursor"]
        if not after:
            raise HTTPException(502, "Linear lieferte keinen Cursor für weitere Desk-Aufträge.")
    workspace = {
        "ok": True, "source": "linear", "role": role, "teamId": team["id"],
        "states": team["states"]["nodes"], "issues": issues, "truncated": page["hasNextPage"],
        "fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    if role == "ceo":
        projects = _linear(
            "query($id: String!) { team(id: $id) { projects(first: 100) { nodes { id name url } pageInfo { hasNextPage } } } }",
            {"id": team["id"]},
        )["team"]["projects"]
        workspace["projects"] = projects["nodes"]
        workspace["truncated"] = workspace["truncated"] or projects["pageInfo"]["hasNextPage"]
    return workspace


def set_role_state(role, identifier, state_id):
    if not identifier.startswith("ELD-") or not identifier[4:].isascii() or not identifier[4:].isdigit():
        raise HTTPException(400, "Ungültige Linear-Kennung.")
    result = _linear(
        "query($id: String!) { issue(id: $id) { id identifier title team { id key } project { id } labels(first: 50) { nodes { name } } } }",
        {"id": identifier},
    )
    issue = result.get("issue") or {}
    if (
        issue.get("identifier") != identifier
        or (issue.get("team") or {}).get("key") != "ELD"
        or not _in_role_scope(role, issue)
    ):
        raise HTTPException(404, "Vorgang gehört nicht zu den Projekten dieses Desks.")
    team = _eld_team()
    state = next((state for state in team["states"]["nodes"] if state["id"] == state_id), None)
    if team["id"] != issue["team"]["id"] or not state:
        raise HTTPException(400, "Status gehört nicht zum Linear-Team ELD.")
    mutate({"operation": "update", "issueId": issue["id"], "input": {"stateId": state_id}})
    return {"ok": True, "source": "linear", "identifier": identifier, "state": state}
