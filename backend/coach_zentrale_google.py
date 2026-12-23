"""Read-only Google operations delegated by an authenticated VOS owner."""

import json
import os
from contextlib import contextmanager
from email.message import EmailMessage
from email.utils import parseaddr
import base64
import re
from datetime import datetime, timedelta
from functools import lru_cache
from threading import Lock
from typing import Annotated, Literal
from urllib.parse import quote

import httpx
from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse
from google.auth.credentials import TokenState
from google.auth.exceptions import RefreshError, TransportError
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2.credentials import Credentials
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from coach_zentrale_auth import verified_zentrale_owner


class CalendarEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    calendarId: str = Field(min_length=1, max_length=512)
    title: str = Field(min_length=1, max_length=240)
    start: AwareDatetime
    end: AwareDatetime


class GmailChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    messageId: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,128}$")
    action: Literal["read", "unread", "draft", "send"]
    body: str = Field(default="", max_length=12000)
    confirm: bool = False


class CalendarInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    calendarId: str = Field(min_length=1, max_length=512)
    timeMin: AwareDatetime
    timeMax: AwareDatetime
    pageToken: str = Field(default="", max_length=2048)


PageToken = Annotated[str, Field(max_length=2048)]
CALENDAR_API = "https://www.googleapis.com/calendar/v3"
GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me"
GMAIL_LABELS = {role: f"VOS/{role.upper()}" for role in ("ceo", "coo", "cmo", "cpo", "cso", "cto")}
GOOGLE_USERINFO = "https://openidconnect.googleapis.com/v1/userinfo"
CALENDAR_GRANTS = {
    "nimmdaniel@gmail.com": "VOS_CALENDAR_GOOGLE_DANIEL",
    "nimmsel23@gmail.com": "VOS_CALENDAR_GOOGLE_ORG",
}
GMAIL_GRANTS = {"nimmsel23@gmail.com": "VOS_GMAIL_GOOGLE_ORG"}
GOOGLE_GRANTS = {"calendar": CALENDAR_GRANTS, "gmail": GMAIL_GRANTS}
CALENDAR_WRITE_SCOPES = frozenset({
    "https://www.googleapis.com/auth/calendar.events",
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
})
GMAIL_WRITE_SCOPES = frozenset({"https://www.googleapis.com/auth/gmail.modify"})
GOOGLE_WRITE_SCOPES = {"calendar": CALENDAR_WRITE_SCOPES, "gmail": GMAIL_WRITE_SCOPES}
_refresh_lock = Lock()

@lru_cache(maxsize=sum(map(len, GOOGLE_GRANTS.values())))
def _stored_credentials(email: str, service: str = "calendar") -> Credentials | None:
    raw = os.environ.get(GOOGLE_GRANTS[service].get(email, ""), "")
    if not raw:
        return None
    try:
        grant = json.loads(raw)
        fields = {key: grant[key] for key in ("refresh_token", "client_id", "client_secret")}
        if grant["email"] != email or not all(isinstance(value, str) and value for value in fields.values()):
            raise ValueError("Invalid calendar grant")
    except (ValueError, KeyError, TypeError):
        raise HTTPException(503, "Gespeicherte Google-Freigabe ist unvollständig.") from None
    return Credentials(token=None, token_uri="https://oauth2.googleapis.com/token", **fields)


def _offline_google_token(email: str, service: str) -> str:
    credentials = _stored_credentials(email, service)
    if not credentials:
        raise HTTPException(401, "Dauerhafte Google-Freigabe erforderlich.")
    with _refresh_lock:
        try:
            if credentials.token_state is not TokenState.FRESH:
                credentials.refresh(GoogleAuthRequest())
        except RefreshError as error:
            info = error.args[1] if len(error.args) > 1 and isinstance(error.args[1], dict) else {}
            if info.get("error") == "invalid_grant":
                raise HTTPException(401, "Gespeicherte Google-Freigabe erneut verbinden.") from None
            raise HTTPException(502, "Google konnte die Freigabe nicht erneuern.") from None
        except TransportError:
            raise HTTPException(502, "Google ist gerade nicht erreichbar.") from None
        return credentials.token


def _google_get(client: httpx.Client, url: str, params=None):
    return _google_request(client, "GET", url, params=params)


def _google_request(client: httpx.Client, method: str, url: str, *, params=None, payload=None):
    try:
        response = client.request(method, url, params=params, json=payload)
    except httpx.RequestError as error:
        raise HTTPException(502, "Google ist gerade nicht erreichbar.") from error
    if response.status_code in {401, 403, 429}:
        raise HTTPException(response.status_code, "Google hat den Zugriff abgelehnt.")
    if not response.is_success:
        raise HTTPException(502, "Google hat die Abfrage nicht bestätigt.")
    try:
        return response.json()
    except ValueError as error:
        raise HTTPException(502, "Google hat keine lesbare Antwort geliefert.") from error


@contextmanager
def _google_client(request: Request, origins: frozenset[str], *, service: str = "calendar", stored_only: bool = False):
    claims = verified_zentrale_owner(request, allow_remote=True, extra_origins=origins)
    token = "" if stored_only else request.headers.get("x-google-access-token", "")
    if not token:
        token = _offline_google_token(claims["email"], service)
    if not token or len(token) > 4096 or not token.isascii() or any(char.isspace() for char in token):
        raise HTTPException(401, "Google-Freigabe erforderlich.")
    with httpx.Client(
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
        timeout=10,
        follow_redirects=False,
    ) as client:
        profile = _google_get(client, GOOGLE_USERINFO)
        if profile.get("email_verified") is not True or profile.get("email") != claims["email"]:
            raise HTTPException(403, "Bitte dasselbe Google-Konto wie in der Zentrale verwenden.")
        yield client


def _calendar_path(calendar_id: str) -> str:
    if calendar_id in {".", ".."} or any(char in calendar_id for char in "/\\"):
        raise HTTPException(422, "Ungültige Kalenderkennung.")
    return f"{CALENDAR_API}/calendars/{quote(calendar_id, safe='')}/events"


def _require_window(start: datetime, end: datetime) -> None:
    if not timedelta(0) < end - start <= timedelta(days=370):
        raise HTTPException(422, "Der Kalenderzeitraum ist ungültig.")


def install_google_routes(router) -> None:
    calendar_origins = frozenset(
        f"https://vos-{role}.{host}" for role in ("ceo", "coo") for host in ("web.app", "firebaseapp.com")
    )

    @router.get("/zentrale/google/calendar/list")
    def list_calendars(request: Request, pageToken: PageToken = ""):
        with _google_client(request, calendar_origins) as google:
            result = _google_get(google, CALENDAR_API + "/users/me/calendarList", {
                "maxResults": 250,
                "showHidden": "false",
                "fields": "items(id,summary,primary,selected,accessRole,backgroundColor),nextPageToken",
                **({"pageToken": pageToken} if pageToken else {}),
            })
        return JSONResponse(result, headers={"Cache-Control": "private, no-store"})

    @router.post("/zentrale/google/calendar/events")
    def list_events(request: Request, body: CalendarInput):
        _require_window(body.timeMin, body.timeMax)
        with _google_client(request, calendar_origins) as google:
            result = _google_get(google, _calendar_path(body.calendarId), {
                "timeMin": body.timeMin.isoformat(),
                "timeMax": body.timeMax.isoformat(),
                "timeZone": "Europe/Vienna",
                "singleEvents": "true",
                "orderBy": "startTime",
                "showDeleted": "false",
                "maxResults": 250,
                "fields": "items(id,iCalUID,summary,start,end,status,transparency,htmlLink,location,attendees(self,responseStatus)),nextPageToken",
                **({"pageToken": body.pageToken} if body.pageToken else {}),
            })
        return JSONResponse(result, headers={"Cache-Control": "private, no-store"})


    def write_calendar(request: Request, body: CalendarEntry, event_id: str | None = None):
        _require_window(body.start, body.end)
        summary = body.title.strip()
        if not summary:
            raise HTTPException(422, "Ein Termintitel ist erforderlich.")
        url = _calendar_path(body.calendarId)
        if event_id is not None:
            url += "/" + event_id
        with _google_client(request, calendar_origins, stored_only=True) as google:
            saved = _google_request(google, "PATCH" if event_id else "POST", url, params={
                "sendUpdates": "none", "fields": "id,summary,start,end,htmlLink",
            }, payload={
                "summary": summary,
                "start": {"dateTime": body.start.isoformat()},
                "end": {"dateTime": body.end.isoformat()},
            })
        return JSONResponse(saved, headers={"Cache-Control": "private, no-store"})

    @router.post("/zentrale/google/calendar/write")
    def create_event(request: Request, body: CalendarEntry):
        return write_calendar(request, body)

    @router.patch("/zentrale/google/calendar/write/{event_id}")
    def change_event(request: Request, event_id: str, body: CalendarEntry):
        if not re.fullmatch(r"[a-zA-Z0-9_-]{1,1024}", event_id):
            raise HTTPException(422, "Ungültige Termin-ID.")
        return write_calendar(request, body, event_id)

    def label_id(google, role):
        target = GMAIL_LABELS[role]
        data = _google_get(google, GMAIL_API + "/labels", {"fields": "labels(id,name)"})
        for label in data.get("labels", []):
            if label["name"] == target:
                return label["id"]
        raise HTTPException(404, f"Gmail-Label {target} fehlt.")

    def role_origins(role):
        if role not in GMAIL_LABELS:
            raise HTTPException(404, "Unbekannter Desk.")
        return frozenset(f"https://vos-{role}.{host}" for host in ("web.app", "firebaseapp.com"))

    @router.get("/zentrale/google/gmail/{role}")
    def read_mail(request: Request, role: str):
        with _google_client(request, role_origins(role), service="gmail", stored_only=True) as google:
            label = label_id(google, role)
            result = _google_get(google, GMAIL_API + "/messages", {
                "labelIds": label, "maxResults": 20,
                "fields": "messages(id,threadId),nextPageToken,resultSizeEstimate",
            })
            messages = [
                _google_get(google, GMAIL_API + "/messages/" + item["id"], [
                    ("format", "metadata"), ("metadataHeaders", "From"), ("metadataHeaders", "Subject"),
                    ("fields", "id,threadId,internalDate,labelIds,payload(headers)"),
                ])
                for item in result.get("messages", [])
            ]
        return JSONResponse({"messages": messages, "more": bool(result.get("nextPageToken"))},
                            headers={"Cache-Control": "private, no-store"})

    @router.post("/zentrale/google/gmail/{role}")
    def change_mail(request: Request, role: str, body: GmailChange):
        if body.action == "send" and not body.confirm:
            raise HTTPException(422, "Bitte den Versand ausdrücklich bestätigen.")
        if body.action in {"draft", "send"} and not body.body.strip():
            raise HTTPException(422, "Die Antwort enthält keinen Text.")
        with _google_client(request, role_origins(role), service="gmail", stored_only=True) as google:
            label = label_id(google, role)
            url = GMAIL_API + "/messages/" + body.messageId
            message = _google_get(google, url, [
                ("format", "metadata"), ("metadataHeaders", "From"), ("metadataHeaders", "Reply-To"),
                ("metadataHeaders", "Subject"), ("metadataHeaders", "Message-ID"), ("metadataHeaders", "References"),
                ("fields", "threadId,labelIds,payload(headers)"),
            ])
            if label not in message.get("labelIds", []):
                raise HTTPException(404, "Nachricht gehört nicht zu diesem Desk.")
            if body.action in {"read", "unread"}:
                field = "removeLabelIds" if body.action == "read" else "addLabelIds"
                saved = _google_request(google, "POST", url + "/modify", payload={field: ["UNREAD"]})
            else:
                headers = {row["name"].lower(): row["value"] for row in message.get("payload", {}).get("headers", [])}
                address = parseaddr(headers.get("reply-to") or headers.get("from", ""))[1]
                if not address or "@" not in address:
                    raise HTTPException(422, "Die Originalnachricht hat keine gültige Antwortadresse.")
                reply = EmailMessage()
                reply["To"] = address
                subject = headers.get("subject", "")
                reply["Subject"] = subject if subject.lower().startswith("re:") else "Re: " + subject
                if headers.get("message-id"):
                    reply["In-Reply-To"] = headers["message-id"]
                    reply["References"] = " ".join(filter(None, (headers.get("references"), headers["message-id"])))
                reply.set_content(body.body)
                data = {"threadId": message["threadId"], "raw": base64.urlsafe_b64encode(reply.as_bytes()).decode()}
                if body.action == "draft":
                    saved = _google_request(google, "POST", GMAIL_API + "/drafts", payload={"message": data})
                else:
                    saved = _google_request(google, "POST", GMAIL_API + "/messages/send", payload=data)
        return JSONResponse({"id": saved["id"], "action": body.action}, headers={"Cache-Control": "private, no-store"})
