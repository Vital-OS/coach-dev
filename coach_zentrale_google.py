"""Read-only Google operations delegated by an authenticated VOS owner."""

import json
import os
from contextlib import contextmanager
from datetime import datetime, timedelta
from functools import lru_cache
from threading import Lock
from typing import Annotated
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


class CalendarInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    calendarId: str = Field(min_length=1, max_length=512)
    timeMin: AwareDatetime
    timeMax: AwareDatetime
    pageToken: str = Field(default="", max_length=2048)


PageToken = Annotated[str, Field(max_length=2048)]
CALENDAR_API = "https://www.googleapis.com/calendar/v3"
GOOGLE_USERINFO = "https://openidconnect.googleapis.com/v1/userinfo"
CALENDAR_GRANTS = {
    "nimmdaniel@gmail.com": "VOS_CALENDAR_GOOGLE_DANIEL",
    "nimmsel23@gmail.com": "VOS_CALENDAR_GOOGLE_ORG",
}
_refresh_lock = Lock()

@lru_cache(maxsize=len(CALENDAR_GRANTS))
def _stored_credentials(email: str) -> Credentials | None:
    raw = os.environ.get(CALENDAR_GRANTS.get(email, ""), "")
    if not raw:
        return None
    try:
        grant = json.loads(raw)
        fields = {key: grant[key] for key in ("refresh_token", "client_id", "client_secret")}
        if grant["email"] != email or not all(isinstance(value, str) and value for value in fields.values()):
            raise ValueError("Invalid calendar grant")
    except (ValueError, KeyError, TypeError):
        raise HTTPException(503, "Gespeicherte Kalenderfreigabe ist unvollständig.") from None
    return Credentials(token=None, token_uri="https://oauth2.googleapis.com/token", **fields)


def _offline_calendar_token(email: str) -> str:
    credentials = _stored_credentials(email)
    if not credentials:
        raise HTTPException(401, "Dauerhafte Kalenderfreigabe erforderlich.")
    with _refresh_lock:
        try:
            if credentials.token_state is not TokenState.FRESH:
                credentials.refresh(GoogleAuthRequest())
        except RefreshError as error:
            info = error.args[1] if len(error.args) > 1 and isinstance(error.args[1], dict) else {}
            if info.get("error") == "invalid_grant":
                raise HTTPException(401, "Gespeicherte Kalenderfreigabe erneut verbinden.") from None
            raise HTTPException(502, "Google konnte die Kalenderfreigabe nicht erneuern.") from None
        except TransportError:
            raise HTTPException(502, "Google ist gerade nicht erreichbar.") from None
        return credentials.token


def _google_get(client: httpx.Client, url: str, params=None):
    try:
        response = client.get(url, params=params)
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
def _google_client(request: Request, origins: frozenset[str]):
    claims = verified_zentrale_owner(request, allow_remote=True, extra_origins=origins)
    token = request.headers.get("x-google-access-token", "")
    if not token:
        token = _offline_calendar_token(claims["email"])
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
