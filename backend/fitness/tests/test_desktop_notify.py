"""coach-api-Mirror reicht gewonnene Sessions an notify-send weiter."""
import json
import sys
import types
from collections import defaultdict

import pytest

import fitness.firestore.desktop_notify as dn
from fitness.core.clients import Client
from fitness.sync import notify


def _reset():
    with dn._lock:
        if dn._timer is not None:
            dn._timer.cancel()
            dn._timer = None
        dn._pending = defaultdict(list)
        dn._recent.clear()
    dn._hub = None
    dn._hub_loaded = False


@pytest.fixture(autouse=True)
def _kein_echter_popup(monkeypatch):
    monkeypatch.setattr(notify, "send_desktop", lambda title, body: False)
    monkeypatch.setattr(dn, "_WINDOW", 0)
    yield
    _reset()


def test_flush_meldet_klient_und_ueberspringt_coach(monkeypatch):
    monkeypatch.setattr(dn, "_WINDOW", 60)
    monkeypatch.setattr(dn, "load_clients", lambda: {
        "clientuid1": Client("clientuid1", "Matthias", "matthias", False),
        "coachuid01": Client("coachuid01", "Daniel", "daniel", True),
    })
    calls = []

    def fake(name, uid, changes, *, send, **kw):
        calls.append((name, uid, [c.action for c in changes], send))
        return len(changes)

    monkeypatch.setattr(notify, "notify_changes", fake)
    data = {"date": "2026-12-15", "saved_at": "2026-12-15T10:00:00+00:00"}
    dn.note_session("coachuid01", "2026-12-15", data, created=True)
    dn.note_session("clientuid1", "2026-12-15", data, created=False)
    dn.note_session("clientuid1", "2026-12-14", data, created=True)
    dn._flush()
    assert calls == [(
        "Matthias", "clientuid1", ["aktualisiert", "angelegt"], notify.send_desktop,
    )]


def test_vier_listener_eine_meldung(monkeypatch):
    monkeypatch.setattr(dn, "_WINDOW", 60)
    monkeypatch.setattr(dn, "load_clients", lambda: {})
    calls = []

    def fake(name, uid, changes, *, send, **kw):
        calls.append((uid, [c.doc_id for c in changes]))
        return 1

    monkeypatch.setattr(notify, "notify_changes", fake)
    data = {"date": "2026-12-15", "saved_at": "2026-12-15T10:00:00+00:00"}
    for _ in range(4):
        dn.note_session("abcd1234", "2026-12-15", data, created=True)
    dn._flush()
    dn.note_session("abcd1234", "2026-12-15", data, created=True)
    dn._flush()
    assert calls == [("abcd1234", ["2026-12-15"])]


def test_notify_fehler_bricht_flush_nicht(monkeypatch):
    def boom(*_a, **_k):
        raise RuntimeError("dbus")

    monkeypatch.setattr(notify, "notify_changes", boom)
    dn.note_session("abcd1234", "2026-12-15", {"date": "2026-12-15"}, created=True)


class _Node:
    def __init__(self, id_, parent=None):
        self.id = id_
        self.parent = parent


def _change(uid, doc_id, data, kind="ADDED"):
    fitness = _Node("fitness")
    user = _Node(uid, fitness)
    sessions = _Node("sessions", user)

    class Doc:
        id = doc_id
        reference = _Node(doc_id, sessions)

        def to_dict(self):
            return data

    class Kind:
        name = kind

    class Change:
        type = Kind()
        document = Doc()

    return Change()


def _stub_gateway(monkeypatch):
    try:
        import catalog.api.sync_gateway as real
    except Exception:
        real = None
    if real is not None:
        monkeypatch.setattr(real, "sync_session", lambda *_a, **_k: 0, raising=False)
        monkeypatch.setattr(real, "remove_session", lambda *_a, **_k: None, raising=False)
        return
    for name in ("catalog", "catalog.api"):
        monkeypatch.setitem(sys.modules, name, types.ModuleType(name))
    fake = types.ModuleType("catalog.api.sync_gateway")
    fake.sync_session = lambda *_a, **_k: 0
    fake.remove_session = lambda *_a, **_k: None
    monkeypatch.setitem(sys.modules, "catalog.api.sync_gateway", fake)


def test_on_session_meldet_nur_gewonnenen_stand(tmp_path, monkeypatch):
    from fitness.firestore import mirror

    _stub_gateway(monkeypatch)
    monkeypatch.setattr(mirror, "_user_fitness_dir", lambda uid: tmp_path / uid)
    notes = []
    monkeypatch.setattr(dn, "note_session", lambda *a, **k: notes.append((a[0], a[1], k["created"])))

    uid, doc_id = "u1", "2026-12-15"
    same = {"date": doc_id, "rev": 1, "saved_at": "2026-12-15T10:00:00+00:00"}
    path = tmp_path / uid / "sessions"
    path.mkdir(parents=True)
    (path / f"{doc_id}.json").write_text(json.dumps(same))

    mirror.on_session(None, [_change(uid, doc_id, same)], None)
    assert notes == []

    newer = {**same, "rev": 2}
    mirror.on_session(None, [_change(uid, doc_id, newer, "MODIFIED")], None)
    assert notes == [(uid, doc_id, False)]

    fresh_id = "2026-12-16"
    mirror.on_session(None, [_change(uid, fresh_id, {"date": fresh_id, "rev": 1})], None)
    assert notes[-1] == (uid, fresh_id, True)
    assert (path / f"{fresh_id}.json").is_file()

    mirror.on_session(None, [_change(uid, fresh_id, {}, "REMOVED")], None)
    assert notes[-1] == (uid, fresh_id, True)


def test_notify_fehler_laesst_die_datei_stehen(tmp_path, monkeypatch):
    from fitness.firestore import mirror

    _stub_gateway(monkeypatch)
    monkeypatch.setattr(mirror, "_user_fitness_dir", lambda uid: tmp_path / uid)

    def boom(*_a, **_k):
        raise RuntimeError("dbus")

    monkeypatch.setattr(dn, "note_session", boom)
    uid, doc_id = "u1", "2026-12-15"
    mirror.on_session(None, [_change(uid, doc_id, {"date": doc_id, "rev": 1})], None)
    assert (tmp_path / uid / "sessions" / f"{doc_id}.json").is_file()
