"""Eingang für Lagebrief, Leitstand und den Tisch.

Die Seiten lesen Linear und GitHub zur Laufzeit. org/EINGANG.json und
boards/linear_snapshot.json sind Altlast und werden nicht gelesen.
"""
from __future__ import annotations

import json
import os
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

LIVE_PAGES = {
    "lagebrief": "lagebrief",
    "leitstand": "leitstand",
    "tisch": "tisch",
    "zwischen-lagebrief": "lagebrief",
    "zwischen-leitstand": "leitstand",
    "zwischen-tisch": "tisch",
}
_FOLDERS = {
    "lagebrief": "a-lagebrief",
    "leitstand": "b-leitstand",
    "tisch": "c-tisch",
}
_WINDOWS = {"lagebrief": "LAGEBRIEF", "leitstand": "LEITSTAND", "tisch": "TISCH"}
_CACHE: dict | None = None
_CACHE_AT = 0.0
_CACHE_S = 15.0


def vos_root() -> Path:
    raw = os.environ.get("COACH_LAGEZELT_VOS", "").strip()
    return Path(raw).expanduser() if raw else Path.home() / ".local/vos"


VOS_REPO = "nimmsel23/vos"
GITHUB_ACCOUNT = "nimmdaniel"


def _gh_env(env: dict[str, str]) -> dict[str, str]:
    """nimmdaniel aus gh hosts.yml. Der Dienst-Token sieht nimmsel23/vos nicht."""
    env.pop("GITHUB_TOKEN", None)
    env.pop("GH_TOKEN", None)
    try:
        login = subprocess.run(
            ["gh", "auth", "token", "--user", GITHUB_ACCOUNT],
            capture_output=True, text=True, env=env, timeout=15, check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise RuntimeError(str(exc).splitlines()[0][:180]) from exc
    token = login.stdout.strip()
    if login.returncode != 0 or not token:
        raise RuntimeError("gh-Login nimmdaniel fehlt.")
    env["GH_TOKEN"] = token
    return env


def _run(args: list[str], extra_env: dict | None = None) -> str:
    env = os.environ.copy()
    env["LINEAR_IGNORE_ENV_FILE"] = "1"
    if args and args[0] == "gh":
        env = _gh_env(env)
    if extra_env:
        env.update(extra_env)
    try:
        proc = subprocess.run(
            args, capture_output=True, text=True, timeout=15, check=False, env=env,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise RuntimeError(str(exc).splitlines()[0][:180]) from exc
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "fehlgeschlagen").strip().splitlines()
        raise RuntimeError(detail[-1][:180] if detail else "fehlgeschlagen")
    return proc.stdout


def _linear() -> tuple[list[dict], str | None]:
    try:
        raw = _run([
            "linear", "issue", "query", "--all-teams",
            "-s", "started", "-s", "unstarted", "-s", "triage", "-s", "backlog",
            "--limit", "20", "-j",
        ])
        rows = json.loads(raw or "[]")
    except (RuntimeError, json.JSONDecodeError) as exc:
        return [], str(exc)
    if not isinstance(rows, list):
        return [], "Linear hat keine Liste geliefert."
    items = []
    for row in rows:
        if not isinstance(row, dict) or not row.get("title"):
            continue
        state = row.get("state")
        stand = state.get("name") if isinstance(state, dict) else str(state or "offen")
        items.append({
            "quelle": "Linear",
            "id": str(row.get("identifier") or row.get("id") or ""),
            "titel": str(row["title"]),
            "url": str(row.get("url") or ""),
            "stand": stand,
            "wann": str(row.get("updatedAt") or ""),
            "rang": row.get("priority") if isinstance(row.get("priority"), int) else 9,
        })
    items.sort(key=lambda item: (item["rang"], item["id"]))
    return items, None


def _github_login() -> str:
    raw = _run(["gh", "api", "user", "--jq", ".login"]).strip()
    if not raw or " " in raw:
        raise RuntimeError("GitHub-Login fehlt.")
    return raw


def _github_search(kind: str, owner: str) -> list[dict]:
    command = "prs" if kind == "pr" else "issues"
    raw = _run([
        "gh", "search", command, "--owner", owner, "--state", "open",
        "--limit", "12", "--sort", "updated",
        "--json", "number,title,url,repository,updatedAt",
    ])
    rows = json.loads(raw or "[]")
    quelle = "GitHub PR" if kind == "pr" else "GitHub Issue"
    items = []
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict) or not row.get("title"):
            continue
        repo = row.get("repository")
        name = repo.get("nameWithOwner") if isinstance(repo, dict) else str(repo or owner)
        items.append({
            "quelle": quelle,
            "id": f"{name}#{row.get('number')}",
            "titel": str(row["title"]),
            "url": str(row.get("url") or ""),
            "stand": "offen",
            "wann": str(row.get("updatedAt") or ""),
            "rang": 5,
        })
    return items


def _vos_issues() -> list[dict]:
    raw = _run([
        "gh", "issue", "list", "--repo", VOS_REPO, "--state", "open",
        "--limit", "30", "--json", "number,title,url,updatedAt",
    ])
    rows = json.loads(raw or "[]")
    items = []
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict) or not row.get("title") or not row.get("number"):
            continue
        items.append({
            "quelle": "GitHub Issue",
            "id": f"{VOS_REPO}#{row['number']}",
            "titel": str(row["title"]),
            "url": str(row.get("url") or ""),
            "stand": "offen",
            "wann": str(row.get("updatedAt") or ""),
            "rang": 4,
        })
    return items


def _github() -> tuple[list[dict], str | None]:
    items, errors = [], []
    seen = set()
    try:
        login = _github_login()
    except (RuntimeError, json.JSONDecodeError) as exc:
        errors.append(str(exc))
        login = ""
    owners = [login] if login else []
    if login and login != "Vital-OS":
        owners.append("Vital-OS")
    for owner in owners:
        for kind in ("issue", "pr"):
            try:
                found = _github_search(kind, owner)
            except (RuntimeError, json.JSONDecodeError) as exc:
                errors.append(f"{owner}: {exc}")
                continue
            for item in found:
                if item["url"] in seen:
                    continue
                seen.add(item["url"])
                items.append(item)
    try:
        for item in _vos_issues():
            if item["url"] in seen:
                continue
            seen.add(item["url"])
            items.append(item)
    except (RuntimeError, json.JSONDecodeError) as exc:
        errors.append(f"{VOS_REPO}: {exc}")
    return items, "; ".join(errors) if errors and not items else None


def live_eingang(now: float | None = None) -> dict:
    global _CACHE, _CACHE_AT
    moment = time.time() if now is None else now
    if _CACHE is not None and moment - _CACHE_AT < _CACHE_S:
        return _CACHE
    linear, linear_error = _linear()
    github, github_error = _github()
    payload = {
        "geholt": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "eintraege": linear + github,
        "fehler": [text for text in (linear_error, github_error) if text],
        "linear_offen": None if linear_error else len(linear),
        "github_issues_offen": None if github_error else sum(1 for item in github if item["quelle"] == "GitHub Issue"),
        "github_prs_offen": None if github_error else sum(1 for item in github if item["quelle"] == "GitHub PR"),
    }
    _CACHE, _CACHE_AT = payload, moment
    return payload


def reset_cache() -> None:
    global _CACHE, _CACHE_AT
    _CACHE, _CACHE_AT = None, 0.0


def _articles(items: list[dict]) -> list[dict]:
    articles = []
    for item in items:
        ident = item["id"] or item["quelle"]
        articles.append({
            "id": ident,
            "abschnitt": "rat",
            "aufmacher": not articles,
            "rubrik": f"{item['quelle']} · {ident}",
            "titel": item["titel"],
            "absaetze": [f"{item['stand']}." + (f" {item['url']}" if item["url"] else "")],
        })
    return articles


def _models(payload: dict) -> dict[str, dict]:
    items = payload["eintraege"]
    stamp = payload["geholt"][:16].replace("T", " ")
    def zahl(key):
        value = payload.get(key)
        return "—" if value is None else value

    fehler = payload.get("fehler") or []
    note = "Direkt aus Linear und GitHub. Keine JSON-Kopie."
    if fehler:
        note = " ".join(fehler)
    empty = "Eingang nicht vollständig verfügbar" if fehler else "Nichts wartet auf dich"
    articles = _articles(items)
    rows = [[item["id"], item["titel"], [item["stand"], "ok"]] for item in items] or [
        [empty, note]
    ]
    quelle_rows = [
        ["Linear", zahl("linear_offen")],
        ["GitHub Issues", zahl("github_issues_offen")],
        ["GitHub PRs", zahl("github_prs_offen")],
    ]
    first = items[0] if items else None
    brief = {
        "ausgabe": {
            "nr": stamp,
            "zeile": ["VitalOS", "Geschäft"],
            "rechts": stamp + " UTC",
            "titel_vor": "Der",
            "titel": "Lagebrief",
            "fuss": "Quellen · Linear · GitHub Issues · GitHub Pull Requests · Atlassian hier nicht angebunden",
        },
        "artikel": articles,
        "abschnitte": [{
            "id": "rat",
            "titel": "Zur Durchsicht" if articles else empty,
            "bloecke": [{"typ": "kurz", "titel": "Eingang", "meldungen": [
                {"titel": "Herkunft", "text": note},
            ]}],
        }],
        "spalte": [
            {"typ": "liste", "titel": "Quellen", "zeilen": quelle_rows},
            {"typ": "liste", "titel": "Stand", "zeilen": [["Geholt", stamp + " UTC"]]},
        ],
    }
    console = {
        "id": "business",
        "titel": "Leitstand",
        "zeile": ["Geschäft", stamp + " UTC"],
        "panels": [
            {"typ": "kachel", "titel": "Linear", "wert": zahl("linear_offen"), "sub": "in der Liste"},
            {"typ": "kachel", "titel": "GitHub Issues", "wert": zahl("github_issues_offen"), "sub": "in der Liste"},
            {"typ": "kachel", "titel": "GitHub PRs", "wert": zahl("github_prs_offen"), "sub": "in der Liste"},
            {"typ": "tabelle", "titel": "Eingang", "breite": 12, "zeilen": rows},
            {"typ": "log", "titel": "Herkunft", "breite": 12, "punkte": [
                {"zeit": stamp, "text": note},
            ]},
        ],
    }
    desk = {
        "id": "tisch",
        "name": "Daniel",
        "sub": "Offene Punkte aus Linear und GitHub.",
        "pill": "Live · " + stamp + " UTC",
        "fokus": {
            "kick": first["quelle"] if first else "Eingang",
            "titel": first["titel"] if first else empty,
            "text": (first["id"] + " · " + first["stand"]) if first else note,
            "wert": first["id"] if first else "",
            "wert_sub": first["quelle"] if first else "",
        },
        "spalten": [
            {"bloecke": [{"typ": "text", "ueber": "Herkunft", "titel": "Live", "text": note}]},
            {"bloecke": [
                {"typ": "text", "ueber": "Als Nächstes" if index == 0 else "", "titel": item["id"], "text": item["titel"]}
                for index, item in enumerate(items[:8])
            ] or [{"typ": "text", "ueber": "Als Nächstes", "titel": empty, "text": note}]},
        ],
    }
    return {"lagebrief": brief, "leitstand": console, "tisch": desk}


def render_page(slug: str, payload: dict | None = None, root: Path | None = None) -> str:
    if slug not in _FOLDERS:
        raise KeyError(slug)
    base = root or vos_root()
    data = _models(payload if payload is not None else live_eingang())[slug]
    template_path = base / "layouts" / _FOLDERS[slug] / "index.html"
    if not template_path.is_file():
        titles = "\n".join(f"<li>{item['id']} · {item['titel']}</li>" for item in (payload or {}).get("eintraege", []))
        return f"<!doctype html><title>{slug}</title><p>Eingang direkt aus den Tools.</p><ul>{titles}</ul>"
    template = template_path.read_text(encoding="utf-8")
    bundle = {"data": data, "page": slug, "dossiers": {}, "links": {}, "focusKey": "fokus-live"}
    raw = json.dumps(bundle, ensure_ascii=False).replace("<", r"\u003c")
    hook = (base / "zentrale" / "view.js").read_text(encoding="utf-8")
    detail = base / "zentrale" / "detail.js"
    style = base / "zentrale" / "detail.css"
    if detail.is_file():
        hook += "\n" + detail.read_text(encoding="utf-8")
    if style.is_file():
        template = template.replace("</head>", "<style>" + style.read_text(encoding="utf-8") + "</style></head>", 1)
    src = '<script src="data.js"></script>'
    return template.replace(
        src,
        f'<script id="model" type="application/json">{raw}</script>\n'
        f"<script>{hook}\nwindow.{_WINDOWS[slug]} = viewModel.data;</script>",
        1,
    )
