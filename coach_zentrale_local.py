"""Lokale Zentrale auf der Coach-API.

Die Shell in ~/.local/vos/zentrale/shell ist für die Origin-Wurzel gebaut
(vos-zentrale.web.app). / auf der Coach-API ist das Vital Centre, deshalb
liegt dieselbe Shell unter /zentrale. /__/firebase/init.json ist die öffentliche
Web-Konfiguration von vitalos-prod; die setzt sonst nur Firebase Hosting.
"""
from __future__ import annotations

import json
import os
import re
import urllib.request
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response

from coach_local_plans import local_only

MOUNT = "/zentrale"
INIT_URL = "https://vos-zentrale.web.app/__/firebase/init.json"
VIEWS = frozenset({"lagebrief", "leitstand", "tisch"})
ROLES = frozenset({"ceo", "coo", "cmo", "cso", "cpo", "cto", "cfo", "cro", "research"})
# Privates Rollen-HTML aus Firestore lädt diese Dateien absolut von der Origin.
ROOT_MODULES = frozenset({
    "role-session.mjs",
    "calendar-widget.mjs",
    "calendar-session.mjs",
    "calendar-core.mjs",
    "gmail-widget.mjs",
    "gmail-session.mjs",
    "gmail-core.mjs",
})
SHIM_FILES = frozenset({"app.js", "role-gate.mjs", "role-session.mjs", "gate.js"})
_HREF = re.compile(r"""href=(["'])/(?=["'#?])""")
_INIT: dict | None = None
_GATES: dict[str, str] = {}

SHIM = """\
const __zbase = "/zentrale";
const __zraw = globalThis.location;
const __zpath = (url) => {
  if (typeof url !== "string" || !url.startsWith("/") || url.startsWith("//") || url.startsWith("/__/") || url === __zbase || url.startsWith(__zbase + "/")) return url;
  return __zbase + url;
};
const location = new Proxy(__zraw, {
  get(target, prop, receiver) {
    if (prop === "pathname") return target.pathname.replace(/^\\/zentrale(?=\\/|$)/, "") || "/";
    if (prop === "replace") return (url) => target.replace(__zpath(url));
    if (prop === "assign") return (url) => target.assign(__zpath(url));
    const value = Reflect.get(target, prop, receiver);
    return typeof value === "function" ? value.bind(target) : value;
  },
});
document.addEventListener("click", (event) => {
  const node = event.target;
  const link = node && node.closest ? node.closest("a[href]") : null;
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (link.target && link.target !== "_self") return;
  const href = link.getAttribute("href");
  const next = __zpath(href);
  if (!href || next === href) return;
  event.preventDefault();
  __zraw.assign(next);
}, true);
"""

HTML_HEADERS = {
    "Cache-Control": "no-cache",
    "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Robots-Tag": "noindex, nofollow",
}


def reset_caches() -> None:
    global _INIT
    _INIT = None
    _GATES.clear()


def shell_dir() -> Path | None:
    raw = os.environ.get("COACH_ZENTRALE_SHELL", "").strip()
    path = Path(raw).expanduser() if raw else Path.home() / ".local/vos/zentrale/shell"
    if (path / "index.html").is_file():
        return path
    return None


def public_init() -> dict:
    global _INIT
    if _INIT is not None:
        return _INIT
    raw = os.environ.get("COACH_ZENTRALE_INIT_JSON", "").strip()
    if raw:
        data = json.loads(raw)
    else:
        with urllib.request.urlopen(INIT_URL, timeout=8) as response:
            data = json.load(response)
    if data.get("projectId") != "vitalos-prod" or not data.get("apiKey") or not data.get("authDomain"):
        raise ValueError("unexpected firebase config")
    _INIT = dict(data)
    return _INIT


def public_gate(role: str) -> str:
    if role not in ROLES:
        raise HTTPException(404, "Unbekannte Arbeitsfläche.")
    cached = _GATES.get(role)
    if cached is not None:
        return cached
    override = os.environ.get("COACH_ZENTRALE_GATE_HTML", "")
    if override:
        text = override
    else:
        # shortcut: die Versionszeile muss zum Firestore-Paket passen, das der letzte Hosting-Deploy geschrieben hat.
        with urllib.request.urlopen(f"https://vos-zentrale.web.app/{role}/", timeout=8) as response:
            text = response.read().decode("utf-8")
    if f'name="role" content="{role}"' not in text or "role-gate.mjs" not in text:
        raise ValueError("unexpected role gate")
    _GATES[role] = text
    return text


def rewrite_html(text: str) -> str:
    text = text.replace('href="/style.css"', 'href="/zentrale/style.css"')
    text = text.replace("href='/style.css'", "href='/zentrale/style.css'")
    text = text.replace('src="/app.js"', 'src="/zentrale/app.js"')
    text = text.replace('src="/role-gate.mjs"', 'src="/zentrale/role-gate.mjs"')
    return _HREF.sub(r"href=\1/zentrale/", text)


def rewrite_module(name: str, text: str) -> str:
    text = _HREF.sub(r"href=\1/zentrale/", text)
    if name not in SHIM_FILES:
        return text
    lines = text.splitlines(keepends=True)
    last = -1
    for index, line in enumerate(lines):
        stripped = line.strip()
        if stripped.startswith("import ") or stripped.startswith("export "):
            last = index
    lines.insert(last + 1, SHIM)
    return "".join(lines)


def _safe(shell: Path, relative: str) -> Path | None:
    rel = Path(relative)
    if not relative or rel.is_absolute() or ".." in rel.parts:
        return None
    root = shell.resolve()
    candidate = (root / rel).resolve()
    if not candidate.is_relative_to(root) or not candidate.is_file():
        return None
    if candidate.name.startswith(".") or candidate.name.endswith(".bak"):
        return None
    return candidate


def _page_name(relative: str) -> str:
    name = relative.strip("/")
    if name.endswith("/index.html"):
        name = name[: -len("/index.html")]
    return name


def _media(path: Path) -> str:
    if path.suffix == ".css":
        return "text/css; charset=utf-8"
    if path.suffix in {".js", ".mjs"}:
        return "text/javascript; charset=utf-8"
    if path.suffix == ".html":
        return "text/html; charset=utf-8"
    return "application/octet-stream"


def _html(text: str) -> HTMLResponse:
    return HTMLResponse(text, headers=HTML_HEADERS)


def _module(name: str, path: Path) -> Response:
    text = path.read_text(encoding="utf-8")
    if path.suffix in {".js", ".mjs"}:
        text = rewrite_module(name, text)
    elif path.suffix == ".html":
        text = rewrite_html(text)
    return Response(text, media_type=_media(path), headers={"Cache-Control": "no-cache"})


def serve(relative: str) -> Response:
    shell = shell_dir()
    if shell is None:
        raise HTTPException(404, "Zentrale-Shell liegt nicht auf diesem Rechner.")
    name = _page_name(relative)
    if name in {"", "index.html"} or name in VIEWS:
        page = _safe(shell, "index.html")
        if page is None:
            raise HTTPException(404, "Zentrale-Shell unvollständig.")
        return _html(rewrite_html(page.read_text(encoding="utf-8")))
    if name in ROLES:
        try:
            gate = public_gate(name)
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(503, "Rollen-Gate der Zentrale ist nicht erreichbar.") from exc
        return _html(rewrite_html(gate))
    target = _safe(shell, relative.strip("/"))
    if target is None and "." not in Path(name).name:
        target = _safe(shell, f"{name}/index.html")
    if target is None:
        raise HTTPException(404, "Nicht in der lokalen Zentrale.")
    return _module(target.name, target)


router = APIRouter()


@router.api_route("/__/firebase/init.json", methods=["GET", "HEAD"])
def firebase_init(request: Request):
    local_only(request)
    try:
        payload = public_init()
    except Exception as exc:
        raise HTTPException(503, "Firebase-Konfiguration der Zentrale ist nicht erreichbar.") from exc
    return JSONResponse(payload, headers={"Cache-Control": "no-store"})


@router.api_route("/zentrale", methods=["GET", "HEAD"])
@router.api_route("/zentrale/", methods=["GET", "HEAD"])
def zentrale_root(request: Request):
    local_only(request)
    return serve("")


@router.api_route("/zentrale/{path:path}", methods=["GET", "HEAD"])
def zentrale_path(request: Request, path: str):
    local_only(request)
    return serve(path)


def _root_module(name: str):
    def handler(request: Request):
        local_only(request)
        shell = shell_dir()
        if shell is None:
            raise HTTPException(404, "Zentrale-Shell liegt nicht auf diesem Rechner.")
        target = _safe(shell, name)
        if target is None:
            raise HTTPException(404, "Nicht in der lokalen Zentrale.")
        return _module(name, target)

    return handler


for _name in sorted(ROOT_MODULES):
    router.add_api_route(f"/{_name}", _root_module(_name), methods=["GET", "HEAD"])
