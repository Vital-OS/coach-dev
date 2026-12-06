"""HTTP client for the Fitness session endpoint."""
import json
import os
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from click import ClickException


def request_session(uid: str, day: str, session_id: str | None = None, payload: dict | None = None) -> dict:
    base = os.environ.get("FITNESS_API", "http://127.0.0.1:9150").rstrip("/")
    params = {"date": day}
    if session_id is not None:
        params["id"] = session_id
    request = Request(
        f"{base}/session?{urlencode(params)}",
        headers={"X-User-UID": uid, "Content-Type": "application/json"},
        data=json.dumps(payload).encode() if payload is not None else None,
    )
    try:
        with urlopen(request, timeout=5) as response:
            result = json.load(response)
    except HTTPError as exc:
        raise ClickException(f"Fitness-API meldet HTTP {exc.code}.") from exc
    except (URLError, TimeoutError) as exc:
        raise ClickException(f"Fitness-API nicht erreichbar: {exc}") from exc
    except (ValueError, UnicodeError) as exc:
        raise ClickException("Ungültige JSON-Antwort der Fitness-API.") from exc
    if not isinstance(result, dict) or result.get("ok") is not True:
        raise ClickException("Fitness-API hat die Anfrage nicht bestätigt.")
    return result
