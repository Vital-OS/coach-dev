> **Historischer Architektur-Bestand.** Aktuelle Einstiege: [README](../README.md),
> [Coach-Server](COACH-SERVER.md) und [Coach-Workspace](COACH-WORKSPACE-LAYOUT.md).
> Die folgenden Abschnitte sind datiert; alte Pfade und Release-Beschreibungen
> darunter sind nicht als aktuelle Anleitung zu verwenden.

# Coach and its client Shell

Coach is the standalone coach-facing product. Trunk und Default-Branch: `master`. The current layout uses `src/api/`, `src/app/` and Gitlinks under `modules/`; the VitalOS meta-repo is intentionally not a Coach submodule.

```text
coach-dev/                  Coach product and pnpm workspace root
  src/api/server.py         Coach API on :9150
  src/app/                  Coach PWA source; build to dist-coach/
  modules/plan/             Pinned Plan app repo
  modules/fitness/          Pinned fitness-dev app repo
  modules/backend/          Shared backend checkout
  modules/kb/               Fitness catalog/KB repo
```

## CoachDeck und Athletenportal als zusätzliche Schichten

Der Coach Hub (`vos-coach.vercel.app`) und die Coach-PWA (`vos-coach.web.app`)
bleiben eigenständig und direkt nutzbar. Bestehende Einstiege, Berechtigungen
und Schreibwege bleiben erhalten. Beide neuen Oberflächen sind optional.

- CoachDeck bündelt für den Coach die Betreuung über mehrere Klienten hinweg.
- Das eigenständige Athletenportal (`https://athlet.vitalos.at/`, Repo
  `Vital-OS/athletenportal`) zeigt dem angemeldeten Klienten seine freigegebenen
  Inhalte. Es ist nicht Teil des Coach-Builds. Fitness, Fuel, Relax und Memoirs
  bleiben direkt nutzbar.

CoachDeck nutzt für Portalaufgaben die Firebase-UID des verknüpften
Workspaces und das Gespräch unter `coachConversations/{uid}/messages`.
Der Coach sendet `Aufgabe · <Text>`, das Portal antwortet mit
`Erledigt · <Nachrichten-ID> · <Text>`. Das separate Prototyp-Board
(`/api/tasks`) erhält keine Kopie. Das Portal wertet die letzten 100
Nachrichten aus. CoachDeck kann auch ältere Aufgaben zeigen.

Die [Identity Bridge der Zentrale](https://github.com/nimmsel23/vos/blob/main/IDENTITY-BRIDGE.md)
nutzt `vitalos-prod` für interne Rollen. Die APIs `/v1/registry` und
`/api/workspace` erteilen keine Coach-Rechte in `fitness-aos`. Für den
Portalzugriff braucht CoachDeck weiterhin ein ID-Token aus `fitness-aos`.
Die lokale Projektprüfung dient der Fehlererkennung. Firestore prüft die
Identität und die Rechte für das jeweilige Gespräch. Weder ein identischer
UID-Text noch eine Supabase-Rolle ersetzt diese Prüfung.

## Checkout and updates

```sh
git submodule update --init --recursive
pnpm install
```

Update each app pin independently from its owning repo. `fitness-app` is the Fitness app source (`Vital-OS/fitness-dev`); `backend/fitness/catalog/kb` is the separate catalog repo (`nimmsel23/fitness`). Do not add VitalOS as a meta-submodule or treat its nested pins as Coach workspace members. Do not add Coach beneath VitalOS.

Das Coach-Portal startet über `coach.html` → `app/src/coach-main.jsx` → `CoachShell.jsx` (React). Alle anderen Einstiege leiten nur dorthin weiter: Hosting-Rewrite `**` → `index.html`, `index.html` und `coach-shell.html` → `app/src/vue-shell/main.js` (5 Zeilen, `window.location.replace` auf `coach.html`, auch auf localhost). `app/` ist die Quelle des einen Hosting-Builds `dist-coach/` (Build: `pnpm run build:firebase:coach`, Vite-Config `app/vite.config.js`, Einstiege `coach-shell.html`, `index.html`, `coach.html`, `crm.html`). `crm.html` liegt im Repo-Root und wird beim Build nach `app/` kopiert; es lädt `src/crm/crm-main.js`. Nicht gebaut und von keinem Einstieg geladen: `app/src/App.jsx` + `main.jsx` (aus `fitness-dev` kopiert, nie ein Coach-Einstieg) und `vue-shell/frameRoute.js` (iframe-Hash-Sync, von nichts importiert). Ein `local.html` gibt es im Repo nicht. Die Beschreibung der Vue-Shell als eingebettete Hülle um `coach.html` trifft den Code nicht. Zu `vue-shell/`: [Coach Vue Workbench](COACH-VUE-WORKBENCH.md) (Inhalt nicht gegen den Code geprüft). The Plan editor remains owned by the pinned `modules/plan` submodule; client delivery uses its established Firebase contract.

### Data planes (Owner 2026-12-01)

Klientendaten wurden bewusst von User-/Produktdaten getrennt, damit sie nicht
gemeinsam bei Google landen. Der Laptop war dieses Zwischenstück. **Supabase
`vos` übernimmt diese Rolle** (Ops-/Klientenebene). Firebase bleibt Produkt/User.
`crm_*` / `crm.html` ist nur die erste Ops-Fläche darauf — nicht „CRM-only“ als
Endziel und nicht der Ort, um Hub/Schmiede/Konsole in `app/` zusammenzuschütten.

Plan ownership and update procedure: [Plan editor integration](COACH-PLAN-WORKFLOW.md).

## Coach releases

- Der feste Kanal `dev` entfällt. Hosting-Deploys laufen nicht auf `pull_request`: der Lauf käme aus dem PR-Code und hätte die Firebase-Secrets. Der Build auf dem PR bleibt `check.yml`.
- Check läuft auf jedem Pull Request gegen `master` und auf jedem Push auf `master`.
- Live geht bei jedem Push auf `master` los (Pfadfilter in `deploy-coach.yml`, Owner 2026-12-04). Dependabot-Bumps lösen keinen Live-Deploy aus (`package.json` steht nicht im Filter, nur Code in `app/`, `workspaces/`, `scripts/`, `firebase.json`). Weiter möglich: `Deploy Coach` mit `production=true` auf `master`, oder `bin/coach-release`.
- `vos-ship coach --yes` delegates to `bin/coach-release --yes`: deploy the published Coach `master` SHA through Coach CI, wait for success, then verify `release.json` on Hosting. `--dry-run` prints the flow. Local dirty files are never deployed by this command. It does not push source, merge branches, bump VitalOS or deploy rules.
- `pnpm run firebase` also builds and deploys the current checkout directly.
- `~/vitalos/bin/coach-release` is a compatibility entrypoint to Coach's command. Coach is excluded from `vos-release --all`.
- Firestore rules remain owned by VitalOS. Coach only deploys `hosting:coach`.
- VitalOS Shell production remains on `master`; the `coach` branch has no automatic Shell production deploy.

No VitalOS-pointer update is required for Coach Hosting. Publish the pinned Plan commit before Coach. The initial migration branches have been published; the Coach push passed preview CI. The old clean `~/vitalos/coach-app` checkout, including ignored local files, is retained at `~/coach-dev/.worktrees/legacy-vitalos-coach`.

## Local commands and inherited tooling audit (2026-10-20)

`pnpm run dev` and `pnpm run ui:dev` run Vite in Coach mode (`--config app/vite.config.js`, port 5902) and open `/coach.html`; they do not launch or reuse the Fitness Node API. `pnpm start` runs the Python Coach server on loopback port 9150; Catalog UI is at `/` and `dist-coach` at `/coach/`. See [COACH-SERVER.md](COACH-SERVER.md). The Vite API proxy points to the shared Coach backend on `9150`. Fitness, Fuel and Relax use explicit domain namespaces there.

`pnpm run deploy` builds and deploys Coach Hosting, as does `pnpm run firebase`. Local systemd staging/prod deployment is not implemented for Coach. `deploy.sh`, `deploy:local`, `deploy:prod`, and the inherited `fitness*ctl` executables return an error before accessing Fitness directories or services. Manage real Fitness services from the Fitness repository.

The commit hook checks Coach HTML/assets, configs, source, generators, KB and the VitalOS pin. The documentation auto-commit hook commits only the changed documentation path, preserving other staged work. The active CI is Coach-owned. Firebase config contains only Coach Hosting; inherited Functions sources and legacy server/runtime files are not deployment entrypoints. Shared Firebase project `fitness-aos`, backend/data contracts and catalog paths keep their established names.

## Klienten-Integration (2026-10-24, Branch `integrate-klienten`)

`klienten-dev` (ClientForge/Konsole-UI) und `klienten-python` (FastAPI-Backend, vormals :5200) werden Teil von Coach. Stand: Backend und Plan-Push sind integriert, die UI-Zusammenlegung steht noch aus.

### Eine App auf :5200 (`coach_klienten.py`)

`coach_klienten:app` baut `server.create_app()` (Domain-Proxys, Coach-UI, 6Pack) und setzt die Routen von `klienten_manager.main` (`/k/*`, `/api/clients`, `/konsole/*`, `/clientforge/*`, …) davor. Reihenfolge:

1. spezifische Klienten-Routen vor den Coach-Catch-alls (`/api/<domain>`-Proxys würden `/api/clients` sonst an Fitness weiterreichen),
2. generische `/{client_id}/…`-Routen erst direkt vor dem Frontend-Catch-all (sonst überdecken sie `/health`, `/_coach/*`),
3. `/`, `/health`, `/docs`, `/openapi.json` der Klienten-App werden ausgelassen, Coachs eigene bleiben.

Läuft im venv von `klienten-python` (`psycopg2`/`sqlalchemy` werden beim Import gebraucht; das System-Python hat sie nicht):

```sh
~/dev/coach-dev/klienten-python/.venv/bin/python3 -m uvicorn coach_klienten:app --app-dir ~/dev/coach-dev --host 127.0.0.1 --port 5200
```

Unit-Vorlage: `systemd/coach-klienten.service` (**nicht installiert**; `coach-api.service` :9150 und `klienten-dev.service` sind unverändert). Getestet wurde nur mit `TestClient` gegen die echten Daten, noch nicht als laufender Dienst.

Klientendaten: `~/.local/Klienten/<id>/` (`CLIENTS_ROOT`, Profil `client.json`, `data/plan.json`, `KLIENT.md`); sessions/journal sind bei bekannter `firebase_uid` Symlinks nach `~/.aos/…`. Beim Auflisten taucht `bin` (Skriptordner) fälschlich als Klient auf, bisher nicht gefiltert.

### Plan → Firestore (`coach_plan_push.py`)

Quelle der Wahrheit für Trainingspläne ist `<Klient>/data/plan.json` (`{einheiten:[…]}`, PlanEditor-Format). Jede Einheit wird zur Routine `fitness/<firebase_uid>/routines/plan-<einheit-slug>` mit Übungen in `…/exercises/<nn>-<übung>` (Schema wie `src/lib/db/firestore/routines.js`, das der Plan-Tab der Klienten-App liest).

- IDs deterministisch, erneuter Push überschreibt statt zu duplizieren; `created_at` bleibt erhalten.
- Nur Routinen mit `source: "klienten-plan"` werden geändert oder entfernt (z. B. wenn die Einheit aus dem Plan verschwindet). In der App angelegte Routinen und fremde Routinen mit gleicher ID bleiben unberührt. Übungen, die im Plan fehlen, werden aus der gepushten Routine entfernt.
- Gewichte werden nur übernommen, wenn im Plan eine Zahl steht (`""`/unbekannt → `targetWeight: null`, `BW` → `bodyweight_reps`). Pausen („60s", „2min") → Sekunden.
- Läuft im System-Python (hat `firebase_admin`; Service-Account `~/.env/firebase-fitness.json`), nicht im Klienten-venv.

Auslöser:

```sh
python3 coach_plan_push.py <client-id> [--dry-run]     # CLI
http POST :5200/k/<client-id>/plan/push dry_run==true  # Endpoint der kombinierten App
```

und automatisch: ein erfolgreiches `POST/PUT /k/<id>/plan[/client]` bzw. `/api/client/<id>/plan` in der kombinierten App startet den Push im Hintergrund (fire-and-forget, Fehler nur im Dienst-Log). Der Auto-Push wirkt erst, wenn der Dienst mit `coach_klienten` läuft; bisher wurde nur der manuelle Push real ausgeführt (Jakob, Push-Routine vom 24.10.).

Tests: `tests/test_plan_push.py` (Umwandlung, Idempotenz, Schutz fremder Routinen, Entfernen eigener) gegen eine In-Memory-Fake-DB.

### Noch offen

1. Dienste umschalten: `coach-klienten.service` installieren, `klienten-dev.service` (:5200, bisher eigener uvicorn) bzw. `coach-api.service` (:9150) ersetzen.
2. UI: ClientForge/Schmiede und Coach-SPA bleiben parallel (unterschiedliche SOTs); Zusammenlegung bewusst offen — siehe Konflikte unten.
3. `CLAUDE.md` von coach-dev neu schreiben (beschreibt noch fitness-dev); Filter für `bin` in der Klientenliste.
4. Einseitig: Änderungen eines Plans in der App fließen nicht nach `plan.json` zurück.

## Coach Centre + C-Suite (2026-11-24)

Coach-only Werkstatt (kein Klient sieht coach-dev). Nicht Org-/VitalOS-Meta-Rollen.

- **Hub:** `coach-centre.html` → `:9150/coach/` und Tailnet `:8443/coach/`.
- **Git-Brain (SOT):** `workspaces/{coo,cmo,cpo,cto,cfo}/` — `system-prompt.md` + `skills.json` werden vom Dashboard per `fetch('./…')` geladen (kein Firestore-Sync fürs Brain). `dashboard.html` + `config.json` + `knowledge/`.
- **CEO-Portal:** `ceo.html` → `/coach/ceo` (Firebase Auth, Tabs → iframe `/coach/workspaces/<role>/dashboard.html`, `postMessage` Auth). Optional `VITE_CEO_EMAIL`.
- **Static:** `/workspaces/*` und `/coach/workspaces/*`; Build-Kopie nach `dist-coach/workspaces/`. Shared HITL: `_shared/runtime.js`.
- **Routen:** `/coach/cmo|cso|cpo|cto|cfo`; `/coach/coo` → dashboard; React unter `/coach/coo/react`.
- **State (Queue):** Firestore `csuite/{role}/approvals` wenn Auth+Rules; sonst localStorage. Brain bleibt Git.
- **Rules:** `firestore.rules.part` (`isCoach` only) — Deploy über VitalOS-Import, nicht aus Coach.
- **Agent-Bridge:** `POST /api/csuite/run` akzeptiert optional `systemPrompt`/`skills` vom Client; sonst Dateien aus `workspaces/`.
- **MVP-Grenzen:** Kein automatischer Outbound-Send.
- **Auftrag aus der Cloud-Oberfläche (2026-12-04):** Der Hub auf Vercel (`vos-coach.vercel.app`) startet einen C-Suite-Lauf im Browser des Owners direkt gegen `coach-api` im Tailnet (`workspace-ui/src/csuite-run.js`, Formular in `coach-centre.html`). Das Tailnet ist die Anmeldung: kein Firebase- oder Supabase-Token. `coach_csuite.guard_cloud` lässt nur Tailnet-Peers (oder Loopback hinter Tailscale Serve) mit der Herkunft aus `COACH_CSUITE_CLOUD_ORIGINS` (Standard `https://vos-coach.vercel.app`) zu und sperrt den Funnel. Freigegeben sind nur `GET /api/csuite/engines`, `GET|POST /api/csuite/runs` und `GET /api/csuite/runs/{id}`. Entscheidung, Dokument, Issue und Stand bleiben lokal. Aus der Cloud werden `systemPrompt` und `skills` verworfen, Auftrag (8000 Zeichen) und Kontext (50000 Zeichen) sind begrenzt. Der Entwurf wird angezeigt, die Freigabe passiert lokal. Supabase erhält dadurch keine Trainingsdaten: Workout- und Ernährungslogs bleiben in Firestore bzw. lokal.
- **Vercel-Einstellungen `vos-coach` (Owner 2026-12-04):** Schutz nur für Vorschauen (`ssoProtection: preview`), die Produktion ist ohne Vercel-Login erreichbar; sie enthält nur Hub und Praxis, Daten schützen Supabase-Login und RLS. Ignored Build Step: `ignoreCommand` in der Root-`vercel.json` (`sh scripts/vercel-ignore.sh`) überschreibt die Projekteinstellung für `vos-coach` und `coach-dev`. Gebaut wird nur, wenn sich `workspace-ui/`, `vercel.json`, `scripts/prepare-workspace-cloud.mjs` oder das Skript seit dem zuletzt erfolgreich gebauten Stand ändern (`VERCEL_GIT_PREVIOUS_SHA`); Dependabot-, Python- und Doku-Merges werden übersprungen. Fehlt die Variable oder der Commit im flachen Clone (`git cat-file -e`), wird gebaut (Exit 1). Nur ein leerer Diff (Exit 0) überspringt. Andere Git-Status werden auf Exit 1 gelegt, damit der Deploy nicht abbricht. Offen: ob übersprungene Builds nicht auf das Tageslimit (100/Tag, Hobby) zählen. Git-Deployments für `vos-coach` und `coach-dev` (beide Root `.`, dieselbe Root-`vercel.json`; `app/` hat keine) laufen nur auf `master`: `git.deploymentEnabled` setzt `master` auf true und `**` auf false. Ein Treffer mit true gewinnt, die Produktion auf `master` bleibt damit aktiv. Vercel liest `vercel.json` vom gepushten Branch; langlebige Branches wie `dashboard` lösen weiter aus, bis dieser Stand dort liegt.
- **Tailnet-Login für die Firebase-App (2026-12-04, standardmäßig aus):** `coach_tailnet_login.py` übersetzt das Tailnet-Login in ein Firebase-Login. `POST /api/tailnet-login/token` liefert mit `auth.create_custom_token(OWNER_UID)` ein Custom Token, die App meldet sich mit `signInWithCustomToken` an (Knopf „Mit Tailnet anmelden“ im Coach-Zugang, `app/src/views/Coach/tailnetLogin.js`, `signInTailnet` in `firestore/core.js`). Der Knopf erscheint nur, wenn `GET /api/tailnet-login/status` bestätigt; Google/E-Mail bleiben unverändert. Gleiche UID = gleiche Daten und Coach-Rolle (Rules und `require_coach` prüfen UID/Rolle, nicht E-Mail). **Schalter:** `COACH_TAILNET_LOGIN=<tailnet-login>` (Komma-Liste) in `~/.config/coach/backend.env`; ohne Wert antworten beide Routen 404. Optional `COACH_TAILNET_LOGIN_ORIGINS` (Standard `https://vos-coach.web.app`). **Neustart nötig** (`systemctl --user restart coach-api`, Owner), der Pfad `/api/tailnet-login` muss unter `:8443` per Tailscale Serve erreichbar sein. **Prüfungen:** kein Funnel-Header, `Tailscale-User-Login` in der Liste, Absender-IP im Tailnet (uvicorn übernimmt sie hinter Serve aus `X-Forwarded-For`), Host `*.ts.net`, `Origin` vorhanden und exakt erlaubt; höchstens 6 Tokens pro Minute; Antwort `no-store`; Log nennt weder Token noch Login. Das Custom Token wird lokal mit dem Dienstkonto `~/.env/firebase-fitness.json` signiert (kein „Service Account Token Creator“/signBlob nötig) und gilt 1 h; die daraus entstehende Firebase-Sitzung hält danach wie bei Google (Sperren: `auth.revoke_refresh_tokens(OWNER_UID)`). **Grenzen:** (1) Das Tailnet ist der einzige Faktor: jedes Gerät im Tailnet mit dem Owner-Login (entsperrtes Handy, kompromittierter Knoten) bekommt volle Owner-Rechte in der App. Getaggte Knoten tragen keinen Login und werden abgelehnt. (2) Die Identitäts-Header sind für Prozesse auf dem Laptop fälschbar (direkt an `127.0.0.1:9150`, ebenso `X-Forwarded-For`); ein LocalAPI-`whois` hilft dagegen nicht, weil die gefälschte IP auf ein Owner-Gerät zeigen kann. Ein solcher Prozess läuft unter dem Benutzer des Dienstes und könnte das Dienstkonto ohnehin lesen, bekommt hier also nicht mehr Macht. (3) Webseiten im Browser des Owners scheitern an der Origin-Prüfung (der globale Wildcard-CORS ändert daran nichts, die Prüfung ist serverseitig). (4) Wer die Ablage des Dienstkontos oder `coach-api` kontrolliert, kontrolliert ohnehin alles. Die Profil-Metadaten (`fitness/<uid>/profile/metadata`) überschreiben E-Mail/Name nicht mehr mit leeren Werten, weil Custom-Token-Sitzungen beides nicht haben. Tests: `tests/test_tailnet_login.py`, `app/src/views/Coach/tailnetLogin.test.mjs`.
- **Entwicklung der Oberfläche:** `pnpm run workspace:dev` (Vite, Port 5904, lokale Variante mit Proxy zur `coach-api`) oder für die Cloud-Variante `npx vite --config workspace-ui/vite.cloud.config.js`. Auf `localhost` und `*.ts.net` blendet der Hub das Cloud-Auftragsfeld aus (dort gibt es die C-Suite-Seiten selbst); es erscheint nur auf der Cloud-Herkunft.

### Parallelflächen (Stand Audit 2026-11-24)

Drei lokale/cloudige Coaching-UIs laufen bewusst nebeneinander — nicht vermischen ohne Owner-Entscheidung:

| Fläche | Route | SOT |
|--------|-------|-----|
| Schmiede | `/schmiede/` | `~/.local/Klienten`, `plan.json`, eigene Editoren |
| Lokal-Planung | `/coach/local.html` | `training-plans/` + `@plan` |
| Cloud Coach | `/coach/coach.html` | Firestore `fitness/{uid}` |

Weitere Doppelungen: Habits (Schmiede-Logs vs. HabitCycle), Notizen (Disk vs. Messages), Klientenliste (Slug vs. Firebase-UID). Docs, die noch `/clientforge/` als Planstudio oder `~/dev/klienten-dev` als UI-Root nennen, sind veraltet (`KLIENTEN_UI_ROOT` → in-repo `klienten-ui`).

## Plan documents and catalog failures (2026-10-31)

Coach imports `PlanDocument` and `clientView` from pinned `modules/plan` for
"Plan ansehen" on published client plans. The same document renderer supplies
local authoring previews and A4 printing. Published snapshots remain distinct
from coach drafts; assigning or delivering a plan stays explicit.

Catalog actions in Hosting remain Firestore commands consumed by `coach-sync`.
Heartbeat means worker liveness, not successful commands or HTTP readiness.
The status chip shows failures since worker start and the last failure message.
Inbox/Catalog/Enrichment APIs run in-process on Coach `:9150`
(`fitness_api: local`); the old `:8100` `fitness-preview` upstream is gone.
Worker and API share `coach-dev/fitness/` (SOT). See `docs/OWNERSHIP-MAP.md`
and `docs/COACH_APP.md`.

## Source correction (2026-10-31)

SourceEditor is the shared source-assignment surface in inbox, inspector and
approved catalog. Search uses the local raw sources through the worker, not the
curated pool which can hide imported alternatives. Explicit assignments replace
old IDs; removed links remain disconnected until manual selection. Correcting
sources does not silently regenerate or reapprove existing AI descriptions.

## Python tool entrypoint (2026-10-31)

`bin/coach` / `coach_cli.py` own the CLI namespace for Coach tools currently
implemented in Fitness Python. Commands dispatch lazily into the sibling source
checkout using its installed uv environment. Logging, client console/drafts,
workout entry, catalog/inbox, data/worker sync, runtime data, notifications/push,
mail/activity and service control remain domain-owned implementations.
Old executable names work as aliases and standalone commands. See COACH-CLI.md.

## Coach/Klienten-Kommunikation (2026-11-01)

Aktueller Einstieg: [Kommunikationsvertrag](COACH-COMMUNICATION.md) und
[Runbook](COACH-COMMUNICATION-RUNBOOK.md). Der Nachrichten-Tab verwendet Firestore
direkt und führt keinen neuen Dienst oder Gateway-Umbau ein. Coach-UI,
Fitness-Client und zentrale VitalOS-Regeln sind getrennte Release-Bestandteile.
Historische lokale Dienst-Umbaupläne dieses Dokuments sind keine Voraussetzung
für die Nachrichten. Ein grüner Worker-Heartbeat sagt nichts über diesen Kanal.

## Central rules import (2026-11-01)

Coach owns `firestore.rules.part` for `coachConversations`; Plan owns `planResponses` in its fragment. VitalOS imports the committed Coach fragment into `firestore/coach.rules.part` with source provenance, then `node scripts/build-rules.mjs` composes all app fragments. Only the central VitalOS rules workflow deploys them. This does not require the VitalOS application source in Coach.

## Functional checks before Hosting builds (2026-11-12)

`pnpm run test:coach:functional` runs the offline Firestore adapter tests,
Insights adapter contract tests and `app/src/views/Coach/*.test.mjs` (client console
aggregation, routing, feed highlights and 6Pack progress). Both `Check (Coach)`
and `Deploy Coach` run it as a required step before generating KB data/building.
A failed test stops the workflow before publication.

This is a logic-level gate. The isolated Insights/Habit browser fixture remains
separate; authenticated Firebase round-trips and real iPhone/iPad Safari
acceptance are not established by this command. Production release identity
is observable at `https://vos-coach.web.app/release.json`; a successful local
command or dev push does not prove production publication.

## Cache invalidation during pending reads (2026-11-12)

`clientDataIdb.js` records an in-memory revision per queried key. Deleting one
snapshot or a prefix advances the corresponding revisions before accessing
IndexedDB. A loader started under an older revision must repeat its read;
its outdated response cannot publish a `vos-coach-cache` event or restore the
invalidated snapshot. This covers profile writes and Habit/Feed invalidation.
The revision is checked again after persisting a snapshot to cover invalidation
while the IndexedDB transaction was pending. Backend loader failures still
propagate; they do not authorize publishing the obsolete response.

`clientDataIdb.test.mjs` covers individual and prefix invalidation, unrelated
keys and a failing retry without IndexedDB. It belongs to the required
`test:coach:functional` command. The existing isolated browser fixture also
verifies a cache hit followed by invalidation during a delayed refresh against
real browser IndexedDB: only the fresh retry is stored and published. This
protects responses after invalidation; it is not a general transaction system
or proof of server acknowledgement for offline writes.


## Authentication dialog context and mobile viewport (2026-11-12)

`AuthGateModal` accepts `productName` and `requiredAccess`; CoachShell supplies
VitalOS Coach and mandatory login. The existing Fitness/Plan callers retain
those props' original demo defaults. Coach copy explains that a newly created
account still needs Coach access. This does not change access control.

The dialog scrolls within `100dvh - 2rem`, email/password use 16px text and
explicit accessible labels/autocomplete, and the close action has a 44px target.
On opening, focus moves to email; Tab wraps within inputs/buttons and Escape
closes and restores focus to the previous control. The listener uses the latest
close callback without restarting the focus effect for each typed character.
The isolated browser fixture `?login` checks copy, four viewport sizes, font
size, Tab/Shift-Tab wrapping, Escape and restored focus. Real Safari keyboard
behaviour remains a separate device acceptance requirement.

## Gemeinsamer COO-Arbeitsplatz (2026-11-27)

`/coach/coo` verbindet die bestehende Klientenauswahl mit Kalender, Notizen,
Plänen, Trainingsdaten und Entwürfen. Workspace und Planeditor sind direkt
verlinkt; ihre jeweiligen Ablagen bleiben erhalten. Der Workspace wird nicht
pauschal als KI-Kontext eingelesen.

`GET /api/csuite/coo/clients/<id>/log` verwendet die Services von `fitness-log`
(exakter Registry-Slug, verknüpfte UIDs): 90 Tage, maximal 30 Trainingstage und
20 frühere Konsolen-Entwürfe. Die CLI fasst mehrere Einheiten pro Tag zusammen.
Frühere Konsolen-Entwürfe sind zur Ansicht; ihre Freigaben werden nicht migriert.
„Verlauf mit COO auswerten“ übergibt diesen sichtbaren Stand ausdrücklich an die
KI. Der Server lädt ihn erneut und prüft seine Revision vor dem Start.

Neue und bestehende COO-Ergebnisse zeigen Markdown als bereinigte Leseansicht,
mit separatem Bearbeiten-Modus. Freigabe eines klientengebundenen COO-Entwurfs
committet ausschließlich den geprüften Text unter
`~/vitaltraining/klienten/freigaben/<id>/<datum>-<auftrag>.md` im bestehenden
`nimmsel23/business-vitaltraining`-Repository. Kein Push, keine Nachricht und
keine Änderung am Klientenstamm. SHA und Zielpfad erscheinen im Ergebnis.
Git-Fehler lassen den Auftrag offen. Bereits committed Dokumente werden durch
einen neuen Entwurf korrigiert. Ungebundene alte Aufträge behalten die bisherige
Dokumentfreigabe. `COACH_CLIENT_ARCHIVE_ROOT` kann einen bestehenden Checkout
desselben Repositorys wählen; Tests verwenden ausschließlich temporäre Repos.

Der lokale Jobzustand liegt in SQLite (`coach_csuite_runtime.py`), nicht im alten
Firestore/localStorage-Fallback. Private API-Routen bleiben lokal geschützt.
