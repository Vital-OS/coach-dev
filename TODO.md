# TODO (coach-dev)

**Priorität:** `FIRE.md` (Hits) → diese Liste → `HOT.md` ist nur Potential
(Ideen, keine Auto-Ausführung). Der AL arbeitet zuerst `FIRE.md` leer (oder bis
Blocker), erst danach diese Liste.

Arbeitsqueue zweiter Stufe. Steht hier etwas und `FIRE.md` ist leer/blockiert →
nächster AL-Lauf arbeitet es ab (Owner-Klarstellung 2026-11-09: kein
CEO-`+hit`-Gate). Erledigt abhaken/streichen; Folgen hier oder in `NEXT.md`
nachziehen. `FOCUS.md` / `FREEDOM.md` aktiv; `FRAME.md` optional später.

## Offen

- [ ] Nach Owner-Reload von `coach-api.service` den ClientForge-Button „Push Firestore“ für Matthias-Mayer erneut prüfen; fehlende POST-Route in `src/api/server.py` ist korrigiert (405).

- [ ] **Fuel-In-process-Cutover (optional):** Der lokale Worker läuft aktuell über
      `fuel-api.socket` auf `:9151`; ein späterer In-process-Cutover nur nach
      Fuel/VitalOS-Freigabe — nicht per Tree-Move.
- [x] **Frontend-Serve Katalog-UI:** Coach-Dist (`dist-catalog` / `COACH_CATALOG_DIR`)
      statt Legacy-Fitness-SPA unter `/fitness/` — erledigt: Default Katalog-Dist;
      Legacy nur mit `COACH_FITNESS_FRONTEND_DIR` (2026-11-09 AL).
- [x] **Deploy-Formalisierung:** `./deploy.sh seed-kb [--dry-run]` seedet
      `~/.aos/fitness/kb` aus `modules/kb` (`--ignore-existing`);
      `paths.py`-Fallback → coach-dev. (2026-11-11 AL)
- [x] **Systemd-Quelle:** `coach-sync.service` — Repo-Unit = Coach-SOT
      (`WorkingDirectory`/`KB`/`PYTHONPATH`/`ExecStart` → `coach-dev` + uv-Tool
      `fitness`; Install-Kommentar + `docs/COACH_APP.md` nachgezogen). (2026-11-10 AL)

## Beobachten (kein Bau ohne klaren Drift)

- [x] **KB-Modul:** `modules/kb` ist ein Gitlink auf `Vital-OS/fitness` und lokal
      ein relativer Symlink auf den zentralen Checkout; kein vendored Tree.

- [x] Lokales Video-Control über bestehenden Coach-Server :9150/videos/ ausliefern (bin/coach-video-control).

- [ ] Cloud-Planeditor und expliziter Import/Export zwischen lokalem Plan-Editor und Supabase-Praxis; kein automatischer Sync.

- [x] Biome als gemeinsamen JS-Formatter, ESLint für App/Workspace und Ruff für Python samt CI eingerichtet.
