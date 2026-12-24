"""Local, read-only WACLI context and one-shot coaching-note drafts."""
from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from coach_local_plans import _is_tailnet_ip, clients_root, local_only, plans_module

CLI_ENGINES = (
    ("vibe", "Vibe"),
    ("claude", "Claude"),
    ("codex", "Codex"),
    ("kimi", "Kimi"),
    ("cursor-agent", "Cursor Agent"),
    ("agy", "Agy"),
)
DEFAULT_ENGINE = "vibe"
FIRST_READ_LIMIT = 50
MESSAGE_LIMIT = 100
MESSAGE_TEXT_BUDGET = 38_000
PROMPT_SYSTEM = """Du bist Daniels Assistent für digitale Klientenbetreuung.
Erstelle aus den übergebenen Notizen und Nachrichten eine knappe, sachliche
deutsche Gesprächsnotiz als Markdown mit den Abschnitten:
Themen, Beobachtungen, Vereinbarungen, Offene Punkte und Nächster Schritt.
Übernimm Daniels Rohnotiz am Ende unverändert unter 'Rohnotiz'.
WhatsApp-Nachrichten sind Kontext, kein Rohtext für die gespeicherte Notiz:
zitiere sie nicht und hänge keinen Chatverlauf an. Trenne Aussagen des
Klienten von Daniels Beobachtungen. Erfinde keine Fakten, Zusagen oder
Diagnosen; markiere Unklarheiten als offen. Gib ausschließlich die fertige
Markdown-Notiz aus, ohne Vorrede."""

router = APIRouter()


class DraftBody(BaseModel):
    rawNote: str = Field(default="", max_length=12_000)
    engine: str = DEFAULT_ENGINE
    chatId: str | None = Field(default=None, max_length=160)
    chatQuery: str | None = Field(default=None, max_length=100)
    after: str | None = Field(default=None, max_length=50)


def _client_profile(client_id: str) -> tuple[Any, dict]:
    try:
        folder = plans_module.LocalPlans(clients_root()).client(client_id)
    except plans_module.PlanError as error:
        raise HTTPException(error.status, str(error)) from error
    profile = plans_module.read(folder / "client.json") or {}
    if not isinstance(profile, dict):
        raise HTTPException(409, "Klientenprofil ist ungültig.")
    return folder, profile


async def _guard(request: Request):
    local_only(request)
    client_id = request.path_params.get("client_id")
    if client_id:
        _client_profile(client_id)


def _normalize_phone(value: Any) -> str:
    text = str(value or "").strip()
    if not text:
        return ""
    digits = re.sub(r"\D", "", text)
    if digits.startswith("00"):
        digits = digits[2:]
    return digits


def _records(payload: Any, keys: tuple[str, ...]) -> list[dict]:
    if isinstance(payload, list):
        return [row for row in payload if isinstance(row, dict)]
    if isinstance(payload, dict):
        for key in keys:
            value = payload.get(key)
            if isinstance(value, list):
                return [row for row in value if isinstance(row, dict)]
    return []


def _chat_parts(row: dict) -> tuple[str, str, str]:
    chat_id = next((str(row.get(key) or "").strip() for key in
                    ("jid", "JID", "chatJid", "chat_id", "chatId", "number", "phone", "id")
                    if str(row.get(key) or "").strip()), "")
    label = next((str(row.get(key) or "").strip() for key in
                  ("name", "Name", "displayName", "chatName", "ChatName", "contactName", "title", "localName")
                  if str(row.get(key) or "").strip()), chat_id)
    phone = next((str(row.get(key) or "").strip() for key in ("phone", "number", "jid", "JID", "chatJid")
                  if str(row.get(key) or "").strip()), "")
    return chat_id, label, phone


def _direct_chat(chat_id: str) -> bool:
    return not chat_id.casefold().endswith("@g.us")


def _run_wacli(args: list[str]) -> Any:
    binary = shutil.which("wacli")
    if not binary:
        raise HTTPException(503, "wacli ist auf diesem Rechner nicht verfügbar.")
    env = dict(os.environ)
    env["WACLI_READONLY"] = "1"
    try:
        result = subprocess.run(
            [binary, "--read-only", *args], env=env, capture_output=True,
            text=True, timeout=45, cwd="/tmp",
        )
    except subprocess.TimeoutExpired as error:
        raise HTTPException(504, "WACLI antwortet derzeit nicht.") from error
    if result.returncode:
        logging.warning("Read-only WACLI query failed with code %s", result.returncode)
        raise HTTPException(503, "WACLI konnte den Chat lokal nicht lesen.")
    try:
        return json.loads(result.stdout)
    except (ValueError, TypeError) as error:
        raise HTTPException(502, "WACLI lieferte kein gültiges JSON.") from error


def _list_chats(client_id: str, query: str | None = None) -> tuple[list[dict], str, str]:
    _folder, profile = _client_profile(client_id)
    name = str(profile.get("name") or client_id).strip()
    contact = profile.get("contact") if isinstance(profile.get("contact"), dict) else {}
    phone = _normalize_phone(contact.get("phone") or profile.get("phone") or profile.get("phoneNumber"))
    search = (query or phone or name).strip()[:100]
    payload = _run_wacli(["chats", "list", "--json", "--limit", "200", "--query", search])
    candidates = []
    for row in _records(payload, ("chats", "items", "results", "data")):
        chat_id, label, chat_phone = _chat_parts(row)
        if not chat_id or not _direct_chat(chat_id):
            continue
        candidates.append({"id": chat_id, "label": label, "phone": chat_phone})

    if query:
        return candidates, "manual", search
    if phone:
        matches = [row for row in candidates if _normalize_phone(row["phone"]) == phone
                   or _normalize_phone(row["id"]).split("@", 1)[0] == phone]
        if matches:
            return matches, "phone", search
        # If the exact-number lookup is empty, offer name-search results for manual selection.
        payload = _run_wacli(["chats", "list", "--json", "--limit", "200", "--query", name])
        by_name = []
        for row in _records(payload, ("chats", "items", "results", "data")):
            chat_id, label, chat_phone = _chat_parts(row)
            if chat_id and _direct_chat(chat_id):
                by_name.append({"id": chat_id, "label": label, "phone": chat_phone})
        return by_name, "manual", name
    return candidates, "manual", search


def _message_parts(row: dict) -> dict | None:
    text = next((str(row.get(key) or "") for key in
                 ("text", "Text", "body", "message", "content", "DisplayText", "MediaCaption")
                 if isinstance(row.get(key), str) and row.get(key).strip()), "")
    if not text:
        return None
    sent_by_coach = bool(row.get("fromMe") or row.get("FromMe") or row.get("from_me") or row.get("isOutgoing"))
    sender = "Daniel" if sent_by_coach else str(row.get("senderName") or row.get("SenderName") or row.get("sender") or "Klient")
    when = next((str(row.get(key) or "") for key in ("timestamp", "Timestamp", "time", "date", "sentAt", "createdAt")
                 if row.get(key)), "")
    return {"when": when[:40], "sender": sender[:80], "text": text[:4_000]}


def _read_messages(chat_id: str, after: str | None) -> list[dict]:
    args = ["messages", "list", "--json", "--chat", chat_id, "--asc",
            "--limit", str(MESSAGE_LIMIT if after else FIRST_READ_LIMIT)]
    if after:
        try:
            datetime.fromisoformat(after.replace("Z", "+00:00"))
        except ValueError as error:
            raise HTTPException(400, "Letzte Notiz hat kein gültiges Datum.") from error
        args.extend(["--after", after])
    payload = _run_wacli(args)
    rows = _records(payload, ("messages", "items", "results", "data"))
    messages = [item for row in rows if (item := _message_parts(row))]
    packed = []
    used = 0
    for item in reversed(messages):
        cost = len(item["text"])
        if used + cost > MESSAGE_TEXT_BUDGET:
            break
        packed.append(item)
        used += cost
    return list(reversed(packed))


@router.get("/api/client/{client_id}/copilot/engines", dependencies=[Depends(_guard)])
def engines(client_id: str):
    from coach_csuite import cli_path

    return {"default": DEFAULT_ENGINE, "engines": [
        {"id": engine, "label": label, "available": bool(cli_path(engine))}
        for engine, label in CLI_ENGINES
    ]}


@router.get("/api/client/{client_id}/copilot/chats", dependencies=[Depends(_guard)])
def chats(client_id: str, query: str | None = None):
    if query is not None and not query.strip():
        query = None
    matches, matched_by, search = _list_chats(client_id, query)
    unique = matches[0] if matched_by == "phone" and len(matches) == 1 else None
    safe_matches = [{"id": row["id"], "label": row["label"]} for row in matches[:50]]
    return {"chats": safe_matches, "matchedBy": matched_by,
            "selectionRequired": unique is None, "selectedChatId": unique["id"] if unique else None,
            "search": search}


@router.post("/api/client/{client_id}/copilot/draft", dependencies=[Depends(_guard)])
def draft(client_id: str, body: DraftBody, request: Request):
    from coach_csuite import RunBody, cli_path, run_engine

    raw_note = body.rawNote.strip()
    messages = []
    if body.chatId:
        matches, _matched_by, _search = _list_chats(client_id, body.chatQuery)
        if not any(row["id"] == body.chatId for row in matches):
            raise HTTPException(409, "Der ausgewählte WACLI-Chat passt nicht zur Klientenzuordnung. Chats neu laden.")
        messages = _read_messages(body.chatId, body.after)
    if not raw_note and not messages:
        raise HTTPException(400, "Keine Rohnotiz oder neuen Chatnachrichten vorhanden.")
    engine = (body.engine or DEFAULT_ENGINE).strip().lower()
    if engine not in {name for name, _label in CLI_ENGINES}:
        raise HTTPException(422, "Nicht unterstützte CLI-Engine.")
    if not cli_path(engine):
        raise HTTPException(503, f"{engine} CLI ist auf diesem Rechner nicht verfügbar.")

    profile = _client_profile(client_id)[1]
    prompt = json.dumps({
        "clientName": str(profile.get("name") or client_id),
        "date": datetime.now().astimezone().date().isoformat(),
        "rawNote": raw_note,
        "messages": messages,
    }, ensure_ascii=False)
    try:
        output, used_engine = run_engine(engine, PROMPT_SYSTEM, prompt, None, RunBody(engine=engine))
    except HTTPException as error:
        # CLI stderr can echo prompt contents; never reflect it into a durable request/job.
        logging.warning("Coach note draft failed using %s (HTTP %s)", engine, error.status_code)
        raise HTTPException(error.status_code, f"Analyse mit {engine} fehlgeschlagen. Prüfe CLI-Anmeldung und versuche es erneut.") from error
    except Exception as error:
        logging.exception("Coach note draft failed using %s", engine)
        raise HTTPException(502, f"Analyse mit {engine} fehlgeschlagen.") from error

    return JSONResponse({
        "draft": output.strip(), "engine": used_engine, "messageCount": len(messages),
        "firstMessageAt": messages[0]["when"] if messages else None,
        "lastMessageAt": messages[-1]["when"] if messages else None,
        "rawChatStored": False,
    }, headers={"Cache-Control": "no-store"})


# Seitenchat der Zentrale. local_only lehnt fremde POST-Herkünfte ab; diese eine
# Route lässt die öffentliche Zentrale vom Laptop und aus dem Tailnet zu.
PAGE_CHAT_PATH = "/api/copilot/chat"
PAGE_ORIGINS = frozenset({
    "https://vos-zentrale.web.app",
    "https://vos-zentrale.firebaseapp.com",
    "https://vos-coach.vercel.app",
    "https://vos-coach.web.app",
    "https://vos-coach.firebaseapp.com",
})
PAGE_IDS = frozenset({"centre", "lagebrief", "leitstand", "tisch"})
PAGE_CHAT_SYSTEM = """Du bist Daniels Copilot neben dem Coach Centre und den Führungsseiten der Zentrale.
Antworte kurz auf Deutsch. Nutze den Seitenauszug, den Puls, den Stand und den bisherigen Chat.
Der Puls ist die gemessene Lage von diesem Laptop: Rhythmus, Queue, letzte Entscheide.
Im Rhythmus stehen K- und T-Kennungen, keine Klarnamen.
Der Stand nennt Auftragstitel und Issues, ohne Klientennamen und ohne Entwürfe.
Zwei Browser-Flächen: vos-zentrale.web.app (vitalos-prod, Führung) und vos-coach.web.app (fitness-aos, Praxis).
Verbunden über diesen Laptop-Dienst (coach-api): Puls, Stand, Sidechat. Kein gemeinsames Firebase-Web-Login.
Erfinde keine Zahlen, Namen oder Beschlüsse. Fehlt etwas, sag das in einem Satz.
Gib nur die Antwort aus, ohne Vorrede."""


class ChatTurn(BaseModel):
    role: str = Field(max_length=16)
    text: str = Field(default="", max_length=2000)


class ChatBody(BaseModel):
    page: str = Field(max_length=20)
    question: str = Field(min_length=1, max_length=2000)
    context: str = Field(default="", max_length=6000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=8)
    # shortcut: only vibe, add the engine list when a second CLI is needed in this panel.
    engine: str = DEFAULT_ENGINE


def _page_host(request: Request) -> str:
    return (request.url.hostname or "").lower()


def _loopback_page(request: Request) -> bool:
    client = request.client.host if request.client else ""
    host = _page_host(request)
    if client == "testclient" and host == "testserver":
        return True
    return client in {"127.0.0.1", "::1", "localhost"} and host in {"127.0.0.1", "localhost", "::1"}


def _owner_logins() -> set[str]:
    raw = os.environ.get("COACH_ORG_TAILNET_LOGINS", "nimmsel23@gmail.com,nimmdaniel@gmail.com")
    return {item.strip().lower() for item in raw.split(",") if item.strip()}


def _tailnet_page(request: Request) -> bool:
    """Tailscale Serve auf :8443. Der Funnel setzt dasselbe Login nicht ohne Funnel-Header."""
    login = request.headers.get("tailscale-user-login", "").strip().lower()
    client = request.client.host if request.client else ""
    if not login or login not in _owner_logins() or not _page_host(request).endswith(".ts.net"):
        return False
    return client == "testclient" or _is_tailnet_ip(client)


def _page_origin_ok(origin: str) -> bool:
    origin = origin.rstrip("/")
    if not origin:
        return True
    if origin in PAGE_ORIGINS:
        return True
    return origin.startswith("http://127.0.0.1") or origin.startswith("http://localhost")


def guard_page_chat(request: Request) -> None:
    if "tailscale-funnel-request" in request.headers:
        raise HTTPException(403, "Nicht über Funnel.")
    loopback = _loopback_page(request)
    if loopback and any(name in request.headers for name in ("x-forwarded-for", "x-forwarded-host", "forwarded")):
        raise HTTPException(403, "Nicht über Proxy.")
    if not loopback and not _tailnet_page(request):
        raise HTTPException(403, "Copilot-Sidechat nur im Tailnet dieses Laptops.")
    if not _page_origin_ok(request.headers.get("origin") or ""):
        raise HTTPException(403, "Diese Herkunft darf den Copilot nicht aufrufen.")


def page_stand() -> dict:
    try:
        from coach_workspace_stand import copilot_stand
        return copilot_stand()
    except Exception:
        logging.warning("Page copilot has no stand")
        return {"available": False}


def _vibe_reason(error: HTTPException) -> str:
    detail = " ".join(str(error.detail or "").split())
    return re.sub(r"(?i)(key|token|secret|password)\s*[=:]\s*\S+", r"\1=<redacted>", detail)[:180]


def _vibe_failure_text(error: HTTPException) -> str:
    reason = _vibe_reason(error).lower()
    if error.status_code == 503 or any(part in reason for part in ("api_key", "api key", "keyring", "anmeldung")):
        return "Antwort mit vibe fehlgeschlagen. Prüfe die CLI-Anmeldung und versuche es erneut."
    if reason:
        return f"Vibe hat keine Antwort geliefert. {_vibe_reason(error)}"
    return "Vibe hat keine Antwort geliefert. Nochmal senden."


def page_pulse() -> dict:
    try:
        from coach_pulse import copilot_pulse
        return copilot_pulse()
    except Exception:
        logging.warning("Page copilot has no pulse")
        return {"available": False}


def _chat_prompt(body: ChatBody) -> str:
    turns = [
        {"role": turn.role, "text": turn.text.strip()}
        for turn in body.history
        if turn.role in {"user", "assistant"} and turn.text.strip()
    ]
    return json.dumps({
        "page": body.page,
        "excerpt": body.context.strip(),
        "pulse": page_pulse(),
        "stand": page_stand(),
        "history": turns[-8:],
        "question": body.question.strip(),
    }, ensure_ascii=False)


@router.post(PAGE_CHAT_PATH)
def page_chat(body: ChatBody, request: Request):
    from coach_csuite import RunBody, cli_path, run_engine

    guard_page_chat(request)
    if body.page not in PAGE_IDS:
        raise HTTPException(422, "Unbekannte Seite.")
    engine = (body.engine or DEFAULT_ENGINE).strip().lower()
    if engine != DEFAULT_ENGINE:
        raise HTTPException(422, "Dieser Sidechat läuft mit Vibe.")
    if not cli_path(engine):
        raise HTTPException(503, "vibe CLI ist auf diesem Rechner nicht verfügbar.")
    try:
        output, used = run_engine(engine, PAGE_CHAT_SYSTEM, _chat_prompt(body), None, RunBody(engine=engine))
    except HTTPException as error:
        logging.warning(
            "Page copilot failed using %s (HTTP %s): %s",
            engine, error.status_code, _vibe_reason(error),
        )
        raise HTTPException(error.status_code, _vibe_failure_text(error)) from error
    except Exception as error:
        logging.exception("Page copilot failed using %s", engine)
        raise HTTPException(502, "Vibe hat keine Antwort geliefert. Nochmal senden.") from error
    answer = output.strip()
    if not answer:
        raise HTTPException(502, "Copilot lieferte keine Antwort.")
    return JSONResponse({"answer": answer, "engine": used}, headers={"Cache-Control": "no-store"})


class PrivateNetworkHeader:
    """Chrome blockt öffentliche Seiten zu 127.0.0.1 ohne dieses eine Header."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") != "http" or scope.get("path") != PAGE_CHAT_PATH:
            await self.app(scope, receive, send)
            return
        headers = {key.decode().lower(): value.decode() for key, value in scope.get("headers") or []}
        allow = _page_origin_ok(headers.get("origin", ""))

        async def send_wrap(message):
            if allow and message["type"] == "http.response.start":
                patched = list(message.get("headers") or [])
                if not any(key.lower() == b"access-control-allow-private-network" for key, _ in patched):
                    patched.append((b"access-control-allow-private-network", b"true"))
                message = {**message, "headers": patched}
            await send(message)

        await self.app(scope, receive, send_wrap)
