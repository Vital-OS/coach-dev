
# Coach-Backend (server.py, coach_*.py) liegt in backend/, das allgemeine Backend in backend/backend.
import sys as _sys
from pathlib import Path as _Path

_root = _Path(__file__).resolve().parents[2]
for _p in (_root / "src" / "backend", _root / "src" / "backend" / "backend"):
    if _p.is_dir() and str(_p) not in _sys.path:
        _sys.path.insert(0, str(_p))
