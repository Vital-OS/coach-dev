# Coach — Daniels Workspace als Vitaltrainer

## Gemeinsames Frontend von Fitness, Plan und Coach

- Bei jeder Quellcodeänderung die betroffenen Aufrufer und ähnliche Implementierungen
  in den drei Projekten prüfen. Im berührten Bereich schrittweise Duplikate abbauen.
  Gleiche Dateinamen allein belegen keine Austauschbarkeit.
- Fitness-dev pflegt gemeinsame Fitness-UI wie ExerciseSearchInput, Anatomie und
  Trainingsprotokoll. Plan-dev pflegt Editor und Planlogik. Coach-dev verantwortet
  Klientenauswahl, Rechte und Zuweisung. App-spezifische Daten und Aktionen über
  Props oder Adapter anbinden. Keine gegenseitigen Importzyklen einführen.
- Gemeinsamen Code an der Quelle ändern und Importpfad, Schnittstelle und Beispiel
  dort dokumentieren. Tatsächliche Alias-Auflösung prüfen. Erst die Quelle testen
  und veröffentlichen, dann betroffene Verbraucher gezielt aktualisieren und testen.
  Keine ganzen Quellbäume kopieren. Im Abschlussbericht die Wiederverwendung oder
  den Grund für getrennte Implementierungen nennen.
- Geprüfte Änderungen mit origin/master abgleichen und direkt auf master pushen.
  Keine neuen PRs anlegen, keine Force-Pushes. Anschließend CI prüfen.

Hier arbeitet Daniel als Coach mit Klienten, plant Training und entwickelt die
Werkzeuge dafür. Coach bündelt das gemeinsame Backend für Fitness, Fuel und
Relax sowie die Coach-PWA und lokale Arbeitsoberflächen. Zum Zielbild gehört,
auch die zugehörigen Frontends und Apps von hier aus bearbeiten zu können.
Eigenständige App-Repos sollen dafür mindestens als Submodule eingebunden sein.
Prüfe für die konkrete App den Gitlink und das zuständige Quellrepo.

## Einstieg für Agenten

- Lies zuerst [README](README.md) und [FRAME](FRAME.md) für den Überblick.
  Vergleiche den datierten Bestand mit dem Checkout. [IPW](IPW.md) beschreibt
  den idealen Arbeitsalltag und die angestrebte Coach-Zentrale.
- Ordne Produkt- und Architekturentscheidungen am [Jahresziel](FREEDOM.md)
  und den [Monatsmissionen](FOCUS.md) ein. Prüfe den Zeitraum, bevor du
  eine alte Mission als aktuellen Auftrag behandelst.
- Bei freier Aufgabenwahl haben aktuelle [Wochen-Hits](FIRE.md) Vorrang vor
  [TODO](TODO.md). [HOT](HOT.md) sammelt Ideen ohne Ausführungsauftrag.
  Ein konkreter Auftrag von Daniel geht vor.

## Warum der Root uneinheitlich ist

Coach entstand durch eine Kopie von fitness-dev. Dabei blieben Fitness-Dateien,
Buglisten und Anleitungen zurück. Später wurden die gemeinsamen Backends
bewusst hier zusammengeführt. Prüfe bei unklarer Herkunft, wer die Datei
heute importiert, startet oder veröffentlicht. Ein alter Fitness-Pfad allein
belegt weder eine aktuelle Coach-Vorgabe noch entbehrlichen Code.

Das optionale Anatomie-Werkzeug gehört fachlich zu Fitness und liegt unter
`modules/backend/fitness/anatomy-kb/`. Prüfe vor Änderungen die Nutzung über `fitness kb`
und `anatomy-agent` sowie die separate API unter `modules/backend/fitness/anatomy/`.

## Grenze zwischen PWA und lokalem Betrieb

- **Ziel** ist eine eigenständige Coach-PWA unter `src/app/` einschließlich
  ihrer Build-Ausgabe `dist-coach/` im Repo-Root. Halte lokale Serverlogik, Desktop und
  private Arbeitsdaten außerhalb des veröffentlichten Pakets.
- **Heute** baut Vite aus `src/app/` nach `dist-coach/` im Repo-Root.
  Firebase Hosting und der lokale Server lesen diese Ausgabe. Bei einem
  Umzug Vite, npm-Skripte, Hosting, CI und Serverpfade gemeinsam nachziehen.
  Der lokale Server kann die PWA ausliefern, sein Code bleibt außerhalb von `src/app/`.
- **Lokale Werkzeuge** liegen unter `workspace-ui/`, `klienten-ui/` und
  `desktop/`. Die gemeinsame API startet über `src/api/server.py` auf Port 9150.
  Die heutige Verteilung der Python-Module im Root ist keine Vorlage für neue Dateien.

## VitalOS-Architektur (nur dieses Repo, Stand 2026-12-09)
- **coach-dev = Backend-SOT** (gesamtes Backend inkl. `modules/backend/fitness`, fuel-Backend-Paket). coach-api = einzige Laptop-Service, auch als Cloud Run.
- `~/coach-dev`, `~/dev/coach-dev` und `~/.local/dev/coach-dev` sind Symlinks auf diesen Checkout `~/.local/coach-dev`; `~/coach` ist das separate Coaching-Repo.
- Remotes in diesem Checkout: `origin` = `Vital-OS/coach-dev`, `gitlab` = `nimmsel23/coach-dev`. Die Linie/Rollen sind in `~/.vibe/AGENTS.md` bzw. Epic vitalos#161 beschrieben.
- Die klientenseitigen Apps werden als direkte Gitlinks in diesem Repo geführt; `pnpm-workspace.yaml` bündelt den Coach-Root und `modules/plan`. `vitalos` als Meta-Repo gehört nicht hier hinein; es würde seine verschachtelten App-Submodule mitbringen. `modules/kb` (Repo `Vital-OS/fitness`) bleibt fachlich getrennt von `modules/fitness` (Repo `Vital-OS/fitness-dev`).

### Module/Symlinks — CI-Gitlinks vs. lokale relative Symlinks (Owner 2026-12-28)

- `modules/*` sind für CI Git-Submodule/Gitlinks (`.gitmodules`, Mode `160000`). Leere Ordner sind nicht initialisierte Submodule-Pfade, kein fehlender Inhalt.
- Lokal bleiben die Pfade relative Symlinks auf die zentralen Checkouts, z. B. `modules/backend -> ../../backend` und `modules/6pack -> ../../vitalos/src/apps/6pack`. Nicht entfernen, nicht durch leere Verzeichnisse ersetzen und nicht `git submodule update --init` ausführen, nur um Pulls zu reparieren.
- In diesem Checkout lokal setzen: `git config submodule.recurse false`. Damit pulled Git nicht in die Submodule und scheitert nicht an den Symlinks. Die Config gehört nicht ins Commit.
- Falls trotzdem `erwartete, dass der Submodulpfad ... kein symbolischer Link ist` erscheint: `git config --get submodule.recurse` prüfen; notfalls `git fetch --recurse-submodules=no origin` und dann `git merge --ff-only origin/master`. Nach Merges, die Gitlinks ändern, Symlinks auf leere Verzeichnisse prüfen und wiederherstellen.
- Receipt 2026-12-28: `modules/6pack` und `modules/backend` waren Symlinks; Pull/Merge scheiterte am Symlink. Relative Symlinks plus `submodule.recurse=false` ließen den Pull wieder durchlaufen.

**Simplicity (Owner 2026-11-11):** So simpel wie möglich. Ausnahme nur `vitalos/prod`. Nach dem Push CI prüfen.

**Klienten-Gespräch → Workspace (Owner 2026-12-08):** Spricht Daniel über einen
konkreten Klienten → Substanz in `~/.local/Klienten/<slug>/`, **nicht nur**
`KLIENT.md` (auch `ANAMNESE.md`, `NOTES-*`/`STRATEGIE-*`, Maps, `client.json`/
`client.env` je Thema). Coach-Muster → `~/.local/Klienten/COACH.md`. SOT:
`~/.local/Klienten/AGENTS.md` / `~/AGENTS.md` §5. Nicht nur Chat.

Scoped fertige Arbeit: **immer committen** (nicht auf explizites „commit“ warten).

`TODO.md`, `RESULTS.md` und `NEXT.md` immer pro Repo im jeweiligen Root pflegen,
keine globalen Sammellisten. `RESULTS.md` bleibt lokal und ignoriert; niemals
tracken oder committen. TODO/NEXT behalten ihre vorhandene Tracking-Konvention.

`coach-dev` ist der Coach-Workspace. Trunk und Default-Branch: `master`. `dev` bleibt Altast, kein Arbeitsziel. App-Quellrepos werden direkt als Gitlinks gepinnt; `pnpm-workspace.yaml` ist die Mitgliederliste. VitalOS bleibt ein eigenständiges Meta-Repo und wird nicht in Coach eingebunden. Do not add Coach beneath VitalOS or restore the former `vitalos/coach-app` release path.

### Oberflächen — nicht vermischen (Owner 2026-12-01)

- **`coach-dev`** = Coach-Workspace (alles).
- **`src/app/` = PWA, exklusiv (Owner 2026-12-14).** Nur der Teil für Vercel und/oder Firebase (`vos-coach`, Build `dist-coach/`, früher mobiles Portal, ex-`src/`). Kein Backend, kein `src/api/server.py`, kein Desktop-Fenster. Die liegen in anderen Trees: `src/api/server.py`, `modules/backend/`, `desktop/`, `workspace-ui/`, `klienten-ui/`.
- **Hub** = mögliche Laptop-Startseite. Nicht das mobile Portal.
- Als Coach: **keine mythischen Akten** — Notizen/Daten und Pläne in lokalen Klienten-Workspaces → **Supabase** (nicht Google).
- **App-/User-Daten** der klientenseitigen Apps (Firebase-Hosting) dürfen in **Firestore** liegen.
- `crm.html` ersetzt nur ungenutzte Espo/Konsole-UI.
- **Klientenschmiede** = ClientForge auf diesen Workspaces. Konsole/Espo egal.
- **Vue-Shell** = Rahmen-Altlast, kein Architektur-Zentrum.

Make source-code changes in the owning repository on `codex/`, `vibe/`, `claude/`, `research/` or `orch/`, and always commit scoped finished changes. Every `*-app` checkout is for intended Git merges/integration only and must not be edited directly.

Use pnpm 11.3.0 (`pnpm-workspace.yaml`, `pnpm-lock.yaml`) for the Coach root and its pinned app members. Install once from the Coach root; app submodules keep their standalone lockfiles for their own CI. Commit scoped completed changes. Hooks aktivieren mit `git config core.hooksPath .githooks` — `pre-commit` formatiert gestagte JS/TS mit Biome 2.6.6 (dieselbe Version wie Check). Preserve unrelated changes.

Coach owns Hosting preview/production via `.github/workflows/deploy-coach.yml` and `bin/coach-release`. Rules are owned by VitalOS. Coach owns `firestore.rules.part`; VitalOS imports a committed copy through `scripts/import-coach-rules.mjs` and composes/deploys the shared ruleset. Do not deploy Firestore rules from Coach.

`src/app/` is only the PWA for Vercel and/or Firebase and builds to `dist-coach/`. Backend, `src/api/server.py`, and other trees stay outside it.
Workspace surfaces (Hub, local planning, practice, C-Suite entries) live under
`workspace-ui/` and build separately to `dist-workspace/`. Do not copy prompts,
knowledge or local configuration into a public build. Historical downloads live
under `resources/public/`. One root pnpm lockfile; one existing Coach API.
See `docs/COACH-WORKSPACE-LAYOUT.md` and `supabase/README.md`. Supabase practice
edits are cloud-owned; do not restore blind disk-to-cloud mirror commands.

## Supabase (Projekt vos)

Schema-Änderungen an der Supabase-DB nur als Datei in
`supabase/migrations/<version>_<name>.sql` per PR, mit exakt der
Remote-Version. Die Version sind 14 Ziffern (`YYYYMMDDHHMMSS`); Check (Coach)
lehnt andere Dateinamen und doppelte Versionen ab.

Nicht `apply_migration` und nicht den SQL-Editor auf Projekt vos
(`flujtgatnpqhfgxfdzxx`) benutzen. Der Aufruf schreibt die Remote-DB sofort
und vergibt die Version erst dabei. Die passende Datei ist ein zweiter
Schritt, den die laufende Session nicht mehr committet hat — dreimal
dieselbe Lücke: der Abgleich in PR #134, `advent_seats` in PR #158, und am
09.12.2026 `vos_workflow_schema`, `accept_verified_stripe_event`,
`project_stripe_checkout`. Supabase Preview sieht das erst danach und wird
auf `master` rot. `nimmsel23/vos` AGENTS.md enthält diese Regel nicht; sie
gilt trotzdem für jedes MCP- oder Dashboard-Schreiben auf dieses Projekt.

Datei im PR anfangen (`<14 Ziffern>_<name>.sql`), Remote nur mit genau
dieser Version nachziehen. Ist eine Migration schon nur remote angewendet,
die gespeicherten Statements unter derselben Version committen und nichts
erneut anwenden.

Coach is the backend repo plus a specialized coach frontend. **Coach-API-SOT:**
`src/api/server.py` on port 9150 (`coach-api.service`) — Coach UI and catalog/
inbox/`fitness.api` in-process; Fuel and Relax can run as workers according to
the loaded unit config. The repo `coach-backends.json` is `{}`; the running unit
may use a separate file. Never configure a domain upstream to loop back to Coach.
Do not treat `~/dev/backend` / former `fitness-backend` / Node `:9100` as this
API’s home.

## Automatik: Entscheide, Puls, Trigger (Owner 2026-11-29)

Der tägliche Kreis lebt in drei Repo-Modulen — Doku:
[docs/COACH-AUTOMATIK.md](docs/COACH-AUTOMATIK.md) (Issues #45, #46).
Vor Änderungen daran diese Doku lesen.

1. `coach_decisions.py` routet Entscheide aus
   `~/workspace/team/owner/ANTWORTEN.md` in C-Suite-Runs.
2. `coach_pulse.py` misst Rhythmus/Queue/Entscheide und schreibt
   `COACH-PULSE.json` (K/T-anonymisiert) nach `~/workspace/team/owner/`.
   Zusätzlich liest vos **live** von coach-api: `/api/org/coaching`
   (`coach_coaching.py`, Klarnamen, nur localhost/Tailnet-Guard) und
   `/api/org/state` (`coach_org.py`, anonymisiert K/T über
   `vos/coaching/report.py`) — das vos-Coaching-Board holt die Lage
   seit vos-Commit `ef73f3d` dort direkt statt aus dem Snapshot.
3. `coach_triggers.py` erzeugt aus „fällig“/„überfällig“
   `draft_checkin_reminder`-Entwürfe (7-Tage-Cooldown, nur `rolle == "client"`).

Leitplanken, die jeder Agent einhalten muss:

- **Nichts geht automatisch raus.** Jede Route und jeder Trigger endet in
  `pending_approval`. Kein automatischer Versand an Klienten, keine Ausnahme.
- **Anonymität nach außen.** Vos-gerichtete Ausgaben sind entweder
  anonymisiert (`COACH-PULSE.json --anonymize`, `/api/org/state`) oder
  strikt lokal (`/api/org/coaching` mit Klarnamen nur hinter dem
  Localhost-/Tailnet-Guard in `coach_org.py`, niemals über Proxy/Funnel).
- **Schwellen bleiben synchron** an allen drei Stellen — `coach_pulse.py`,
  `coach_coaching.py` (Live-Lage) und Praxisboard in vos
  (`coaching/report.py`): ≤ 7 Tage im Rhythmus, 8–14 fällig, ≥ 15 überfällig.
  Bei Änderung einer Seite die anderen im selben Commit-Zug anpassen.
- **Regeln als einfache Konstanten** oben in den Dateien halten — der Owner
  editiert sie ohne Programmierkenntnisse.
- **Tests vor Commit:** `python3 -m unittest tests.test_coach_decisions
  tests.test_coach_pulse tests.test_coach_triggers -v`.
- Timer-Reihenfolge beachten: erst `coach-pulse.timer` (06:45), dann
  `coach-triggers.timer` (06:55), dazu `coach-decisions.timer`
  (06:15/12:15/18:15).

## EspoCRM in use (2026-12-13)
- Self-hosted EspoCRM 10.1.6 läuft als Docker-Stack `espocrm-local` (`~/.local/share/espocrm-local/`, Compose `~/espocrm-local`), Web :8082, Realtime `wss://ideapad.tail7a15d6.ts.net/espocrm-ws`, MCP-Endpoint `vitalos`. Kanonisch; das kalenda-Profil `espocrm` in dev-kalenda bleibt gestoppt. Doku: [`docs/CRM-DOCKER.md`](docs/CRM-DOCKER.md) + SOT `~/.local/share/espocrm-local/AGENTS.md`.

## `website/` alias (Owner 2026-11-09)

Wenn Daniel **„website/“** sagt, meint er immer das Repo
`nimmsel23/daniel-vitaltrainer-firebase`. Der frühere Checkout als Submodul
`coach-dev/website/` (früher auch unter `public-coach/website`) ist nicht mehr
aktiv; es gibt aktuell keinen `website/`-Gitlink in diesem Repo. Nicht mit
VitalOS-App-Repos verwechseln. Verwandt: Vault
`~/Vitaltrainer/website/` (u. a. `vitalos-dashboard`, CPO/ChatGPT wöchentlich;
privat https://vitalos-development-hub.nimmdaniel.chatgpt.site).

`klienten-python/` lives inside this repo (own git tree + `.venv`, gitignored).
Default `KLIENTEN_PYTHON_ROOT` is `~/.local/coach-dev/klienten-python`;
`~/klienten-python` remains a compatibility symlink. Legacy ClientForge/Konsole
UI build still comes from sibling `~/dev/klienten-dev` (`KLIENTEN_UI_ROOT`) until
that surface is fully absorbed into Coach. `workspace` is context only, not a
public static root.

Praxis-/Klienten-CLIs über den Coach-Dispatcher (nicht mehr nur als lose Binaries):
`coach praxis`, `coach klientenctl` (Alias `coach klienten`), `coach konsolectl`
(Alias `coach konsole`). Braucht Sibling `~/dev/praxis-dev` (`PRAXIS_DEV_ROOT`).

- **Coach-User / Klienten-Shell (Fish, Repo `nimmsel23/fish-dev` unter `~/.config/fish/`):**
  - Fish ist die aktive Coach-/Klienten-Shell und exportiert über `conf.d/firebase-uid.fish` global Daniels Coach-UID (`FIREBASE_UID`, `FITNESS_UID`, `JOURNAL_UID` = `pJay0LeAwDN93Q4NT6i5FNxrQHH2`; Zsh/Bash nutzen stattdessen `59ole36uNpNwml5H6VDYCXyCME92`).
  - Über `conf.d/00-client-names.fish` und die Python-Hilfslogik `lib/coaching.py` (inkl. `lib/test_coaching.py`) stellt Fish dynamische Klienten-Kommandos (`<name> profil|training|ernährung|verlauf|checkin|whatsapp|termine|notiz|plan|kurz|aufgaben|tasks`) direkt auf `~/.local/Klienten/` bereit.
  - Weiterentwicklung als Coaching-/Klienten-Cockpit (Kontext-Switch, `fitness`/`vlog`/`coach`-Verzahnung, Completions, Briefing) liegt als Issues in `nimmsel23/fish-dev`.

## Catalog / former fitness-agent (2026-11-09)

YAML-KB-Daten-SOT: `~/.local/fitness` (Spiegel von nimmsel23/fitness). Python
catalog + FastAPI live unter `modules/backend/fitness/`; `modules/kb/` ist nur ein
Submodul-Pin (Gitlink, lokal häufig ein Symlink) — keine physische KB-Kopie im
Checkout. Entry: `coach catalog`
(Alias `coach agent`). Node under `~/dev/backend` is **not** the catalog.
Ownership: [docs/OWNERSHIP-MAP.md](docs/OWNERSHIP-MAP.md).

## Plan source ownership (2026-10-30)

Plan owns training-plan/program authoring, workout-template editors and plan
versioning/assignment code. Coach consumes the pinned `modules/plan` Git submodule; do not
maintain a second editor or use an unpinned sibling checkout. Change Plan at
`~/plan-dev`, commit, verify, then deliberately advance Coach's pointer. Publish
Plan before pushing a Coach commit referencing it. Since 2026-11-05 `modules/plan` holds
only Plan-specific files; everything shared comes from `fitness-dev/src` via
`modules/plan/vite-fitness-overlay.mjs` (path: `FITNESS_ROOT`, else sibling
`../fitness-dev`; CI checks it out per `modules/plan/fitness.ref`). Coach retains access control,
client selection, navigation and Hosting ownership. `modules/plan` bleibt immer auf dem
`master`-HEAD von Plan — Checkout und gespeicherter Gitlink zeigen jederzeit auf genau
diesen Commit; der Gitlink wird nie auf einen anderen Commit verschoben.

## Local planning

`/coach/local.html` uses the existing Coach server on 9150, the pinned Plan editor
and Plan-owned Python runtime. Client roots come from klienten-python config;
never create a duplicate client registry or serve workspace/klienten source trees.
Local writes go only to native `data/training-plans`; legacy files require explicit
import. Saving/releasing locally must never automatically publish to Firestore.
See `docs/LOCAL-PLANNING.md`.

## Coach ↔ Klienten-Kommunikation (2026-11-01)

Vor Änderungen [docs/COACH-COMMUNICATION.md](docs/COACH-COMMUNICATION.md) und
[Runbook](docs/COACH-COMMUNICATION-RUNBOOK.md) lesen. Coach besitzt die explizite
Klientenauswahl; Fitness bindet seine Seite an die eigene Cloud-Auth-UID.
Nachrichten/Lesestände liegen in `coachConversations`, außerhalb der alten
Fitness-Owner-Regel. Regeln gehören VitalOS; App-Veröffentlichung setzt deren
autorisierten Release voraus. Kein Versand an reale Konten als Entwicklungstest.
Planbezug ist eine Referenz, keine Planfreigabe. Keine Nachrichten durch
`coach-sync`, Enrichment oder eine zusätzliche Klienten-Registry leiten.

## Org-Taskwarrior (global) — gilt fuer alle Agenten der VitalOS-Org

Verbindlich fuer alle Agenten (Vibe, Claude, Codex, Gemini) in Org-Kontexten
(Owner-Weisung 2026-11-07):

1. EINE globale Org-Task-DB — KEINE eigenen Rollen- oder Repo-DBs mehr:
   `TASKRC=~/.local/state/vitalos-org/taskrc` (DB liegt daneben in `task/`).
   Alte Repo-DBs sind archiviert unter `~/.local/state/vitalos-org/archive-repodb/`.
2. Daniels private Taskwarrior-DB (`~/.task`, u. a. Hotlist `+hot`) bleibt
   TABU fuer Schreibzugriffe — nur lesend (CEO-Runde: Task `status:pending +hot`).
3. Rolle = Tag: Jeder Agent taggt seine eigenen Aufgaben mit seiner Rolle:
   `+ceo`, `+cto`, `+al`, `+pm`, `+alpha`, `+betta` …
4. Abteilung/Repo = project: `project:fitness-dev`, `project:journal-dev`,
   `project:vitalos-prod`, `project:dotfiles`, `project:aos` …
5. Prio-Encoder (in der Org-taskrc verankert):
   - `+hit` und `+br` sind EIN Tier (Hits = Big Rocks, Koeffizient 8.0) —
     hoechste Dringlichkeit, `+hit` = `+br`.
   - `+lr` 2.0 (Little Rocks).
   - `+hot` 1.0 — NUR Potential/Sichtbarkeit, wird NIE automatisch ausgefuehrt;
     ob ein Potential jetzt anfaellt, entscheidet der Door War (Sonntagsrunde).
   - `+s` -1.0 (Sand, Zeitverschwendungsroutine).
   - `+go` ist KEINE Prioritaet und bewirkt nichts — Freigaben laufen ueber
     die Rollen (CTO-Freigabeprozess), nicht ueber Urgency.
6. Aufgaben IMMER per UUID anfassen (`task <uuid> modify|done|info`), NIE per
   ID — IDs renummerieren sich nach jedem `done` (Fehltreffer-Gefahr).
7. Guard: orgsh und die Runner verweigern den Lauf, wenn die Org-taskrc fehlt —
   kein stiller Rueckfall auf die Privat-DB.
8. Uebersicht/Rang: `TASKRC=~/.local/state/vitalos-org/taskrc \
   ~/.org/venv/bin/python ~/aos/bin/aos door plan quadrants --json`
   (Eisenhower-Sicht Q1–Q4).

## Linear-CLIs & Workspace-Keys (2026-12-12)
- `linear` v4.1.0 (offiziell) vs. `lin` v3.0.0 (alt, nur new/checkout). Keys pro Workspace: `~/.env/linear-eld.env` (eldanioo), `~/.env/linear-vit.env` (vos-vitalos, chmod 600).
- Shell-Wrapper: `linear-vit issue query --team VIT …` / `linear-eld …` (Definition in `~/.config/shell/linear.sh`, via `paths.sh` geladen). vos-vitalos = Team VIT, Projekt „VitalOS Coach" (VIT-41..46, gespiegelt als GitHub-Epic Vital-OS/coach-dev#187); eldanioo = Team ELD (ELD-263 Hevy-Benchmark, gespiegelt als Epic #186).

## Commit-Nachrichten für das VOS-Changelog

- Formuliere den Titel so, dass Nutzer die sichtbare Änderung ohne Commit-Diff verstehen. Nenne die betroffene Ansicht oder Aktion und das konkrete Ergebnis, etwa `fix(workout): Trainingsentwurf nach Reload wiederherstellen`.
- Verwende `feat` für neue Funktionen und `fix` für Fehlerkorrekturen. Kennzeichne reine Technik- oder Doku-Änderungen entsprechend, damit sie aus dem Changelog herausgefiltert werden können.
- Prüfe bei einem Squash den endgültigen Commit-Titel auf `master`. Der Changelog übernimmt die Titel der dort veröffentlichten Änderungen.
