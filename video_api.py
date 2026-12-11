"""Video-Control API hinter /videos/api — optionaler Server-Pfad der 6Pack-Videos-PWA.

Firestore/Storage bleibt der primäre Sync; die PWA funktioniert auch ohne diese
Routen vollständig. Sie sind der Turbo, wenn die PWA über Tailnet/localhost
läuft: Health-Check, lokaler Clip-Cache und ffmpeg-Schnitt am Rechner statt im
Handy-Browser. Keine Firebase-Credentials hier — der Client schickt die
kurzlebige Storage-Download-URL selbst mit. Der Download akzeptiert nur
öffentliche http(s)-Ziele (kein SSRF in Tailnet/Intranet).
"""
from __future__ import annotations

import hashlib
import ipaddress
import os
import shutil
import socket
import subprocess
from pathlib import Path

import httpx
from fastapi import APIRouter, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

router = APIRouter()

# Grenzen wie im 6Pack-Client (exerciseVideo.js): Quellen bis 1 GiB, Schnitte bis 60 s.
MAX_SOURCE_BYTES = 1024 * 1024 * 1024
MAX_CLIP_SECONDS = 60.0
DOWNLOAD_TIMEOUT_SECONDS = 300
CUT_TIMEOUT_SECONDS = 300
CACHE_LIMIT_BYTES = 2 * 1024 * 1024 * 1024
CACHE_LIMIT_FILES = 40


def cache_root() -> Path:
    return Path(os.environ.get("COACH_VIDEO_CACHE", str(Path.home() / ".cache" / "coach" / "video-control")))


def public_http_url(url: str) -> httpx.URL:
    try:
        parsed = httpx.URL(url)
    except Exception:
        raise HTTPException(status_code=400, detail="Ungültige URL.")
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(status_code=400, detail="Nur http(s)-URLs.")
    try:
        infos = socket.getaddrinfo(parsed.host, None)
    except OSError:
        raise HTTPException(status_code=400, detail="Host nicht auflösbar.")
    forbidden = ipaddress.ip_network("100.64.0.0/10")  # CGNAT/Tailscale-Bereich
    for info in infos:
        address = ipaddress.ip_address(info[4][0])
        if (address.is_private or address.is_loopback or address.is_link_local
                or address.is_reserved or address.is_multicast or address in forbidden):
            raise HTTPException(status_code=400, detail="Interne Adressen sind nicht erlaubt.")
    return parsed


def _prune_cache(root: Path, keep: Path) -> None:
    files = [path for path in root.glob("*") if path.is_file() and path != keep]
    files.sort(key=lambda path: path.stat().st_mtime)
    total = sum(path.stat().st_size for path in files) + keep.stat().st_size
    for path in files:
        if total <= CACHE_LIMIT_BYTES and len(files) < CACHE_LIMIT_FILES:
            break
        total -= path.stat().st_size
        files.remove(path)
        path.unlink(missing_ok=True)


def fetch_to_cache(url: str, suffix: str = ".mp4") -> Path:
    """Lädt die Quelle einmalig in den lokalen Cache; wiederholte Aufrufe derselben
    URL treffen auf die vorhandene Datei (dedupliziert über den URL-Hash)."""
    root = cache_root()
    root.mkdir(parents=True, exist_ok=True)
    target = root / f"{hashlib.sha256(url.encode()).hexdigest()}{suffix}"
    if target.is_file() and target.stat().st_size > 0:
        return target
    temp = target.with_suffix(".part")
    downloaded = 0
    try:
        with httpx.Client(timeout=httpx.Timeout(DOWNLOAD_TIMEOUT_SECONDS), follow_redirects=True) as client:
            with client.stream("GET", url) as response:
                response.raise_for_status()
                with temp.open("wb") as handle:
                    for chunk in response.iter_bytes(chunk_size=1024 * 1024):
                        downloaded += len(chunk)
                        if downloaded > MAX_SOURCE_BYTES:
                            raise HTTPException(status_code=413, detail="Quelle ist größer als 1 GiB.")
                        handle.write(chunk)
        if downloaded == 0:
            raise HTTPException(status_code=502, detail="Quelle ist leer.")
        temp.replace(target)
    except HTTPException:
        temp.unlink(missing_ok=True)
        raise
    except Exception as error:
        temp.unlink(missing_ok=True)
        raise HTTPException(status_code=502, detail=f"Download fehlgeschlagen: {error}") from error
    _prune_cache(root, target)
    return target


def cached_path(file_id: str) -> Path:
    if not file_id or len(file_id) > 80 or not all(char in "0123456789abcdef-cut" for char in file_id):
        raise HTTPException(status_code=400, detail="Ungültige Cache-ID.")
    path = cache_root() / f"{file_id}.mp4"
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Nicht im Cache.")
    return path


def run_ffmpeg(arguments: list[str]) -> None:
    try:
        result = subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *arguments],
            capture_output=True, timeout=CUT_TIMEOUT_SECONDS, check=False,
        )
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="ffmpeg ist auf dem Server nicht installiert.")
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=504, detail="Schnitt hat zu lange gedauert.")
    if result.returncode != 0:
        detail = result.stderr.decode(errors="replace").strip()[-400:] or "Unbekannter ffmpeg-Fehler."
        raise HTTPException(status_code=500, detail=f"Schnitt fehlgeschlagen: {detail}")


def probe_duration(path: Path) -> float:
    try:
        result = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
            capture_output=True, timeout=60, check=True,
        )
        duration = float(__import__("json").loads(result.stdout)["format"]["duration"])
    except Exception:
        return 0.0
    return duration


class CacheRequest(BaseModel):
    url: str
    name: str | None = None


class CutRequest(BaseModel):
    url: str
    start: float
    end: float
    exact: bool = True


@router.get("/videos/api/exercise-videos")
def list_exercise_videos(authorization: str = Header(default="")):
    """Alle exerciseVideos-Dokumente aus Firestore (Service-Account), für den
    App-Client auf localhost/Tailnet — statt Direkt-Subscription auf Firestore."""
    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(status_code=401, detail="Bearer-Token fehlt.")
    try:
        from firebase_admin import auth as admin_auth
        from backend.fitness.firestore._db import get_db, ts
        admin_auth.verify_id_token(token)
        docs = get_db().collection("exerciseVideos").stream()
        videos = []
        for item in docs:
            data = item.to_dict() or {}
            created = data.pop("createdAt", None)
            videos.append({"id": item.id, **data, "createdAt": ts(created) or ""})
        return {"videos": videos}
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=401, detail=f"Token ungültig: {error}") from error


@router.get("/videos/api/health")
def health() -> dict:
    root = cache_root()
    files = [path for path in root.glob("*") if path.is_file()] if root.is_dir() else []
    return {
        "ok": True,
        "ffmpeg": shutil.which("ffmpeg") is not None,
        "cache": {"files": len(files), "bytes": sum(path.stat().st_size for path in files)},
    }


@router.post("/videos/api/cache")
def cache_video(body: CacheRequest) -> dict:
    url = public_http_url(body.url)
    path = fetch_to_cache(url)
    return {"id": path.stem, "sizeBytes": path.stat().st_size, "name": body.name or path.name}


@router.get("/videos/api/cache/{file_id}")
def cached_video(file_id: str) -> FileResponse:
    return FileResponse(cached_path(file_id), media_type="video/mp4", headers={"Cache-Control": "public, max-age=86400"})


@router.delete("/videos/api/cache/{file_id}")
def drop_cached_video(file_id: str) -> dict:
    cached_path(file_id).unlink(missing_ok=True)
    return {"ok": True}


@router.post("/videos/api/cut")
def cut_video(body: CutRequest) -> FileResponse:
    if not 0 <= body.start < body.end:
        raise HTTPException(status_code=400, detail="Ungültiger Ausschnitt.")
    if body.end - body.start > MAX_CLIP_SECONDS:
        raise HTTPException(status_code=400, detail="Der Ausschnitt darf höchstens 60 Sekunden lang sein.")
    url = public_http_url(body.url)
    source = fetch_to_cache(url)
    mode = "exact" if body.exact else "copy"
    target = cache_root() / f"{hashlib.sha256(f'{url}|{body.start}|{body.end}|{mode}'.encode()).hexdigest()}-cut.mp4"
    if not target.is_file():
        if shutil.which("ffmpeg") is None:
            raise HTTPException(status_code=503, detail="ffmpeg ist auf dem Server nicht installiert.")
        target.parent.mkdir(parents=True, exist_ok=True)
        temp = target.with_suffix(".part.mp4")
        if body.exact:
            # Neukodierung für framegenaue Grenzen, stumm, Index vorn (wie der Client-Schnitt).
            args = ["-ss", f"{body.start:.3f}", "-i", str(source), "-t", f"{body.end - body.start:.3f}",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-an",
                    "-movflags", "+faststart", str(temp)]
        else:
            args = ["-ss", f"{body.start:.3f}", "-i", str(source), "-t", f"{body.end - body.start:.3f}",
                    "-c", "copy", "-movflags", "+faststart", str(temp)]
        run_ffmpeg(args)
        temp.replace(target)
        _prune_cache(target.parent, target)
    duration = probe_duration(target) or (body.end - body.start)
    return FileResponse(target, media_type="video/mp4", headers={
        "Cache-Control": "no-store",
        "X-Duration-Seconds": f"{duration:.3f}",
    })
