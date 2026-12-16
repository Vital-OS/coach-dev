"""Enroll one authorized VOS owner for persistent Calendar reads."""

import argparse
import base64
import hashlib
import json
import secrets
import subprocess
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

import httpx

from coach_zentrale_google import CALENDAR_GRANTS, GOOGLE_USERINFO

READ_SCOPES = {
    "https://www.googleapis.com/auth/calendar.events.readonly",
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
}
IDENTITY_SCOPES = {"openid", "email", "https://www.googleapis.com/auth/userinfo.email"}
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"


def authorize(config, email):
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    nonce = secrets.token_urlsafe(32)
    result = {}

    class Callback(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            request = urlsplit(self.path)
            fields = parse_qs(request.query)
            if request.path != "/callback" or not secrets.compare_digest(
                fields.get("state", [""])[0], nonce
            ):
                self.send_error(404)
                return
            result["code"] = fields.get("code", [""])[0]
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write("Google-Antwort erhalten. Du kannst dieses Fenster schließen.".encode())

    with HTTPServer(("127.0.0.1", 0), Callback) as server:
        server.timeout = 1
        redirect = f"http://127.0.0.1:{server.server_port}/callback"
        url = "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
            "client_id": config["client_id"],
            "redirect_uri": redirect,
            "response_type": "code",
            "access_type": "offline",
            "include_granted_scopes": "false",
            "prompt": "consent",
            "scope": " ".join(sorted(READ_SCOPES | IDENTITY_SCOPES)),
            "login_hint": email,
            "state": nonce,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        })
        if not webbrowser.open(url):
            print("Google-Freigabe im lokalen Browser öffnen:", url, flush=True)
        else:
            print("Google-Freigabe im lokalen Browser bestätigen.", flush=True)
        deadline = time.monotonic() + 300
        while "code" not in result and time.monotonic() < deadline:
            server.handle_request()
    if not result.get("code"):
        raise SystemExit("Keine Google-Freigabe erhalten. Es wurde kein Secret geschrieben.")

    with httpx.Client(timeout=15, follow_redirects=False) as client:
        response = client.post(GOOGLE_TOKEN, data={
            "code": result["code"], "code_verifier": verifier, "redirect_uri": redirect,
            "client_id": config["client_id"], "client_secret": config["client_secret"],
            "grant_type": "authorization_code",
        })
        if not response.is_success:
            raise SystemExit(f"Google hat den Code-Austausch abgelehnt (HTTP {response.status_code}).")
        tokens = response.json()
        granted = set(tokens.get("scope", "").split())
        if not READ_SCOPES <= granted <= (READ_SCOPES | IDENTITY_SCOPES) or not tokens.get("refresh_token"):
            raise SystemExit("Google lieferte keinen auf Kalenderlesen begrenzten dauerhaften Grant.")
        who = client.get(GOOGLE_USERINFO, headers={"Authorization": "Bearer " + tokens["access_token"]})
        if not who.is_success or who.json().get("email") != email or who.json().get("email_verified") is not True:
            raise SystemExit("Die Google-Freigabe gehört zu einem anderen Konto.")
    return {
        "email": email, "client_id": config["client_id"], "client_secret": config["client_secret"],
        "refresh_token": tokens["refresh_token"],
    }


def save_grant(args, grant):
    name = CALENDAR_GRANTS[args.email]
    gcloud = ["gcloud", f"--account={args.gcloud_account}", "--quiet"]
    project = f"--project={args.project}"
    probe = subprocess.run(
        [*gcloud, "secrets", "describe", name, project], capture_output=True, text=True
    )
    if probe.returncode == 0:
        command = [*gcloud, "secrets", "versions", "add", name, project, "--data-file=-"]
    elif "NOT_FOUND" in probe.stderr or "not found" in probe.stderr.lower():
        command = [*gcloud, "secrets", "create", name, project, "--data-file=-", "--replication-policy=automatic"]
    else:
        raise SystemExit("Die Cloud-Berechtigung für das Kalender-Secret konnte nicht geprüft werden.")
    subprocess.run(command, input=json.dumps(grant), text=True, check=True)
    print("Einmalige Kalenderfreigabe gespeichert:", name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--email", required=True, choices=CALENDAR_GRANTS)
    parser.add_argument("--credentials", required=True, type=Path, help="Desktop-OAuth-Client-JSON")
    parser.add_argument("--project", default="fitness-aos")
    parser.add_argument("--gcloud-account", default="nimmdaniel@gmail.com")
    args = parser.parse_args()
    config = json.loads(args.credentials.read_bytes()).get("installed")
    if not isinstance(config, dict) or not config.get("client_id") or not config.get("client_secret"):
        raise SystemExit("Eine Google-Desktop-OAuth-Client-Datei ist erforderlich.")
    save_grant(args, authorize(config, args.email))


if __name__ == "__main__":
    main()
