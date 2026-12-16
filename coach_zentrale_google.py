"""Read-only Google operations delegated by an authenticated VOS owner."""

from datetime import datetime, timedelta
from typing import Annotated
from urllib.parse import quote

import httpx
from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse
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


def _google_client(request: Request, origins: frozenset[str]) -> httpx.Client:
    claims = verified_zentrale_owner(request, allow_remote=True, extra_origins=origins)
    token = request.headers.get("x-google-access-token", "")
    if not token or len(token) > 4096 or not token.isascii() or any(char.isspace() for char in token):
        raise HTTPException(401, "Google-Freigabe erforderlich.")
    client = httpx.Client(
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
        timeout=10,
        follow_redirects=False,
    )
    try:
        profile = _google_get(client, GOOGLE_USERINFO)
        if profile.get("email_verified") is not True or profile.get("email") != claims["email"]:
            raise HTTPException(403, "Bitte dasselbe Google-Konto wie in der Zentrale verwenden.")
    except Exception:
        client.close()
        raise
    return client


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
