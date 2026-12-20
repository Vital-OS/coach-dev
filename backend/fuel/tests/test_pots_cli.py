"""fuel pots again/eat gegen ein In-Memory-Firestore (kein Netz)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from fuel import pots_cli  # noqa: E402


class _Snap:
    def __init__(self, id_, data):
        self.id, self._d, self.exists = id_, data, data is not None

    def to_dict(self):
        return dict(self._d) if self._d is not None else None


class _Doc:
    def __init__(self, store, path):
        self.store, self.path = store, path

    def collection(self, name):
        return _Col(self.store, self.path + (name,))

    def get(self):
        return _Snap(self.path[-1], self.store.get(self.path))

    def set(self, data, merge=False):
        cur = self.store.get(self.path) or {}
        self.store[self.path] = {**cur, **data} if merge else dict(data)

    def delete(self):
        self.store.pop(self.path, None)


class _Col:
    def __init__(self, store, path):
        self.store, self.path = store, path

    def document(self, id_):
        return _Doc(self.store, self.path + (id_,))

    def stream(self):
        n = len(self.path)
        return [_Snap(p[-1], d) for p, d in self.store.items() if len(p) == n + 1 and p[:n] == self.path]


class FakeFS:
    def __init__(self):
        self.store = {}

    def collection(self, name):
        return _Col(self.store, (name,))


def _setup(monkeypatch):
    fs = FakeFS()
    monkeypatch.setattr(pots_cli, "get_fs", lambda: fs)
    monkeypatch.setattr(
        pots_cli, "_save_log_meals",
        lambda fs_, uid, date, meals: fs_.collection("nutrition").document(uid).collection("logs").document(date).set({"meals": meals}),
    )
    return fs


def test_parse_fraction_alles_und_rest():
    assert pots_cli._parse_fraction("alles") == 1.0
    assert pots_cli._parse_fraction("Rest") == 1.0
    assert abs(pots_cli._parse_fraction("2/3") - 2 / 3) < 1e-9


def test_again_skaliert_und_loggt_alles(monkeypatch):
    fs = _setup(monkeypatch)
    pots_cli._save_pot(fs, "u", {"id": "a", "name": "Reis mit Eiern", "cooked_on": "2026-12-18", "created_at": "x",
                                 "macros": {"kcal": 2000, "protein": 80, "carbs": 400, "fat": 30}, "ingredients": "500 g Reis, 5 Eier", "days": {}})
    pots_cli.pots_again(None, 50, "alles", "2026-12-20", "u")
    new = next(p for p in pots_cli._list_pots(fs, "u") if p["id"] != "a")
    assert new["macros"] == {"kcal": 1000, "protein": 40.0, "carbs": 200.0, "fat": 15.0}
    assert "50 %" in new["ingredients"]
    assert pots_cli._remaining(new) == 0
    meals = fs.store[("nutrition", "u", "logs", "2026-12-20")]["meals"]
    assert meals[0]["kcal"] == 1000 and meals[0]["pot_id"] == new["id"]
