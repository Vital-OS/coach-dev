"""Lagezelt auf der Coach-API.

Die Shell in ~/.local/vos/zentrale/shell ist die Oberfläche, aus der die
Cloud-Zentrale wurde. Auf diesem Rechner heißt sie Lagezelt und liest das
Verzeichnis und die Seiten von der Platte. Firebase-Login bleibt bei
vos-zentrale.web.app, dem Zugang von außen.
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response

from coach_eingang import LIVE_PAGES, render_page
from coach_local_plans import local_only

MOUNT = "/lagezelt"
VIEWS = frozenset({"lagebrief", "leitstand", "tisch"})
ROLE_ENTRY = {
    "ceo": "ceo",
    "coo": "coo",
    "cmo": "cmo",
    "cso": "cso",
    "cpo": "cpo",
    "cto": "cto",
    "cfo": "cfo",
    "cro": "cro",
    "research": "research",
}
# Die HTML-Dateien heißen noch wie der erste Export. Die Kennung ist der Rollenname.
DOC_ALIAS = {
    "ceo": "chatgpt-ceo",
    "coo": "vitalos-coo-dashboard",
    "cpo": "chatgpt-cpo",
    "cto": "chatgpt-cto",
    "cfo": "role-cfo",
    "cmo": "role-cmo",
    "cso": "role-cso",
    "cro": "role-cro",
    "research": "role-research",
}
# Privates Rollen-HTML lädt diese Dateien absolut von der Origin.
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
_DOC_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,80}$")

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

_PRIVATE_DOC = """\
async function privateDoc(id) {
  if (id === "coach-backend") {
    const live = await liveCoachPulse();
    if (live) return live;
  }
  if (cache.has(id)) return cache.get(id);
  const user = auth.currentUser;
  const snap = await getDocFromServer(doc(db, "docs", id));
  if (!user || user !== auth.currentUser) throw new Error("Anmeldung geändert");
  const html = snap.exists() ? snap.data().html : "<p>Inhalt fehlt.</p>";
  cache.set(id, html);
  return html;
}"""

_PRIVATE_DOC_LOCAL = """\
async function privateDoc(id) {
  if (cache.has(id)) return cache.get(id);
  const response = await fetch(__zbase + "/docs/" + encodeURIComponent(id), {cache:"no-store"});
  if (!response.ok) throw new Error("nicht auf diesem Rechner");
  const html = await response.text();
  cache.set(id, html);
  return html;
}"""

_BOOT_CALL = 'boot().catch((e) => gate("Start fehlgeschlagen: " + e.message));'
_BOOT_LOCAL = """\
async function bootLocal() {
  auth = {currentUser:{email:"dieser Rechner", getIdToken: async () => ""}};
  db = null;
  const response = await fetch(__zbase + "/registry.json", {cache:"no-store"});
  if (!response.ok) throw new Error("Verzeichnis liegt nicht auf diesem Rechner.");
  registry = await response.json();
  const who = $("#who");
  if (who) who.textContent = "dieser Rechner";
  const logout = $("#btn-logout");
  if (logout) logout.hidden = true;
  const startup = $("#startup");
  if (startup) startup.hidden = true;
  const gate = $("#gate");
  if (gate) gate.hidden = true;
  const shell = $("#shell");
  if (shell) shell.hidden = false;
  renderNav();
  route();
}
"""

HTML_HEADERS = {
    "Cache-Control": "no-cache",
    "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Robots-Tag": "noindex, nofollow",
}


def reset_caches() -> None:
    return None


def vos_root() -> Path:
    raw = os.environ.get("COACH_LAGEZELT_VOS", "").strip()
    return Path(raw).expanduser() if raw else Path.home() / ".local/vos"


def registry_path() -> Path | None:
    raw = os.environ.get("COACH_LAGEZELT_REGISTRY", "").strip()
    path = Path(raw).expanduser() if raw else vos_root() / "org" / "dashboards.json"
    return path if path.is_file() else None


def docs_dir() -> Path | None:
    raw = os.environ.get("COACH_LAGEZELT_DOCS", "").strip()
    path = Path(raw).expanduser() if raw else vos_root() / "zbuild-run" / "private" / "docs"
    return path if path.is_dir() else None


def shell_dir() -> Path | None:
    raw = os.environ.get("COACH_ZENTRALE_SHELL", "").strip()
    path = Path(raw).expanduser() if raw else Path.home() / ".local/vos/zentrale/shell"
    if (path / "index.html").is_file():
        return path
    return None


def rewrite_html(text: str) -> str:
    text = text.replace('href="/style.css"', f'href="{MOUNT}/style.css"')
    text = text.replace("href='/style.css'", f"href='{MOUNT}/style.css'")
    text = text.replace('src="/app.js"', f'src="{MOUNT}/app.js"')
    text = text.replace('src="/role-gate.mjs"', f'src="{MOUNT}/role-gate.mjs"')
    text = text.replace("<title>VitalOS Zentrale</title>", "<title>VitalOS Lagezelt</title>")
    text = text.replace("<h1>VitalOS Zentrale</h1>", "<h1>VitalOS Lagezelt</h1>")
    text = text.replace("<strong>Zentrale</strong>", "<strong>Lagezelt</strong>")
    text = text.replace("Zentrale wird geladen", "Lagezelt wird geladen")
    text = text.replace('aria-label="Zentrale, Übersicht"', 'aria-label="Lagezelt, Übersicht"')
    text = text.replace(">Zentrale</a>", ">Lagezelt</a>")
    text = text.replace("Mit Google anmelden", "")
    return _HREF.sub(rf"href=\1{MOUNT}/", text)


def rewrite_module(name: str, text: str) -> str:
    text = _HREF.sub(rf"href=\1{MOUNT}/", text)
    if name == "app.js":
        text = text.replace(_PRIVATE_DOC, _PRIVATE_DOC_LOCAL)
        text = text.replace(
            "const e = registry.eintraege.find((x) => x.id === id);",
            "let e = registry.eintraege.find((x) => x.id === id);",
        )
        text = text.replace(
            'if (e?.darstellung==="role-runtime" || e?.darstellung==="site") { location.replace(e.route); return; }',
            'if (e?.darstellung==="role-runtime") e = Object.assign({}, e, {darstellung:"privat-html"});',
        )
        text = text.replace("if (!writable) return;", "if (!writable || !db) return;")
        text = text.replace("<h1>Zentrale</h1>", "<h1>Lagezelt</h1>")
        text = text.replace('title="Zentrale"', 'title="Lagezelt"')
        text = text.replace('aria-label="Zentrale"', 'aria-label="Lagezelt"')
        text = text.replace("Zur Zentrale", "Zum Lagezelt")
        if _BOOT_CALL in text:
            text = text.replace(
                _BOOT_CALL,
                'bootLocal().catch((e) => {\n'
                '  const startup = $("#startup");\n'
                '  if (startup) { startup.hidden = false; startup.textContent = "Lagezelt nicht geladen: " + e.message; }\n'
                '});\n' + _BOOT_LOCAL,
            )
    if name not in SHIM_FILES:
        return text
    lines = text.splitlines(keepends=True)
    last = -1
    for index, line in enumerate(lines):
        stripped = line.strip()
        if stripped.startswith("import ") or stripped.startswith("export "):
            last = index
    lines.insert(last + 1, SHIM.replace("/zentrale", MOUNT))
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


def registry_payload() -> dict:
    path = registry_path()
    if path is None:
        raise HTTPException(404, "Lagezelt-Verzeichnis liegt nicht auf diesem Rechner.")
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or "eintraege" not in data:
        raise HTTPException(404, "Lagezelt-Verzeichnis ist unvollständig.")
    return data


def doc_file(doc_id: str) -> Path:
    if not _DOC_ID.fullmatch(doc_id):
        raise HTTPException(404, "Unbekannte Seite.")
    folder = docs_dir()
    if folder is None:
        raise HTTPException(404, "Lokale Seiten liegen nicht auf diesem Rechner.")
    root = folder.resolve()
    names = [doc_id]
    if doc_id in DOC_ALIAS:
        names.append(DOC_ALIAS[doc_id])
    for name in names:
        path = (folder / f"{name}.html").resolve()
        if path.is_relative_to(root) and path.is_file():
            return path
    raise HTTPException(404, "Diese Seite liegt auf diesem Rechner nicht.")


def role_page(role: str) -> HTMLResponse:
    entry = ROLE_ENTRY[role]
    target = f"{MOUNT}/#/{entry}"
    body = (
        "<!doctype html><html lang=de><head><meta charset=utf-8>"
        f'<meta http-equiv="refresh" content="0;url={target}">'
        "<title>Lagezelt</title></head><body>"
        f'<p><a href="{target}">Lagezelt</a></p>'
        f"<script>location.replace({json.dumps(target)})</script>"
        "</body></html>"
    )
    return _html(body)


def serve(relative: str) -> Response:
    shell = shell_dir()
    if shell is None:
        raise HTTPException(404, "Lagezelt-Shell liegt nicht auf diesem Rechner.")
    name = _page_name(relative)
    if name in ROLE_ENTRY:
        return role_page(name)
    if name in {"", "index.html"} or name in VIEWS:
        page = _safe(shell, "index.html")
        if page is None:
            raise HTTPException(404, "Lagezelt-Shell unvollständig.")
        return _html(rewrite_html(page.read_text(encoding="utf-8")))
    target = _safe(shell, relative.strip("/"))
    if target is None and "." not in Path(name).name:
        target = _safe(shell, f"{name}/index.html")
    if target is None:
        raise HTTPException(404, "Nicht im lokalen Lagezelt.")
    return _module(target.name, target)


def redirect_target(relative: str) -> str:
    name = _page_name(relative)
    if name in ROLE_ENTRY:
        return f"{MOUNT}/#/{ROLE_ENTRY[name]}"
    if not name or name == "index.html":
        return f"{MOUNT}/"
    if "." not in Path(name).name:
        return f"{MOUNT}/{name}/"
    return f"{MOUNT}/{name}"


router = APIRouter()


@router.api_route("/__/firebase/init.json", methods=["GET", "HEAD"])
def firebase_init(request: Request):
    local_only(request)
    raise HTTPException(404, "Auf diesem Rechner gibt es kein Firebase-Login.")


@router.api_route("/lagezelt/registry.json", methods=["GET", "HEAD"])
def lagezelt_registry(request: Request):
    local_only(request)
    return JSONResponse(registry_payload(), headers={"Cache-Control": "no-store"})


@router.api_route("/lagezelt/docs/{doc_id}", methods=["GET", "HEAD"])
def lagezelt_doc(request: Request, doc_id: str):
    local_only(request)
    if doc_id in LIVE_PAGES:
        return HTMLResponse(render_page(LIVE_PAGES[doc_id]), headers={**HTML_HEADERS, "Cache-Control": "no-store"})
    path = doc_file(doc_id)
    return HTMLResponse(path.read_text(encoding="utf-8"), headers={**HTML_HEADERS, "Cache-Control": "no-store"})


@router.api_route("/lagezelt", methods=["GET", "HEAD"])
@router.api_route("/lagezelt/", methods=["GET", "HEAD"])
def lagezelt_root(request: Request):
    local_only(request)
    return serve("")


@router.api_route("/lagezelt/{path:path}", methods=["GET", "HEAD"])
def lagezelt_path(request: Request, path: str):
    local_only(request)
    return serve(path)


@router.api_route("/zentrale", methods=["GET", "HEAD"])
@router.api_route("/zentrale/", methods=["GET", "HEAD"])
def zentrale_root(request: Request):
    local_only(request)
    return RedirectResponse(redirect_target(""), status_code=307)


@router.api_route("/zentrale/{path:path}", methods=["GET", "HEAD"])
def zentrale_path(request: Request, path: str):
    local_only(request)
    return RedirectResponse(redirect_target(path), status_code=307)


def _root_module(name: str):
    def handler(request: Request):
        local_only(request)
        shell = shell_dir()
        if shell is None:
            raise HTTPException(404, "Lagezelt-Shell liegt nicht auf diesem Rechner.")
        target = _safe(shell, name)
        if target is None:
            raise HTTPException(404, "Nicht im lokalen Lagezelt.")
        return _module(name, target)

    return handler


for _name in sorted(ROOT_MODULES):
    router.add_api_route(f"/{_name}", _root_module(_name), methods=["GET", "HEAD"])
