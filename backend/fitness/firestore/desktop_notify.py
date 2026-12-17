"""Desktop-Meldung, wenn der coach-api-Mirror eine Klienten-Session frisch schreibt.

fitness-sync bleibt aus. Derselbe Prozess, der die Datei schreibt, ruft
notify-send. Ein Fehler hier darf den Mirror nicht abbrechen.
"""
from __future__ import annotations

import threading
import time
from collections import defaultdict

from loguru import logger

from fitness.core.clients import load_clients
from fitness.sync.pull import Change

# Gleiches Fenster wie SyncDaemon: die Start-Flut wird eine Sammelmeldung.
_WINDOW = 1.5

_lock = threading.Lock()
_pending: dict[str, list[Change]] = defaultdict(list)
_timer: threading.Timer | None = None
_hub = None
_hub_loaded = False
# shortcut: vier Alias-Port-Lifespans hören dieselbe Collection. Gleiches
# uid/doc/action nur einmal in 20s. Ein Listener reicht, sobald die Ports
# den Lifespan nicht mehr je einmal starten.
_RECENT_S = 20.0
_recent: dict[tuple[str, str, str], float] = {}


def note_session(uid: str, doc_id: str, data: dict, *, created: bool) -> None:
    """Nach einem gewonnenen Remote-Write. Gleicher oder älterer Stand kommt hier nicht an."""
    change = Change(uid, doc_id, "angelegt" if created else "aktualisiert", data)
    flush_now = False
    with _lock:
        bucket = _pending[uid]
        for i, existing in enumerate(bucket):
            if existing.doc_id == doc_id:
                bucket[i] = change
                break
        else:
            bucket.append(change)
        global _timer
        if _WINDOW <= 0:
            flush_now = True
        elif _timer is None:
            _timer = threading.Timer(_WINDOW, _flush)
            _timer.daemon = True
            _timer.start()
    if flush_now:
        _flush()


def _flush() -> None:
    global _timer, _pending
    from fitness.sync import notify

    with _lock:
        pending, _pending = _pending, defaultdict(list)
        timer, _timer = _timer, None
    if timer is not None:
        timer.cancel()
    try:
        registry = load_clients()
    except Exception as exc:
        logger.warning(f"desktop notify: Klienten nicht geladen ({type(exc).__name__}: {exc})")
        registry = {}
    hub = _notifier_hub()
    now = time.monotonic()
    for uid, changes in pending.items():
        client = registry.get(uid)
        if client and client.is_coach:
            logger.debug(f"notify {uid[:8]}: Coach-UID, eigene Workouts werden nicht gemeldet")
            continue
        changes = [c for c in changes if _mark_recent(c, now)]
        if not changes:
            continue
        name = client.name if client else uid[:8]
        try:
            extra = {"hub": hub} if hub is not None else {}
            notify.notify_changes(name, uid, changes, send=notify.send_desktop, **extra)
        except Exception as exc:
            logger.warning(f"desktop notify {uid[:8]}: {type(exc).__name__}: {exc}")


def _mark_recent(change: Change, now: float) -> bool:
    key = (change.uid, change.doc_id, change.action)
    with _lock:
        stale = [k for k, seen in _recent.items() if now - seen > _RECENT_S]
        for k in stale:
            del _recent[k]
        if key in _recent:
            return False
        _recent[key] = now
        return True


def _notifier_hub():
    global _hub, _hub_loaded
    if _hub_loaded:
        return _hub
    _hub_loaded = True
    try:
        from fitness.notifier.hub import from_config
        _hub = from_config()
    except Exception as exc:
        logger.debug(f"desktop notify: kein Notifier-Hub ({type(exc).__name__}: {exc})")
        _hub = None
    return _hub
