---
title: backend/ — Architektur
---

# backend/ — Architektur

`backend/` bündelt die Domain-Backends, die Coach unter einem Prozess
betreibt. Der Ordner ist **kein** eigenständiger Dienst: Einstieg ist
immer [`server.py`](../../server.py) (Coach-API, `127.0.0.1:9150`,
Coach-API-SOT in [AGENTS.md](../../AGENTS.md)).

```
backend/
  fitness/      # Python-Paket fitness.*  (Katalog, API-Router, CLIs)
  fuel/         # Python-Paket fuel.* (+ Node server.mjs)
  functions/    # Cloud Functions
  node/         # Hono/Runtime
  docs/         # diese Dokumentation
```

`PYTHONPATH=…/backend` → `import fitness`, `import fuel`.

## Prinzipien

1. **Ein Prozess, ein Port.** Die Coach-API hängt Domain-Router direkt
   an (`attach_fitness_api()`), optional wird `backend/api/app.py` unter
   `/fitness-api` gemountet (`COACH_FITNESS_BACKEND_ROOT`). Es gibt
   keinen zweiten Upstream-Port für diese Domänen.
2. **Proxys nur über `coach-backends.json`.** Externe Dienste
   (heute: Fuel → VitalOS `:8000`) werden als Proxy konfiguriert, nie
   als Upstream zurück auf den eigenen Coach-Port.
3. **Pakete, keine Skripts.** Domänen liegen als importierbare
   Python-Pakete (`fitness.*`, `fuel.*`) unter `backend/` und werden
   über `PYTHONPATH` eingebunden.
4. **Firestore-Regeln gehören VitalOS.** Coach besitzt nur
   `firestore.rules.part`; Compose und Deploy laufen in VitalOS.

## Beziehung zur Automatik

Der Automatik-Kreis (`coach_decisions.py`, `coach_pulse.py`,
`coach_triggers.py`, siehe
[docs/COACH-AUTOMATIK.md](../../docs/COACH-AUTOMATIK.md)) liegt im
Repo-Root, nicht unter `backend/`: Er orchestriert lokale Quellen und
die C-Suite-Queue und ist kein Domain-Backend. Seine Leitplanken
(nichts geht automatisch raus, K/T-Anonymität, Schwellen synchron zum
vos-Praxisboard) gelten aber auch für Code unter `backend/`.

## Siehe auch

- [README.md](../README.md) — Paketübersicht
- [docs/BACKEND.md](../../docs/BACKEND.md) — Backend-Übersicht
- [docs/COACH-SERVER.md](../../docs/COACH-SERVER.md) — Prozess, Routen,
  Umgebungsvariablen
- [docs/OWNERSHIP-MAP.md](../../docs/OWNERSHIP-MAP.md) — Zuständigkeiten
