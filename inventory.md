# Inventur Vital-OS/coach-dev (Stand master 4141671a, 2026-12-28)

Alle Pfade relativ zu `repo/`. `APP` = `repo/src/app/src`. Die App liegt jetzt unter `src/app` (früher `app/`).

## App und Einstieg

**Lücke in der Konfiguration:** `.dashboard/inventory.yml`, `PRODUCT.md` und `apps/*/PRODUCT.md` fehlen. Es gibt keine vom Owner bestätigte Produkt-Wahrheit zum Abgleich. Die Einstiege stammen aus `package.json`, `firebase.json`, `src/app/vite.config.js` und den HTML-Dateien.

Aktive Einstiege:
- **Coach-Konsole** (einziger ausgelieferter App-Build). `build:firebase:coach` baut mit `--mode coach` nach `dist-coach` (`package.json:26`). `prepare-coach-dist.mjs:1-3` kopiert `coach-shell.html` zu `index.html`. `coach-shell.html:19` lädt `src/vue-shell/main.js`. Das leitet nur auf `coach.html` um (`src/app/src/vue-shell/main.js:1-4`). `coach.html:29` startet `coach-main.jsx` und damit `shell/CoachShell.jsx`. Tabs: Dashboard, Klienten, Anfragen, Katalog, Bibliothek, Nutzung (`APP/shell/NavigationItems.js:7-12`). Dazu `#/push` über die Glocke (`APP/shell/CoachShell.jsx:208,234`). Standard- und Zen-Modus (`APP/views/Coach/uiModes.js:13-16`).
- **Klientenschmiede-CRM** (`crm.html`, Supabase). Build-Eintrag in `src/app/vite.config.js:175`. Rewrites `/coach/crm` in `firebase.json:78-87`.
- **Workspace-UI** (eigener Build, `workspace:dev`, `package.json:48`). `ceo.html`, `coo.html`, `coach-centre.html`, `practice.html`, `local.html`, `clientforge.html`. Rewrites in `firebase.json:14-190`. Hier nicht inventarisiert (siehe unten).

**Wichtige Änderung:** Die Fitness-App (`main.jsx` → `App.jsx`, Tabs Training/Review/Lernen/Atlas/Setup) hat keinen Einstieg mehr. `index.html` leitet nur noch auf `coach.html` (`src/app/index.html:6-8`). Keine HTML-Datei lädt `main.jsx`. Mit `grep` findet sich nur `coach.html`, das `coach-main.jsx` lädt. Der Coach-Build enthält sie nicht (Commit `cb80ea32` „Athletenportal aus Coach-Build entfernen“, laut `work/evidence.json`).

## Funktionen nach View

Stand-Skala: Idee, Gerüst, halb fertig, benutzbar, verwaist. AUDIT.md-Dateien gelten nur als datierte Behauptung. Die Erreichbarkeit wurde im Code geprüft. Backend, Rules und Zustellung wurden nicht geprüft.

| Bereich | Einstieg / Nutzeraufgabe | Stand | Was fehlt | Beleg |
|---|---|---|---|---|
| Coach – Dashboard | `coach.html#/dashboard` (Standardroute). Aktivitäts-Feed: ungelesene Nachrichten, offene Anfragen, inaktive Klienten. | benutzbar | Feed hängt an Firestore-Reads. Es gibt Tests für die Feed-Logik. | `APP/views/Coach/index.jsx:34`, `APP/views/Coach/DashboardPanel.jsx`, `APP/views/Coach/dashboardFeed.test.mjs` |
| Coach – Klienten | `#/clients[/<uid>/<detail>]`. Liste und Detailtabs: Übersicht, Verlauf, Plan, Ernährung, Nachrichten. Unter „Mehr“: 6Pack, Habits, Fuel Frame, KI-Insights, Rotation. | benutzbar (je nach Coach-Zugang) | Der Zugriff hängt an Coach-Rechten und Firestore-Rules. Der Tab `templates` ist in der Route (`coachRoute.js:15-26`) und in `ClientsPanel.jsx:466` verdrahtet, hat aber keinen Eintrag in `clientSubTabs.js`. Er ist nur per URL erreichbar. | `APP/views/Coach/index.jsx:62`, `APP/views/Coach/coachRoute.js:14-26`, `APP/views/Coach/clientSubTabs.js:3-17`, `APP/views/Coach/ClientsPanel.jsx:443-480` |
| Coach – Fuel Frame (neu) | Klientendetail „Mehr“ → Fuel Frame (`#/clients/<uid>/frame`). Antworten und Verlauf des Klienten lesen. | benutzbar (nur Lesen) | Im lokalen Build liefert `getClientFuelFrame` laut Hinweistext nichts (`lib/db/local/coach.js:84`). Cloud-Lesezugriff hängt an den Rules. | `APP/views/Coach/ClientFuelFrame.jsx:1-10`, `APP/views/Coach/ClientsPanel.jsx:463`, `APP/lib/db/firestore/coach.js:456`, `APP/views/Coach/clientFuelFrame.test.mjs` |
| Coach – Klienten-Verlauf / Konsole | Detail `workouts`. Logs, Ø Ruhephase, Ø Makros pro Klient. | benutzbar | Datenerfassung auf Klientenseite liegt außerhalb dieser App. | `APP/views/Coach/ClientConsole.jsx:12-21`, `APP/views/Coach/ClientsPanel.jsx:454`, `APP/views/Coach/clientConsoleStats.test.mjs` |
| Coach – Anfragen | `#/inquiries`. Website-Anfragen ansehen, erledigen, löschen. Badge. | benutzbar | Die Collection `inquiries` wird von der Website geschrieben, nicht von dieser App. | `APP/views/Coach/InquiriesPanel.jsx`, `APP/lib/db/firestore/inquiries.js`, `APP/views/Coach/index.jsx:15` |
| Coach – Katalog und Übungs-Inbox | `#/catalog`. Katalog durchsuchen und bearbeiten. Übungsanfragen freigeben, löschen, neu anreichern, Duplikate zusammenführen. | benutzbar | Der Freigabe-Fluss ist laut `views/DISCONNECTED.md` strittig (die Datei ist veraltet). Die Inbox hat eine neue lokale Kopie mit Feld-Editor (Commit `aa93a9a3`). Das Zusammenspiel wurde nicht geprüft. | `APP/views/Coach/index.jsx:27-72`, `APP/views/Coach/CatalogBrowser.jsx`, `APP/views/Inbox/InboxCard.jsx`, `APP/views/Inbox/DraftEditor.jsx`, `APP/views/Inbox/draftModel.test.mjs` |
| Coach – Programm-Bibliothek | `#/library`. Programme suchen, duplizieren, löschen, an mehrere Klienten zuweisen, Vorlagen. | halb fertig (unter Vorbehalt) | Der Programm-Store und die Plan-Views kommen aus `@plan` (`modules/plan`). Das Verzeichnis ist in diesem Checkout leer. Es gibt Tests auf Datenebene. | `APP/views/Coach/ProgramLibrary.jsx`, `APP/views/Coach/trainingProgramStore.js`, `src/app/vite.config.js:89`, `APP/views/Coach/programLibrary.test.mjs` |
| Coach – Push-Einstellungen | `#/push` über die Glocke. Coach-Pushes pro Gerät, Test senden. | benutzbar (Code geprüft) | Zustellung hängt an `functions/` und FCM. Nicht im Zen-Navset, nur über die Glocke. | `APP/views/Coach/CoachPushSettings.jsx`, `APP/views/Coach/coachRoute.js:13`, `APP/shell/CoachShell.jsx:208,234` |
| Coach – Nutzung | `#/traction`. Fitness-Nutzung der letzten 7 Tage. | benutzbar | Im Zen-Modus ausgeblendet. Es braucht einen `collectionGroup`-Read (laut AUDIT, nicht geprüft). | `APP/views/Coach/TractionPanel.jsx`, `APP/views/Coach/index.jsx:63`, `APP/views/Coach/uiModes.js:14` |
| Coach – Zen-Modus | Schalter in der Shell. Nur Dashboard und Klienten, keine Sidebar. | benutzbar | Persistenz nicht im Detail geprüft. | `APP/views/Coach/uiModes.js:13-16,25`, `APP/shell/CoachShell.jsx:41-42` |
| Klientenschmiede-CRM | `/crm.html` bzw. `/coach/crm`. Magic-Link-Login, CRM-Klienten, Anamnese, Notizen. Nur für `profiles.role = 'coach'`. | benutzbar (nur Code geprüft) | Supabase-Rules und Migration liegen außerhalb. In der Coach-Konsole gibt es keinen Link (`CRM_PUBLIC_PATH` wird nur in `config.js` definiert). | `crm.html`, `APP/crm/crm-main.js:1-20`, `APP/lib/supabase/config.js:8-9`, `src/app/vite.config.js:175`, `firebase.json:78-87` |
| Workspace-UI (CEO/COO/Zentrum/Practice/Lokal) | Eigener Build. `/coach/ceo`, `/coach/coo`, `/coach/centre`, `/coach/practice` u. a. Lokale Trainingspläne: `local.html`, `clientforge.html` über `local-main.jsx`. | unklar (nur Einstiege belegt) | Inhaltlich nicht geprüft. `workspace-ui/src/local/AUDIT.md` ist eine datierte Behauptung. | `workspace-ui/vite.config.js:17-20`, `workspace-ui/local.html`, `workspace-ui/src/local/AUDIT.md`, `firebase.json:14-190` |

## Nicht erreichbare oder unklare Views

| Fund | Einordnung | Beleg |
|---|---|---|
| Fitness-App: `App.jsx`, `main.jsx` und die Tabs Training (`views/Session/`), Review (`views/WeeklyReview/`, `views/Muscles/`), Lernen (`@learn`), Atlas (`views/Exercises/`), Anamnese (`views/Anamnese/`), Fokus (`views/Fokus/`), Setup (`views/Settings/`), Hub (`views/AppGate.jsx`), Nachrichten-Inbox (Klientenseite) | **verwaist im Build.** Der Code ist vorhanden und hat Tests und AUDITs. Keine HTML-Datei lädt `main.jsx`. `index.html` leitet nur auf `coach.html`. Der Build-Input hat keinen Fitness-Eintrag. Einzelne Dateien daraus nutzt die Coach-Konsole weiter (z. B. `views/Inbox/*`, `views/Session/ExerciseList.jsx` nicht geprüft). Der Hash-Router und die Solo-Builds sind ohne Einstieg. Ob das gewollt ist (Entscheidung des Owners), ist ohne `PRODUCT.md` offen. | `src/app/index.html:6-8`, `APP/main.jsx:2`, `APP/App.jsx:5-13,598-614`, `src/app/vite.config.js:170-176`, `scripts/prepare-coach-dist.mjs:1-3`, `APP/vue-shell/main.js:1-4` |
| `@learn` (Lernen) | **unklar**. `@learn` hat keinen Alias in `src/app/vite.config.js:88-100`. Der Import steht nur in der verwaisten `App.jsx:7`. | `APP/App.jsx:7`, `src/app/vite.config.js:88-100` |
| `modules/plan` (`@plan`) | **unklar**. Das Verzeichnis ist leer (Submodul nicht ausgecheckt). Die Coach-Bibliothek und die Zuweisung hängen daran. | `src/app/vite.config.js:1,89`, `APP/views/Coach/ProgramLibrary.jsx` |
| `APP/views/Plan/` (`TrainingPlans.jsx`, `api.js`, `components/`) | **verwaist (lokal)**. Aktiv ist laut Aliasen `@plan`. Nicht Zeile für Zeile geprüft. | `APP/views/Plan/TrainingPlans.jsx`, `src/app/vite.config.js:89` |
| `APP/views/SixPack/` | **Datenhilfen, keine View**. | `APP/views/SixPack/workoutDoc.js` |
| `templates`-Detailtab | **nur per URL erreichbar** (fehlt in den Klienten-Tabs). | `APP/views/Coach/clientSubTabs.js:3-17`, `APP/views/Coach/ClientsPanel.jsx:466` |
| `views/DISCONNECTED.md`, `src/OVERVIEW.md`, Kopf von `views/Coach/AUDIT.md` | **veraltet** (Tab `dash`, `#coach`, Habits/Journal). Sie taugen nicht als Beleg für Erreichbarkeit. | `APP/views/DISCONNECTED.md`, `APP/OVERVIEW.md:20-27`, `APP/views/Coach/AUDIT.md:3-4` |
| `vitalos/`, `klienten-ui`, `catalog-ui` | **nicht inventarisiert**. `vitalos/` existiert nicht. Die anderen beiden Ordner wurden nicht untersucht. | `package.json:48`, `firebase.json:1-2` |

## Änderungen seit letzter Inventur

Vorheriger Stand: master 1bcb84a8 (2026-12-21). Jetzt: 4141671a (2026-12-28).
- **Struktur:** Die App liegt unter `src/app/` statt `app/`. Alle Pfade der Vorinventur sind dadurch umbenannt.
- **Entfernt/verwaist:** Die Fitness-App ist im Build nicht mehr erreichbar. Zuvor war sie ein aktiver Einstieg mit fünf Basistabs (Vorinventur: „benutzbar“). `index.html` und `vue-shell/main.js` leiten nur noch auf die Coach-Konsole (`cb80ea32`). Alle Fitness-Zeilen der Vorinventur sind damit auf „verwaist im Build“ herabgestuft. Die Inventur nennt weder einen Beleg für die Absicht noch widerspricht sie ihr.
- **Neu:** Coach-Klientendetail „Fuel Frame“ (`ClientFuelFrame.jsx`, Merge `11e5ed7d`). Der Tab `templates` ist in der Route eingetragen. Die Coach-Inbox hat eine lokale Kopie vor dem Issue, einen Feld-Editor und Bot-Befehle (`aa93a9a3`, `DraftEditor.jsx`, `SourceEditor.jsx`). Das Backend (Pulse-Routen für das CoachDeck, `coach_klienten_routes.py`) wurde hier nicht geprüft.
- **Unverändert:** Coach-Nav mit 6 Tabs, `#/push`, Zen-Modus, CRM-Einstieg ohne Link aus der Konsole.
- **Weiter offen:** `.dashboard/inventory.yml` und `PRODUCT.md` fehlen. `modules/plan/` ist leer. `@learn` hat keinen Alias. Der Check-Status auf master wurde nicht erneut geprüft.
