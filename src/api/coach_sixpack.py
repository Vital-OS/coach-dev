"""6Pack-Archiv pro Klient: Firestore -> ~/.aos/coach/clients/<uid>/6pack.jsonl.gz.

Liest per Admin-SDK (Coach-Sicht, ohne Browser-Login) alles, was die 6Pack-App
in Firestore ablegt, und schreibt es chronologisch als JSONL (gzip, eine Zeile
pro Ereignis):

  users/{uid}/meta/sixpack                  Programm-Fortschritt  -> day_completed + program
  fitness/{uid}/sessions/*   (6Pack)        volle Einheiten       -> session
  fitness/{uid}/workoutIndex/*.entries.*    ältere Einheiten als  -> session_index
                                            Kurzfassung (nur wenn die volle Session fehlt)

Selfies (sixpackSelfies/*) werden bewusst nicht gelesen: nur der Eigentümer darf sie.
Änderungen werden zusammengeführt. Vorstände bleiben lokal in 6pack-history/.
"""
from __future__ import annotations

import fcntl
import gzip
import json
import logging
import os
import re
import tempfile
from datetime import date as date_cls, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse

log = logging.getLogger("coach.sixpack")
router = APIRouter(prefix="/api/coach/sixpack")

ARCHIVE_NAME = "6pack.jsonl.gz"
UID_RE = re.compile(r"[\w-]{1,128}", re.ASCII)
DAYS_PER_WEEK = 7
# Reihenfolge bei gleichem Zeitstempel: Tag abgehakt -> Einheit -> Stand
_ORDER = {"day_completed": 0, "session": 1, "session_index": 1, "program": 2}


PROJECT = os.getenv("FIREBASE_FITNESS_PROJECT", "fitness-aos")
_db = None


def clients_root() -> Path:
    base = os.getenv("COACH_DATA_DIR", str(Path.home() / ".aos" / "coach"))
    return Path(os.getenv("COACH_SIXPACK_ARCHIVE_DIR", str(Path(base) / "clients")))


def load_registry() -> dict[str, dict]:
    """uid -> {name, slug} aus ~/Klienten/*/client.json (firebase_uid / firebase_uids)."""
    root = Path(os.getenv("COACH_KLIENTEN_DIR", str(Path.home() / "Klienten")))
    registry: dict[str, dict] = {}
    if not root.is_dir():
        return registry
    for slug_dir in sorted(root.iterdir()):
        cfg_path = slug_dir / "client.json"
        if not slug_dir.is_dir() or slug_dir.name.startswith("_") or not cfg_path.is_file():
            continue
        try:
            cfg = json.loads(cfg_path.read_text())
        except (OSError, ValueError):
            continue
        uids = set(cfg.get("firebase_uids") or [])
        uids.add(cfg.get("firebase_uid") or cfg.get("uid"))
        for uid in filter(None, uids):
            registry[uid] = {"name": cfg.get("name") or slug_dir.name, "slug": slug_dir.name}
    return registry


def archive_path(uid: str) -> Path:
    return clients_root() / uid / ARCHIVE_NAME


def _json_default(value: Any) -> Any:
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _plain(value: Any) -> Any:
    """Firestore-Werte (Timestamps u. ä.) in reines JSON überführen."""
    return json.loads(json.dumps(value, default=_json_default, ensure_ascii=False))


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):  # updatedAt aus dem Client: Millisekunden
        return datetime.fromtimestamp(value / 1000, tz=timezone.utc).isoformat()
    return value.isoformat() if hasattr(value, "isoformat") else str(value)


def _source_app(session: dict) -> str | None:
    source = session.get("source")
    return source if isinstance(source, str) else (source or {}).get("app")


def is_sixpack(session: dict) -> bool:
    return _source_app(session) == "sixpack" or (session.get("program") or {}).get("id") == "sixpack"


def _session_ts(session: dict) -> str:
    gate = session.get("sessionGate") or {}
    return gate.get("endedAt") or gate.get("startedAt") or _iso(session.get("saved_at")) or ""


def _event_order(e):
    return (str(e.get("date") or ""), str(e.get("ts") or ""), _ORDER[e["type"]], str(e.get("id") or e.get("day") or ""))


def build_events(uid: str, program: dict | None, sessions: list[dict], index_entries: list[dict]) -> list[dict]:
    """Alle Ereignisse eines Klienten, chronologisch (Datum, Zeitstempel, Art)."""
    events: list[dict] = []
    seen_ids = {s["_docId"] for s in sessions}

    for day, done_on in sorted((program or {}).get("completedOn", {}).items(), key=lambda kv: int(kv[0])):
        day_no = int(day)
        events.append({
            "type": "day_completed", "uid": uid, "date": done_on, "ts": "",
            "day": day_no, "week": (day_no - 1) // DAYS_PER_WEEK + 1, "dayInWeek": (day_no - 1) % DAYS_PER_WEEK + 1,
        })

    for s in sessions:
        doc_id = s.pop("_docId")
        events.append({
            "type": "session", "uid": uid, "id": doc_id,
            "date": s.get("date") or doc_id.split("__")[0], "ts": _session_ts(s), "data": s,
        })

    for entry in index_entries:
        if entry["id"] in seen_ids:
            continue
        events.append({
            "type": "session_index", "uid": uid, "id": entry["id"],
            "date": entry.get("date") or entry["id"].split("__")[0], "ts": entry.get("startedAt") or "", "data": entry,
        })

    events.sort(key=_event_order)
    if program is not None:  # aktueller Stand immer als letzte Zeile, unabhängig von Zeitstempeln
        events.append({
            "type": "program", "uid": uid, "date": (program.get("lastCompletedOn") or ""),
            "ts": _iso(program.get("saved_at")) or _iso(program.get("updatedAt")) or "", "data": program,
        })
    return events


def fetch_client(db, uid: str) -> list[dict]:
    """Liest die 6Pack-Daten eines Klienten aus Firestore (read-only)."""
    program_snap = db.collection("users").document(uid).collection("meta").document("sixpack").get()
    program = _plain(program_snap.to_dict()) if program_snap.exists else None

    fitness = db.collection("fitness").document(uid)
    sessions = []
    for snap in fitness.collection("sessions").stream():
        data = _plain(snap.to_dict() or {})
        if is_sixpack(data):
            data["_docId"] = snap.id
            sessions.append(data)

    index_entries = []
    for snap in fitness.collection("workoutIndex").stream():
        for doc_id, entry in ((snap.to_dict() or {}).get("entries") or {}).items():
            entry = _plain(entry)
            if isinstance(entry, dict) and is_sixpack(entry):
                index_entries.append({**entry, "id": entry.get("id") or doc_id})

    return build_events(uid, program, sessions, index_entries)


def fetch_client_status(db, uid: str) -> str:
    """'client' (zahlend, wird gemeldet) oder 'friend' (Freund/Test, nur Anzeige).
    Quelle ist dieselbe wie im Coach-Tab: fitness/{uid}/profile/metadata.clientStatus.
    Fehlt der Wert, gilt 'friend' - im Zweifel lieber keine Meldung."""
    snap = db.collection("fitness").document(uid).collection("profile").document("metadata").get()
    status = (snap.to_dict() or {}).get("clientStatus") if snap.exists else None
    return "client" if status == "client" else "friend"


def meta_path(uid: str) -> Path:
    return archive_path(uid).with_name("6pack.meta.json")


def read_status(uid: str) -> str:
    try:
        return json.loads(meta_path(uid).read_text()).get("clientStatus", "friend")
    except (OSError, ValueError):
        return "friend"


def write_archive(uid: str, events: list[dict]) -> Path:
    """Atomar schreiben: temp-Datei im Zielordner, dann replace."""
    path = archive_path(uid)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".6pack-", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as gz:
            for event in events:
                gz.write((json.dumps(event, ensure_ascii=False, default=_json_default) + "\n").encode("utf-8"))
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise
    return path


def read_archive(uid: str) -> list[dict]:
    path = archive_path(uid)
    if not path.is_file():
        return []
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        return [json.loads(line) for line in fh if line.strip()]


def merge_events(previous: list[dict], incoming: list[dict]) -> list[dict]:
    """Eine Einheit je Dokument, ein Abschluss je Programmtag und Datum."""
    sessions, days = {}, {}
    program = None
    for event in previous + incoming:
        kind = event["type"]
        if kind == "program":
            program = event
        elif kind == "day_completed":
            days[event["day"], event["date"]] = event
        elif kind in ("session", "session_index"):
            key = event["id"]
            if kind == "session" or sessions.get(key, {}).get("type") != "session":
                sessions[key] = event
        else:
            raise ValueError(f"Unbekannter Archivtyp {kind}")
    events = [*days.values(), *sessions.values()]
    events.sort(key=_event_order)
    if program is not None:
        events.append(program)
    return events


def update_archive(uid: str, incoming: list[dict]) -> list[dict]:
    path = archive_path(uid)
    previous = read_archive(uid)
    merged = merge_events(previous, incoming)
    if previous != merged:
        if path.exists():
            history = path.parent / "6pack-history"
            history.mkdir(mode=0o700, exist_ok=True)
            # Der atomare Austausch lässt den alten Inode unverändert.
            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
            os.link(path, history / f"{stamp}.jsonl.gz")
        write_archive(uid, merged)
    return merged


def _minutes(event: dict) -> int | None:
    data = event.get("data") or {}
    gate = data.get("sessionGate") or data
    try:
        start, end = (datetime.fromisoformat(str(gate[k]).replace("Z", "+00:00"))
                      for k in ("startedAt", "endedAt"))
        seconds = (end - start).total_seconds()
    except (KeyError, TypeError, ValueError):
        return None
    return max(1, int(seconds / 60 + .5)) if seconds > 0 else None


def training_stats(events: list[dict], today: date_cls | None = None) -> dict:
    today = today or date_cls.today()
    sessions = []
    for event in events:
        if event["type"] not in ("session", "session_index"):
            continue
        try:
            day = date_cls.fromisoformat(str(event.get("date"))[:10])
        except ValueError:
            continue
        if day <= today:
            sessions.append((day, _minutes(event)))

    def period(start, end):
        rows = [(day, minutes) for day, minutes in sessions if start <= day <= end]
        measured = [minutes for _, minutes in rows if minutes is not None]
        return {
            "from": start.isoformat(), "to": end.isoformat(),
            "sessions": len(rows), "trainingDays": len({day for day, _ in rows}),
            "minutes": sum(measured) if measured else None, "measured": len(measured),
        }

    first = min((day for day, _ in sessions), default=today)
    last = max((day for day, _ in sessions), default=None)
    weeks = []
    for offset in range(0, 56, 7):
        end = today - timedelta(days=offset)
        weeks.append(period(end - timedelta(days=6), end))
    return {"total": period(first, today), "lastTraining": last.isoformat() if last else None,
            "last28": period(today - timedelta(days=27), today), "weeks": weeks}


def training_line(stats: dict) -> str:
    current, previous = stats["weeks"][:2]
    month = stats["last28"]
    duration = (f"{month['minutes']} min aus {month['measured']}/{month['sessions']} Einheiten"
                if month["measured"] else "keine Dauer erfasst")
    return (f"Trainingstage · 7 Tage {current['trainingDays']}/7 "
            f"(davor {previous['trainingDays']}/7) · 28 Tage {month['trainingDays']}/28 "
            f"· {duration}")


def active_dates(events: list[dict]) -> set[date_cls]:
    """Kalendertage mit Aktivität: abgehakter Programm-Tag (inkl. Ruhetage, die die
    App automatisch abhakt) oder geloggte Einheit."""
    days = set()
    for e in events:
        if e["type"] in ("day_completed", "session", "session_index") and e.get("date"):
            try:
                days.add(date_cls.fromisoformat(str(e["date"])[:10]))
            except ValueError:
                continue
    return days


def compute_streaks(days: set[date_cls], today: date_cls | None = None) -> dict:
    """Streak = lückenlose Folge von Kalendertagen mit Aktivität.

    Die aktuelle Streak bleibt bestehen, wenn heute noch nichts gemacht wurde,
    aber gestern (der Tag ist noch nicht vorbei); sie reißt erst, wenn auch
    gestern leer war."""
    today = today or date_cls.today()
    ordered = sorted(days)
    longest, longest_end, run, prev = 0, None, 0, None
    for d in ordered:
        run = run + 1 if prev and d - prev == timedelta(days=1) else 1
        if run > longest:
            longest, longest_end = run, d
        prev = d
    last_run = run  # Länge der Folge, die am letzten aktiven Tag endet

    current = 0
    cursor = today if today in days else today - timedelta(days=1)
    while cursor in days:
        current += 1
        cursor -= timedelta(days=1)

    return {
        "current": current,
        "longest": longest,
        "longestEnd": longest_end.isoformat() if longest_end else None,
        "lastActive": ordered[-1].isoformat() if ordered else None,
        "lastRun": last_run if ordered else 0,
        "activeDays": len(ordered),
        "daysSinceActive": (today - ordered[-1]).days if ordered else None,
    }


def _summary(uid: str, events: list[dict], path: Path) -> dict:
    kinds: dict[str, int] = {}
    for e in events:
        kinds[e["type"]] = kinds.get(e["type"], 0) + 1
    dated = [e["date"] for e in events if e.get("date")]
    return {
        "uid": uid, "path": str(path), "events": len(events), "kinds": kinds,
        "first": min(dated) if dated else None, "last": max(dated) if dated else None,
        "streaks": compute_streaks(active_dates(events)),
    }


# --- Digest: wer ist dran, wessen Streak ist gerissen ---------------------------------

NOTIFY_AT_DAYS = {2, 3, 7, 14}  # Meldung nur an diesen Tagen ohne Aktivität, kein Dauer-Spam


def classify(streaks: dict) -> str:
    since = streaks["daysSinceActive"]
    if since is None:
        return "never"
    if since == 0:
        return "active"
    return "open" if since == 1 else "lapsed"


def build_digest(today: date_cls | None = None) -> dict:
    """Status aller Klienten mit 6Pack-Archiv, aus den lokalen Archiven (kein Firestore)."""
    today = today or date_cls.today()
    registry = load_registry()
    clients, alerts = [], []
    for uid, meta in sorted(registry.items(), key=lambda kv: str(kv[1].get("name"))):
        if not archive_path(uid).is_file():
            continue
        events = read_archive(uid)
        streaks = compute_streaks(active_dates(events), today)
        status = classify(streaks)
        client_status = read_status(uid)
        entry = {"uid": uid, "name": meta.get("name"), "status": status, "clientStatus": client_status, "streaks": streaks, "training": training_stats(events, today)}
        clients.append(entry)
        # Nur zahlende Klienten werden gemeldet; Freunde/Test erscheinen im Digest, bleiben aber still.
        if client_status == "client" and status == "lapsed" and streaks["daysSinceActive"] in NOTIFY_AT_DAYS:
            alerts.append(entry)
    return {"date": today.isoformat(), "clients": clients, "alerts": alerts}


def render_digest(digest: dict, only_alerts: bool = False) -> str:
    days = lambda n: f"{n} {'Tag' if n == 1 else 'Tage'}"  # noqa: E731
    icons = {"active": "✅", "open": "🕐", "lapsed": "⚠️", "never": "·"}
    rows = digest["alerts"] if only_alerts else digest["clients"]
    lines = [f"6Pack · {digest['date']}"]
    for c in rows:
        st = c["streaks"]
        if c["status"] == "lapsed":
            n = st['daysSinceActive']
            detail = f"seit {n} {'Tag' if n == 1 else 'Tagen'} nichts geloggt (letzte Streak {days(st['lastRun'])})"
        elif c["status"] == "open":
            detail = f"Streak {days(st['current'])}, heute noch offen"
        elif c["status"] == "active":
            detail = f"Streak {days(st['current'])}, heute geloggt"
        else:
            detail = "noch nichts"
        tag = " (Freund)" if c.get("clientStatus") != "client" else ""
        lines.append(f"{icons[c['status']]} {c['name']}{tag}: {detail}")
        if not only_alerts:
            lines.append("   " + training_line(c["training"]))
    return "\n".join(lines)


def send_telegram(text: str, token: str, chat_id: str) -> None:
    import urllib.parse
    import urllib.request
    data = urllib.parse.urlencode({"chat_id": chat_id, "text": text}).encode()
    with urllib.request.urlopen(f"https://api.telegram.org/bot{token}/sendMessage", data=data, timeout=15) as resp:
        if resp.status != 200:
            raise RuntimeError(f"Telegram antwortete {resp.status}")


def _check_uid(uid: str) -> str:
    if not UID_RE.fullmatch(uid):
        raise HTTPException(400, detail="invalid_uid")
    return uid


def _get_db():
    """Firestore per Admin-SDK (Coach-Sicht). Service-Account wie im restlichen Stack."""
    global _db
    if _db:
        return _db
    import firebase_admin
    from firebase_admin import credentials, firestore
    cred = Path(os.getenv("COACH_FIREBASE_CREDENTIALS", str(Path.home() / ".env" / "firebase-fitness.json")))
    if not cred.is_file():
        raise FileNotFoundError(f"Service-Account fehlt: {cred}")
    if not firebase_admin._apps:
        firebase_admin.initialize_app(credentials.Certificate(str(cred)), {"projectId": PROJECT})
    _db = firestore.client()
    return _db


def sync_clients(uids: list[str], get_db: Callable = _get_db) -> dict:
    db = get_db()
    results, errors = [], []
    for uid in uids:
        try:
            # Timer und manueller Abruf dürfen keine veralteten Stände zurückschreiben.
            root = clients_root()
            root.mkdir(parents=True, exist_ok=True)
            with (root / f".6pack-{_check_uid(uid)}.lock").open("a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                events = fetch_client(db, uid)
                if not events:
                    results.append({"uid": uid, "events": 0, "skipped": "no_sixpack_data"})
                    continue
                path = archive_path(uid)
                events = update_archive(uid, events)
                status = fetch_client_status(db, uid)
                meta_path(uid).write_text(json.dumps({"clientStatus": status, "syncedAt": datetime.now(timezone.utc).isoformat()}))
                results.append({**_summary(uid, events, path), "clientStatus": status})
        except Exception as exc:  # ein kaputter Klient stoppt die anderen nicht
            log.warning("6pack sync %s: %s", uid, exc)
            errors.append({"uid": uid, "error": str(exc)})
    return {"ok": not errors, "synced": results, "errors": errors}


@router.post("/sync")
def sync(uid: str = Query("", description="Nur dieser Klient; leer = alle registrierten Klienten")):
    if uid:
        uids = [_check_uid(uid)]
    else:
        uids = sorted(load_registry())
    try:
        return sync_clients(uids)
    except FileNotFoundError as exc:  # Service-Account fehlt
        raise HTTPException(503, detail=str(exc)) from None


@router.get("/digest")
def digest():
    result = build_digest()
    return {"ok": True, **result, "text": render_digest(result)}


@router.get("")
def status():
    registry = load_registry()
    clients = []
    for uid, meta in sorted(registry.items(), key=lambda kv: kv[1].get("name", "")):
        path = archive_path(uid)
        stat = path.stat() if path.is_file() else None
        clients.append({
            "uid": uid, "name": meta.get("name"), "archive": stat is not None,
            "streaks": compute_streaks(active_dates(read_archive(uid))) if stat else None,
            "bytes": stat.st_size if stat else None,
            "updated": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat() if stat else None,
        })
    return {"ok": True, "clients": clients}


@router.get("/{uid}")
def get_archive(uid: str, download: bool = Query(False), since: str = Query("")):
    _check_uid(uid)
    path = archive_path(uid)
    if not path.is_file():
        raise HTTPException(404, detail="no_archive")
    if download:
        return FileResponse(path, media_type="application/gzip", filename=ARCHIVE_NAME)
    if since:
        try:
            date_cls.fromisoformat(since)
        except ValueError:
            raise HTTPException(400, detail="invalid_since") from None
    archive = read_archive(uid)
    events = [e for e in archive if not since or str(e.get("date") or "") >= since]
    return {"ok": True, "uid": uid, "streaks": compute_streaks(active_dates(archive)), "training": training_stats(archive), "events": events}


def _cli() -> None:
    import typer
    cli = typer.Typer(add_completion=False, help="6Pack-Archive und Streak-Digest (Coach)")

    @cli.callback()
    def _main():
        """6Pack-Archive und Streak-Digest."""

    @cli.command()
    def stats(uid: str):
        """Lokaler Trainingsverlauf für eine Klienten-UID, ohne Sync."""
        if not UID_RE.fullmatch(uid) or not archive_path(uid).is_file():
            raise typer.BadParameter("Kein Archiv für diese UID")
        report = training_stats(read_archive(uid))
        total = report["total"]
        typer.echo(f"{uid} · {total['sessions']} Einheiten an {total['trainingDays']} Tagen "
                   f"· letztes Training {report['lastTraining'] or '–'}")
        typer.echo(training_line(report))
        for week in report["weeks"]:
            minutes = week["minutes"]
            duration = f"{minutes} min ({week['measured']}/{week['sessions']})" if minutes else "–"
            typer.echo(f"{week['from']} bis {week['to']}  "
                       f"{'█' * week['trainingDays']}{'·' * (7 - week['trainingDays'])}  "
                       f"{week['sessions']} Einheiten  {duration}")

    @cli.command()
    def daily(
        notify: bool = typer.Option(False, help="Bei Anlass per Telegram melden (BOT_TOKEN/CHAT_ID aus der Umgebung)"),
        dry_run: bool = typer.Option(False, help="Nichts senden, Meldung nur ausgeben"),
        sync: bool = typer.Option(True, help="Vorher aus Firestore aktualisieren"),
    ):
        """Archive aktualisieren, Digest bilden, bei Anlass melden."""
        logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
        if sync:
            out = sync_clients(sorted(load_registry()))
            for err in out["errors"]:
                log.error("Sync %s: %s", err["uid"], err["error"])
        result = build_digest()
        typer.echo(render_digest(result))
        if not result["alerts"]:
            return
        text = render_digest(result, only_alerts=True)
        if dry_run or not notify:
            typer.echo(f"\n[nicht gesendet]\n{text}")
            return
        token, chat = os.getenv("BOT_TOKEN"), os.getenv("CHAT_ID")
        if not token or not chat:
            raise typer.Exit(typer.echo("BOT_TOKEN/CHAT_ID fehlen in der Umgebung", err=True) or 2)
        send_telegram(text, token, chat)
        typer.echo("Telegram gesendet")

    cli()


if __name__ == "__main__":
    _cli()
