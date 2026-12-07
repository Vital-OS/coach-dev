# coach-backends.json

Registry **only for proxied** domain workers. Local keepers are not listed.

Live file is `{}` (2026-12-01): Fitness, Fuel und Relax laufen in-process auf
`:9150` (`attach_fitness_api`, `attach_fuel_api`, embedded Relax).

**Historisch (nicht mehr Default):**

| Key | Upstream | War |
| --- | --- | --- |
| `fuel` | `http://127.0.0.1:8000/api/fuel` | VitalOS Docker-Proxy, vor Fuel-in-process |

**Not listed (in-process on `:9150`):**

- Fitness / catalog / inbox → `attach_fitness_api()` (`fitness.api`)
- Fuel → `attach_fuel_api()` (`backend/fuel`)
- Relax → embedded via `relax_api.py` → `~/dev/relax-dev/server.py`

Do **not** re-add `"fitness": "http://127.0.0.1:8100"` (dead preview). Do not point
any backend at Coach’s own `:9150` (self-proxy rejected).

See [docs/COACH-SERVER.md](docs/COACH-SERVER.md).
