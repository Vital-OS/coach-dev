# Inventur Vital-OS/coach-dev (Stand master 1bcb84a8, 2026-12-21)

## App und Einstieg

**Lücke in der Konfiguration:** `repo/.dashboard/inventory.yml`, `repo/PRODUCT.md` und `repo/apps/*/PRODUCT.md` fehlen. Es gibt keine vom Owner bestätigte Produkt-Wahrheit zum Abgleich. Die Einstiege wurden aus Router, Navigation und Vite-Konfiguration abgeleitet. Die Inventur deckt `repo/app/src/views` ab.

Aktive Einstiege (Wurzel `repo/app/`):
- **Fitness-App** (`index.html` → `src/main.jsx` → `src/App.jsx`). Der Hash-Router sitzt in `App.jsx`. Basistabs: Training, Review, Lernen, Atlas, Setup (`src/constants/NavigationItems.js:3-35`). Dazu kommt dynamisch Anamnese oder Fokus (`NavigationItems.js:46-52`). `inbox` steht nur in `VALID_TABS` (`NavigationItems.js:60`) und in `components/layout/MobileNav.jsx:70`.
- **Coach-Konsole** (`coach.html` → `src/coach-main.jsx` → `src/shell/CoachShell.jsx`). Build-Eintrag `coach` in `vite.config.js:148`. Tabs: Dashboard, Klienten, Anfragen, Katalog, Bibliothek, Nutzung (`src/shell/NavigationItems.js:7-12`). Dazu die Route `#/push` (Glocke in der Shell, nicht in der Nav-Liste). Routen: `views/Coach/coachRoute.js:13`. Die UI-Modi Standard/Zen kommen aus `views/Coach/uiModes.js:13-16`.
- **Klientenschmiede-CRM** (`crm.html` im Repo-Root → `src/crm/crm-main.js`, Build-Eintrag `vite.config.js:149`). Das ist eine eigene Seite auf Supabase (`src/lib/supabase/*`).
- **Solo-Build** (`VITE_SOLO_TAB`, `NavigationItems.js:37-38`): zeigt nur einen Tab.
- **Externe Apps:** `#timer` und `#skills` leiten auf `vos-6pack.web.app` bzw. `vos-skills.web.app` weiter (`App.jsx:46-49`).
- **Alias-Module:** `@plan` (`vite.config.js:63`, aufgelöst über `scripts/shared-plan-root.cjs`) und `@learn` (`App.jsx:7`). `repo/modules/plan/` ist hier leer. Für `@learn` gibt es in `app/vite.config.js` keinen Alias-Eintrag. Beides ist in diesem Checkout nicht prüfbar.
- **Nicht inventarisiert:** `repo/workspace-ui/` (`local.html`, `ceo.html`, `coo.html`, `practice.html`, `hub.html`, `clientforge.html`), `klienten-ui`, `catalog-ui`. `repo/vitalos/` ist leer (Submodul nicht ausgecheckt).

## Funktionen nach View

Stand-Skala: Idee, Gerüst, halb fertig, benutzbar, verwaist. Eine AUDIT.md gilt hier nur als datierte Behauptung. Die Erreichbarkeit wurde im Code geprüft.

| Bereich | Einstieg / Nutzeraufgabe | Stand | Was fehlt | Beleg |
|---|---|---|---|---|
| Session „Heute“ | Tab Training, `#session/today`. Gate und Tagesplan öffnen, Sätze loggen, Slots, Timer-Karte, Export. | benutzbar | Reste in `PHASE*_TODO.md` nicht einzeln geprüft. | `App.jsx:598`, `NavigationItems.js:4-10`, `views/Session/index.jsx`, `views/Session/AUDIT.md` |
| Session „Plan“ | `#session/plan`. Routinen und Workouts per Deep-Link. | benutzbar (unter Vorbehalt) | Die Ansicht kommt aus `@plan/views/Plan/index.jsx`. Dieser Code liegt hier nicht vor. Im Solo-Build ist sie abgeschaltet. | `views/Session/index.jsx:14,96-98` |
| Session „6Pack-App“ / „Skills-App“ | Sub-Tabs, die auf externe Web-Apps weiterleiten. | benutzbar (nur Weiterleitung) | Die Funktion liegt nicht in diesem Repo. | `App.jsx:46-49`, `NavigationItems.js:6-7`, `lib/logExternalWorkout.js` |
| Logbuch | `#session/logbuch`. Übungs-Kodex, Rhythmus, Wochen-Chronik, Rekorde, Muskellast. | benutzbar | Kein offener Mangel gefunden. Es gibt Unit-Tests. | `views/Session/index.jsx:100-106`, `views/Logbuch/index.jsx`, `views/Logbuch/logbookStats.test.mjs` |
| Review (Bericht) | Tab Review. Wochenreport, Insights, Top-Übungen, PPL-Balance, Deload. | benutzbar | Der Export nach Obsidian braucht ein Backend (nicht geprüft). | `App.jsx:600`, `views/WeeklyReview/index.jsx` |
| Review „Muskeln“ / „Readiness“ / „Protokoll“ | Review-Subtabs `#review/muscles\|readiness\|protokoll`. | benutzbar | Datenpfade nicht im Detail verfolgt. | `NavigationItems.js:15-19`, `views/WeeklyReview/index.jsx`, `views/Muscles/AUDIT.md` |
| Lernen | `#learn/exercises\|anatomy\|quiz\|strength`. | unklar | Code liegt im `@learn`-Alias. Dieser Alias ist in `app/vite.config.js` nicht eingetragen. | `App.jsx:7,649`, `NavigationItems.js:20-26` |
| Atlas | Tab Atlas. Lokal gespiegelte Übungs-DBs durchsuchen. | benutzbar | Keine AUDIT.md. | `App.jsx:613`, `NavigationItems.js:31`, `views/Exercises/index.jsx` |
| Anamnese / Fokus | Tab Anamnese (Level 1/2). Danach Fokus mit Focus-Map. | benutzbar | Der Tab wechselt je nach `focusReady`. | `App.jsx:631-632`, `NavigationItems.js:46-52`, `views/Anamnese/index.jsx`, `views/Fokus/AUDIT.md` |
| Setup | Tab Setup. Aussehen, Training, Profil, Updates, Benachrichtigungen, lokale Dev-Optionen. | benutzbar | Push-Erinnerungen laut `DISCONNECTED.md` nur geplant. `NotificationsSection` ist nur ohne Local-Mode sichtbar. | `App.jsx:633`, `views/Settings/index.jsx:147`, `views/Settings/AUDIT.md` |
| Nachrichten (Inbox, Klientenseite) | Nur mobil unter „Mehr“. Unterhaltung mit dem Coach, Ungelesen-Badge. Nur mit Login. | halb fertig | Kein Eintrag in der Haupt-Nav. Ohne Login erscheint nur ein Hinweis. | `App.jsx:614-621`, `components/layout/MobileNav.jsx:70,129`, `views/Inbox/Inbox.jsx`, `views/Inbox/AUDIT.md` |
| Coach – Dashboard  | `coach.html#/dashboard` (Standardroute). Aktivitäts-Feed: ungelesene Nachrichten, offene Anfragen, inaktive Klienten (über 14 Tage). | benutzbar | Der Feed hängt an Firestore-Reads und `useClientActivity`. Es gibt Tests für die Feed-Logik. Das Backend wurde nicht geprüft. | `views/Coach/index.jsx:25`, `views/Coach/DashboardPanel.jsx:36`, `views/Coach/dashboardFeed.js`, `views/Coach/dashboardFeed.test.mjs` |
| Coach – Klienten | `#/clients[/<uid>/<detail>]`. Klientenliste, Übersicht, Nachrichten, Workouts, 6Pack, Insights, Habits, Training, Plan, Ernährung. | benutzbar (je nach Coach-Zugang) | Zugriff über `useCoachAccess` und Tailnet-Login. Das Backend wurde nicht geprüft. | `views/Coach/index.jsx:62`, `views/Coach/coachRoute.js:13-26`, `views/Coach/ClientsPanel.jsx:443`, `shell/CoachShell.jsx:8,36` |
| Coach – Klienten-Übersicht und Fortschritt  | Default-Detail `overview`. Profil, Programm, Schnellaktionen, Fortschritt. | benutzbar | Fortschrittsdaten kommen aus `lib/db/firestore/progress.js`. Die Datenerfassung auf Klientenseite wurde nicht verfolgt. | `views/Coach/ClientOverview.jsx:10,64`, `views/Coach/ClientProgress.jsx:65`, `views/Coach/progressTracking.test.mjs` |
| Coach – Anfragen  | `#/inquiries`. Website-Anfragen ansehen, als erledigt markieren, löschen. Badge-Zähler. | benutzbar | Geschrieben wird die Collection `inquiries` von der Website, nicht von dieser App. Der Schreibpfad liegt außerhalb. | `views/Coach/InquiriesPanel.jsx:8`, `lib/db/firestore/inquiries.js:47`, `shell/CoachShell.jsx:72-75` |
| Coach – Katalog und Übungs-Inbox | `#/catalog`. Katalog durchsuchen und bearbeiten. Übungsanfragen freigeben, löschen, neu anreichern. | benutzbar | Der Freigabe-Fluss ist laut `DISCONNECTED.md` strittig. Nicht im Detail geprüft. Die Inbox liegt jetzt im Katalog-Tab, nicht mehr unter `#/exercises`. | `views/Coach/index.jsx:27-60`, `views/Coach/CatalogBrowser.jsx`, `views/Inbox/InboxCard.jsx` |
| Coach – Programm-Bibliothek  | `#/library`. Coach-eigene Programme suchen, duplizieren, löschen, an mehrere Klienten zuweisen (mit Undo), Vorlagen aus Session. | benutzbar | Der Programm-Store kommt aus `@plan/views/Plan/lib/programStore.js`, der hier nicht vorliegt. | `views/Coach/ProgramLibrary.jsx:5-17`, `lib/db/firestore/coachPrograms.js:20,64,88`, `views/Coach/trainingProgramStore.js:2`, `views/Coach/programLibrary.test.mjs` |
| Coach – Push-Einstellungen (neu) | `coach.html#/push` über Glocken-Button in der Shell (`onPush` → `goTo('push')`). Coach-Pushes pro Gerät ein/aus, pausieren, Test senden; Vordergrund-Anzeige für `clientWorkout`, `inboxRequest`, `clientMessage`. | benutzbar (Code geprüft) | Zustellung hängt an `functions/clientWorkout.js`, FCM und Service Worker (nicht geprüft). Auf iOS nur als installierte App. Fehlt im Zen-Modus-Navset, nur über Glocke erreichbar. | `views/Coach/CoachPushSettings.jsx:11`, `views/Coach/index.jsx:74`, `views/Coach/coachRoute.js:13`, `shell/CoachShell.jsx:102,208,235,269`, `shell/coachForegroundPush.js:3-30`, `public/fitness-messaging-sw.js` |
| Coach – Nutzung | `#/traction`. Fitness-Nutzung der letzten 7 Tage. | halb fertig (Navigation abweichend) | Der Tab steht in der Nav (`NavigationItems.js:12`). Er ist aber nicht im Zen-Modus sichtbar. Die Rules müssen den `collectionGroup`-Read erlauben (laut AUDIT, nicht geprüft). | `views/Coach/index.jsx:63`, `views/Coach/TractionPanel.jsx`, `views/Coach/uiModes.js:14`, `lib/traction.js` |
| Coach – Zen-Modus  | Umschalter in der Shell. Zeigt nur Dashboard und Klienten, ohne Sidebar. | benutzbar | Persistenz und Schalter wurden nicht im Detail geprüft. | `views/Coach/uiModes.js:13-16,25`, `views/Coach/uiModeContext.jsx`, `shell/CoachShell.jsx:22-25,41` |
| Klientenschmiede-CRM  | `crm.html`. Magic-Link-Login, CRM-Klienten, Anamnese, Notizen. Nur für `profiles.role = 'coach'`. | benutzbar (nur Code geprüft) | Supabase-Rules und Migration liegen außerhalb des geprüften Pfads. Es gibt keinen Link aus der Coach-Konsole. | `crm.html`, `app/src/crm/crm-main.js:1-20`, `app/src/lib/supabase/crm.js`, `app/vite.config.js:149`, `app/src/test_crm_entry.py` |
| Übungssuche / Favoriten | Overlay in der Session-Übungsliste. | benutzbar | Nicht neu geprüft. | `views/Session/ExerciseList.jsx`, `lib/db/firestore/kb.js` |

## Nicht erreichbare oder unklare Views

| Fund | Einordnung | Beleg |
|---|---|---|
| `app/src/views/Plan/` (`TrainingPlans.jsx`, `api.js`, `components/*`) | **verwaist (lokal)**. Außerhalb des Ordners importiert niemand diese Dateien. Die Treffer sind `@plan/...`-Imports oder Kommentare. Aktiv ist die Plan-Ansicht aus `@plan`. Unter `views/Plan/` existiert weiter eigener Code; die Treffer in `Session/*` und `Coach/*` sind `@plan`-Imports, nicht Imports dieses Ordners (Stichprobe, nicht Zeile für Zeile geprüft). | `views/Session/index.jsx:14`, `views/Coach/AssignPlan.jsx:6`, `components/WeekSlider.jsx:22` |
| `app/src/views/SixPack/` | **Datenhilfen, keine View**. Es gibt keine UI. | `views/SixPack/workoutDoc.js`, `lib/logExternalWorkout.js` |
| `views/DISCONNECTED.md`, `src/OVERVIEW.md` | **veraltet**. Sie weichen von `NavigationItems.js` ab (u. a. Tabs `dash`, `Habits/Journal`). Als Beleg für Erreichbarkeit taugen sie nicht. | `views/DISCONNECTED.md`, `src/OVERVIEW.md` |
| `views/Coach/AUDIT.md` Kopfzeile | Der Text nennt Coach „nicht in der Nav“ und `#coach`. Das stimmt nicht mehr. Seit `coach.html` ist es eine eigene Konsole mit Nav. | `views/Coach/AUDIT.md:3`, `shell/NavigationItems.js:7-12` |
| Hub-Modus `AppGate` (`navMode=home`) | **erreichbar, nur per Einstellung**. | `App.jsx:79,618`, `views/AppGate.jsx`, `views/Settings/AppearanceSection.jsx` |
| Learn und Plan (Alias) | **unklar**. Der Code liegt außerhalb. `@learn` fehlt in `app/vite.config.js`. `repo/modules/plan/` ist leer. | `App.jsx:7`, `app/vite.config.js:62-63` (nur `@plan`, kein `@learn`), `scripts/shared-plan.mjs` |
| `workspace-ui/*`, `klienten-ui`, `catalog-ui`, `vitalos` | **nicht inventarisiert**. `workspace-ui/src/local/AUDIT.md` ist nur eine datierte Behauptung. `vitalos/` ist leer. | `workspace-ui/vite.config.js`, `workspace-ui/src/local/AUDIT.md` |

## Änderungen seit letzter Inventur

Vorheriger Stand: master bc685b78 (2026-12-14). Jetzt: 1bcb84a8 (2026-12-21). In `repo/app` ändern sich 13 Dateien (2 Commits).
- **Neu:** Coach-Push-Einstellungen `#/push` mit Glocken-Einstieg und Vordergrund-Push (`200af863`: `views/Coach/CoachPushSettings.jsx`, `shell/coachForegroundPush.js`, `public/fitness-messaging-sw.js`, `views/Coach/coachRoute.js:13`).
- **Refactor, ohne Funktionsänderung erkennbar:** In `App.jsx` sind die doppelten Tab-Views zu einem gemeinsamen `tabViews` zusammengezogen (`App.jsx:598`, genutzt in `App.jsx:787,814`); `localToday` nutzt lokales Datum statt UTC (`1bcb84a8`).
- **Unverändert:** Fitness-App-Tabs (`constants/NavigationItems.js`), Coach-Nav mit 6 Tabs (`shell/NavigationItems.js:7-12`), CRM-Einstieg, Session-, Review-, Atlas-Views.
- **Weiter offen:** `.dashboard/inventory.yml`, `PRODUCT.md` und `modules/plan/` fehlen bzw. sind leer; `@learn` ohne Alias in `app/vite.config.js`; `vitalos/` nicht ausgecheckt. Zeilenverweise in `App.jsx` wurden wegen des Refactors neu gesetzt.
- **Kontext:** Der letzte Check (Coach) auf master war laut `work/evidence.json` fehlgeschlagen. Ursache nicht geprüft.
