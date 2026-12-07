# Inventur Vital-OS/coach-dev (Stand master 29362d71, 2026-12-07)

## App und Einstieg

**Lücke in der Konfiguration:** `repo/.dashboard/inventory.yml` und `repo/PRODUCT.md` fehlen (ebenso `apps/*/PRODUCT.md`). Es gibt keine bestätigte Produkt-Wahrheit zum Abgleich. Die Einstiege wurden deshalb aus Router, Navigation und Vite-Konfiguration abgeleitet. `state/inventory.md` fehlt ebenfalls, also gibt es keinen Verlauf.

Aktive Einstiege (Wurzel `repo/app/`):
- **Fitness-App (`app/index.html` → `src/main.jsx` → `src/App.jsx`)**: Hash-Router (`parseHashRoute`, `App.jsx:76`), Tabs aus `src/constants/NavigationItems.js:3-23`. Basistabs: Training (`session`), Review, Lernen, Atlas, Setup. Dazu kommt dynamisch Anamnese oder Fokus (`NavigationItems.js:38-52`). `inbox` ist nur in `VALID_TABS` (`NavigationItems.js:60`) und in der MobileNav (`MobileNav.jsx:70`).
- **Coach-Konsole (`app/coach.html` → `src/coach-main.jsx` → `src/shell/CoachShell.jsx`)**: zweiter Vite-Einstieg (`app/vite.config.js:134-138`). Tabs `clients`, `exercises`, `catalog`, `traction` (`src/shell/NavigationItems.js:6-9`). Der Hash-Router liegt in `src/views/Coach/coachRoute.js`.
- **Solo-Build** (`VITE_SOLO_TAB`, `NavigationItems.js:26-27`): zeigt nur einen Tab. Der Plan lebt dort extern (`Session/index.jsx:95`).
- **Externe Apps**: `#timer` und `#skills` leiten auf `vos-6pack.web.app` bzw. `vos-skills.web.app` um (`App.jsx:46-49`, `App.jsx:110`). Die Funktionen liegen nicht in diesem Repo.
- **Remote/Alias-Module**: Learn (`@learn`, `App.jsx:7`) und Plan (`@plan`, `app/vite.config.js:53`) kommen aus anderen Quellwurzeln. Beide sind hier nicht inventarisiert.
- **Weitere Oberflächen (nur oberflächlich geprüft)**: `repo/workspace-ui/` (Seiten `local.html`, `ceo.html`, `coo.html`, `practice.html`, `hub.html`, `clientforge.html`; Vite-Einstiege dort in `vite.config.js:17-20`), `repo/klienten-ui`, `repo/catalog-ui`, `repo/vitalos`, `repo/website`. Diese Inventur deckt `app/src/views` ab.

## Funktionen nach View

| Bereich | Einstieg / Nutzeraufgabe | Stand | Was fehlt | Beleg |
|---|---|---|---|---|
| Session „Heute" | Tab Training, `#session/today`. Gate/Tagesplan öffnen, Sätze loggen, Slots, Timer-Karte, Export. | benutzbar | Reste in `PHASE*_TODO.md` (nicht einzeln geprüft). `ExerciseItem.jsx` (in DISCONNECTED.md genannt) existiert nicht mehr. | `App.jsx:646`, `NavigationItems.js:4-10`, `Session/index.jsx`, `Session/AUDIT.md` (Stand 2026-10-30) |
| Session „Plan" | `#session/plan`. Routinen und Workouts per Deep-Link (`?view=routine&id=`). | benutzbar | Code kommt aus `@plan` außerhalb der Quellwurzel. Im Solo-Build extern. | `Session/index.jsx:95-98`, `App.jsx:98-104` |
| Session „6Pack-App" / „Skills-App" | Sub-Tabs, die auf externe Web-Apps weiterleiten. | benutzbar (nur Weiterleitung) | Die Funktion liegt nicht hier. Das Zurückschreiben ins Tageslog läuft über `logExternalWorkout`. | `App.jsx:46-49`, `App.jsx:367`, `NavigationItems.js:6-7`, `lib/logExternalWorkout.js:2` |
| Logbuch | `#session/logbuch`. Übungs-Kodex, Rhythmus, Wochen-Chronik, Rekorde, Muskellast. | benutzbar | Kein offener Mangel gefunden. Es gibt Unit-Tests. | `Session/index.jsx:100-106`, `App.jsx:178-183`, `Logbuch/index.jsx`, `Logbuch/logbookStats.test.mjs` |
| Review (Bericht) | Tab Review. Wochenreport, Export, Insights, Top-Übungen, PPL-Balance, Deload. | benutzbar | Export nach Obsidian benötigt ein Backend (nicht geprüft). | `App.jsx:648`, `WeeklyReview/index.jsx:22,134,143` |
| Review „Muskeln" | `#review/muscles`. Abdeckung, Superkompensation, Body-Map. | benutzbar | Tab wurde aus der Top-Nav entfernt, ist aber als Review-Subtab erreichbar. `DISCONNECTED.md` §2 ist veraltet. | `NavigationItems.js:16`, `WeeklyReview/index.jsx:17,110-111`, `Muscles/AUDIT.md` |
| Review „Readiness" / „Protokoll" | `#review/readiness`, `#review/protokoll`. | benutzbar (nur gelesen: Einbindung, nicht die Datenqualität) | Datenpfade nicht im Detail verfolgt. | `WeeklyReview/index.jsx:112-115`, `NavigationItems.js:17-18` |
| Lernen | `#learn/exercises\|anatomy\|quiz\|strength`. | unklar | Code liegt im `@learn`-Alias außerhalb dieses Repos. Nur Routing geprüft. | `App.jsx:7,649`, `NavigationItems.js:19-25` |
| Atlas | Tab Atlas. Lokal gespiegelte Übungs-DBs durchsuchen. | benutzbar | Keine AUDIT.md vorhanden. | `App.jsx:650`, `NavigationItems.js:27-30`, `Exercises/index.jsx` |
| Anamnese / Fokus | Tab Anamnese (Level 1/2). Danach Fokus mit Focus-Map und Freedom-Layer. | benutzbar | Der Tab wechselt abhängig von `focusReady` zwischen den beiden. | `App.jsx:662-663`, `NavigationItems.js:38-52`, `Anamnese/index.jsx:8-13`, `Fokus/AUDIT.md` |
| Setup | Tab Setup. Aussehen, Training, Profil, Updates, Benachrichtigungen, lokale Dev-Optionen. | benutzbar | Push-Erinnerungen (Workout, Habits) laut `DISCONNECTED.md` §11 nur geplant. `NotificationsSection` existiert und ist nur ohne Local-Mode sichtbar. | `App.jsx:664`, `Settings/index.jsx:147,160`, `Settings/AUDIT.md` |
| Nachrichten (Inbox, Klientenseite) | Mobil unter „Mehr". Unterhaltung mit dem Coach, Ungelesen-Badge. Nur mit Cloud-Login. | halb fertig | Kein Eintrag in der Haupt-Nav (nur MobileNav). Im Demo-Modus nur ein Hinweis. `DISCONNECTED.md` §1 bezeichnet das Konzept als falsch. Die AUDIT vom 2026-11-09 beschreibt dagegen echte Unterhaltungen. | `App.jsx:651-660`, `MobileNav.jsx:70,129`, `Inbox/Inbox.jsx`, `Inbox/AUDIT.md` |
| Coach – Übersicht/Klienten | `coach.html#/clients`. Klientenliste, Konsole, Training, Ernährung, Habit-Zyklus, Nachrichten, Insights, Plan zuweisen. | benutzbar (je nach Coach-Zugang) | Zugriff über `useCoachAccess`/Tailnet-Login. Tests liegen vor. Das Backend wurde nicht geprüft. | `shell/CoachShell.jsx:10-11`, `Coach/index.jsx:53`, `Coach/ClientsPanel.jsx:455`, `Coach/AUDIT.md` |
| Coach – Anfragen | `#/exercises`. Übungsanfragen freigeben/löschen/verbessern (InboxCard). | benutzbar | Der Freigabe-Fluss ist bei `DISCONNECTED.md` §1 strittig. | `Coach/index.jsx:27`, `Inbox/InboxCard.jsx`, `Inbox/AUDIT.md` |
| Coach – Katalog | `#/catalog`. Übungskatalog durchsuchen und bearbeiten. | benutzbar | Nicht im Detail geprüft. | `Coach/index.jsx:52`, `Coach/CatalogBrowser.jsx` |
| Coach – Nutzung | `#/traction`. Fitness-Nutzung. | benutzbar | Nicht im Detail geprüft. | `Coach/index.jsx:54`, `Coach/TractionPanel.jsx`, `lib/traction.js` |
| Übungssuche / Favoriten | Overlay in der Session-Übungsliste. | benutzbar | Der Build-Blocker aus `DISCONNECTED.md` §3 ist veraltet: Der Export steht in `lib/db/firestore/kb.js:19`. Den lokalen `kb.js` habe ich nicht geprüft. | `Session/ExerciseList.jsx:24`, `lib/db/firestore/kb.js:19` |

## Nicht erreichbare oder unklare Views

| Fund | Einordnung | Beleg |
|---|---|---|
| `app/src/views/Plan/` (`TrainingPlans.jsx`, `components/*`) | **verwaist (lokal)**. In `app/src` importiert nur die Datei selbst ihre Komponenten. Die aktive Plan-Ansicht kommt aus `@plan/views/Plan`. | `views/Plan/TrainingPlans.jsx:4`, `Session/index.jsx:14` |
| `app/src/views/SixPack/` | **Datenhilfen, keine View**. `workoutDoc.js` und `sixpackData.generated.js` werden von der DB-Schicht genutzt. Es gibt keine UI. | `lib/db/firestore/workoutIndex.js:38`, `lib/logExternalWorkout.js:2` |
| `DISCONNECTED.md` (Stand unklar) | **veraltet**. Sie nennt `Dashboard/`, `HealthWidget` und `MuscleStatus` (die Ordner fehlen in `src/views`) sowie `ExerciseItem.jsx` (existiert nicht). §6 (`taxonomy`) ist behoben, §3 ebenfalls (siehe oben). Als Beleg für Erreichbarkeit taugt sie nicht. | `views/DISCONNECTED.md`, `WeeklyReview/index.jsx:134,143` |
| `src/OVERVIEW.md` (Stand 2026-06-22) | **veraltet**. Sie listet die Tabs `dash` und `Habits/Journal` und weicht von `NavigationItems.js` ab. | `src/OVERVIEW.md`, `NavigationItems.js` |
| Hub-Modus `AppGate` (`navMode=home`) | **erreichbar, nur per Einstellung**. Der Startscreen wird nur bei `navMode==='home'` gerendert. | `App.jsx:31,620`, `Settings/AppearanceSection.jsx` |
| Learn, Plan (Remote/Alias) | **unklar**, außerhalb der Quellwurzel (siehe oben). | `app/vite.config.js:53`, `App.jsx:7` |
| `workspace-ui/*` und andere UIs (`klienten-ui`, `catalog-ui`, `vitalos`) | **nicht inventarisiert**. Es gibt eigene HTML-Einstiege, aber kein Inventur-Konfig. `workspace-ui/src/local/AUDIT.md` ist nur eine datierte Behauptung. | `workspace-ui/vite.config.js:17-20` |

## Änderungen seit letzter Inventur

Entfällt: `state/inventory.md` existiert nicht. Dies ist die erste Inventur. Neue Inventuren sollten `.dashboard/inventory.yml` und `PRODUCT.md` anlegen, damit Einstiege und Produkt-Wahrheit nicht erneut abgeleitet werden müssen.
