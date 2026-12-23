"""Owner authentication for requests from the Zentrale web application."""
from fastapi import HTTPException, Request

ORIGINS = {
    "https://vos-zentrale.web.app",
    "https://vos-zentrale.firebaseapp.com",
    "https://vos-cto.web.app",
    "https://vos-cto.firebaseapp.com",
}
OWNER_EMAILS = {"nimmdaniel@gmail.com", "nimmsel23@gmail.com"}
PROJECT = "vitalos-prod"


def require_zentrale_owner(
    request: Request, *, allow_remote: bool = False, extra_origins: frozenset[str] = frozenset()
) -> str:
    return verified_zentrale_owner(request, allow_remote=allow_remote, extra_origins=extra_origins)["sub"]


def verified_zentrale_owner(
    request: Request, *, allow_remote: bool = False, extra_origins: frozenset[str] = frozenset()
) -> dict:
    from coach_local_plans import _is_tailnet_ip

    peer = request.client.host if request.client else ""
    if (
        "tailscale-funnel-request" in request.headers
        or request.headers.get("origin") not in (ORIGINS | extra_origins)
        or (not allow_remote and peer not in {"127.0.0.1", "::1", "localhost"} and not _is_tailnet_ip(peer))
    ):
        raise HTTPException(403, "Zentrale-Aufträge sind nur aus dem Tailnet erreichbar.")
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token or len(token) > 8192:
        raise HTTPException(401, "Zentrale-Anmeldung erforderlich.")
    from google.auth import exceptions
    from google.auth.transport.requests import Request as GoogleRequest
    from google.oauth2.id_token import verify_firebase_token

    try:
        claims = verify_firebase_token(token, GoogleRequest(), audience=PROJECT)
    except exceptions.TransportError as exc:
        raise HTTPException(503, "Firebase-Anmeldung konnte nicht geprüft werden.") from exc
    except (ValueError, exceptions.GoogleAuthError) as exc:
        raise HTTPException(401, "Zentrale-Anmeldung ungültig oder abgelaufen.") from exc
    if (
        claims.get("iss") != f"https://securetoken.google.com/{PROJECT}"
        or claims.get("email_verified") is not True
        or claims.get("email") not in OWNER_EMAILS
        or (claims.get("firebase") or {}).get("sign_in_provider") != "google.com"
        or not claims.get("sub")
    ):
        raise HTTPException(403, "Dieses Google-Konto hat keinen Zugriff auf Zentrale-Aufträge.")
    return claims
