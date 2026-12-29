# View Architecture: Coach

## Update 2026-12-29: Tagesarbeitsweg im Dashboard (#297)

`DashboardPanel` rendert oberhalb des vorhandenen Feeds `TodayPanel.jsx`. Dieses kombiniert manuelle Agenda-Einträge aus der coach-privaten Firestore-Collection `coach_agenda` mit abgeleiteten offenen `inquiries`. Reine Normalisierung, Sortierung und die maximal drei priorisierten „Als Nächstes“-Einträge liegen in `todayModel.js`. Manuelle Schreibzugriffe laufen über `firestore/todayAgenda.js` und die Offline-Wrapper; die zugehörigen Rules stehen in `firestore.rules.part` und werden separat über VitalOS ausgerollt. Die alte `crm.html` und `/coach/heute` werden nicht verwendet.

## Update 2026-12-29: Qualitative Zeitachse und Review (#300)

`ClientOverview` hängt unter dem vorhandenen `ClientProgress` die neue Komponente `ClientQualitativeTimeline.jsx` ein. Die vorhandenen quantitativen Karten bleiben unverändert. Die neue Ansicht kombiniert lesende `getClientJournalFeed`-Daten mit coachseitigen Einträgen aus `coach_timeline/{clientUid}/items` (Coach-only Rules, Root-Pfad außerhalb des breiten `/fitness/{uid}/**`-Blocks). Reine Filter-, Bewertungs- und Review-Helfer liegen in `qualitativeTimeline.js`; CRUD und transaktionale Konfliktkontrolle liegen in `firestore/coachingTimeline.js`. Reviews werden als Entwürfe gespeichert und über `updatedAt` gegen parallele Änderungen geschützt. Für Reviews liest `getClientReviewSources` ohne Fehlerverschlucken; die alte Funktion für `ClientProgress` bleibt unverändert.

Command Center für Coach-seitige Exercise-Freigabe, Klienten-Betreuung und Katalog-Enhancer. Läuft als eigenständige App (`coach.html` → `vos-coach.web.app`) in der Coach-Shell (`src/shell/`, siehe unten); Zugriff prüft Coach-eigene Auth-Logik (`useCoachAccess.js`).

## Shell & Design (seit 2026-10-15)

Die App nutzt das Design der VitalOS-Shell (`~/vitalos/src`): `src/styles.css`
enthält die geforkte Shell-Basis (Safe-Area, `vos-*`-Primitives) plus die
Coach-Bausteine (`.card`, `vos-btn`, `vos-panel`, `vos-chip`, `vos-tag`,
`vos-list-row`, `vos-search`, `vos-avatar`, `vos-led`). Themes: `vital` (Default
dunkel) und `vital-light`; Auswahl über `ThemeSheet`. Das frühere
„Hidden Chamber"-Theme (`coach-console.css`, `cc-*`-Klassen) ist entfernt —
neue Views nur mit Theme-Variablen (`var(--accent)`, `fit-*`) und `vos-*`
bauen, keine festen Farben.

`src/shell/` (Forks der VitalOS-Shell, bewusst entkoppelt, nicht synchron gehalten):
- `CoachShell.jsx` — Layout + Auth-Gate + Hash-Route (`useCoachRoute`), hält die Zähl-Badge der Übungsanfragen; seit 2026-12-12 mit `UiModeProvider` (Zen/Standard-Wrapper, Config in `uiModes.js`) und zentral gefilterter Nav (`visibleNavItems`)

## Update 2026-12-12: Dashboard & Klientenübersicht (#202)
- Neuer Sub-Tab `#/dashboard` (Default): `DashboardPanel.jsx` mit klientenübergreifendem Feed (`dashboardFeed.js`, reine Aggregation: Nachrichten/Inquiries/Buchungen/Inaktive — nur lesend aus bestehenden Collections)
- Neuer Detail-Tab `overview` (Default in `#/clients/<uid>`): `ClientOverview.jsx` bündelt Profil, aktives Programm, Aktivität, Schnellaktionen
- UI-Modus: `uiModeContext.jsx` + `uiModes.js` — `standard`/`zen` als Daten-Config, Shell rendert danach (kein hartkodiertes Ausblenden); Toggle im Header; Zen blendet Sidebar aus und filtert Nav zentral
- `CoachSidebar.jsx` — Desktop-Glas-Leiste (einklappbar, `sidebarPinned` im Settings-Store); optionaler `items`-Prop (Default `NAV_ITEMS`) für UI-Mode-Filter
- `CoachTabBar.jsx` — Mobile Tab-Bar (einklappbar per Griff) + „Mehr"-Sheet (Theme, Neu laden, Abmelden); optionaler `items`-Prop wie Sidebar
- `CoachHeader.jsx` — Sticky `vos-bar`-Kopfleiste
- `ThemeSheet.jsx`, `themes.js`, `NavigationItems.js` — Theme-Picker, Registry, die drei Bereiche
Der Content reserviert unten Platz über `--mobile-nav-height` (auf dem Shell-Wrapper gesetzt).

## Komponenten

- **`index.jsx`**: rendert den Inhalt des per Prop `sub` (Hash-Route) gewählten
  Bereichs; Navigation und Titel liegen seit 2026-10-15 in der Shell. Seit
  2026-08-20 (Teil 2) auf 3 Sub-Tabs reduziert (vorher 5 — siehe Update 2026-08-20 in `AUDIT.md` für die
  Vorgeschichte):
  1. `Übungsanfragen` (`InboxCard` / `useInbox`, weiterhin inline in `index.jsx`)
  2. `Katalog Browser` (`CatalogBrowser.jsx`)
  3. `Klienten` (`ClientsPanel.jsx`, seit 2026-08-20) — ersetzt die vorherigen
     drei getrennten Tabs `Klienten-Workouts`/`Plan-Zuweisung`/`Klienten`
- **`TractionPanel.jsx`** (`Fitness-Nutzung`): Live-Ansicht der letzten sieben
  Tage mit aktiven Nutzern, täglichen Nutzerzahlen, Bereichsaufrufen und
  letzter Aktivität. Die Daten kommen über einen Firestore-
  `collectionGroup("tractionDaily")`-Snapshot. Erfasst werden nur grobe
  Nutzungsmetadaten, keine Workout-Inhalte. Coach-Konten werden mitgezählt und
  als „Coach (eigenes Konto)“ gekennzeichnet (nicht mehr still ausgefiltert —
  sonst wirkte der Tab leer, solange nur Self-Traffic existiert). Letzte
  Aktivitäten verwenden Coach-Profile für Namen/Rolle; nicht zugeordnete
  Konten erscheinen anonym ohne UID. Der Statuschip zeigt die Anzahl geladener
  Tagesdatensätze statt eines immer-grünen „Live-Verbindung“.
- **`CatalogBrowser.jsx`**: Interaktiver Katalog-Enhancer zum Suchen, Analysieren (Anatomie-Cues, Biomechanik, Muskelgruppen) und Bearbeiten/Speichern von Übungen in Firestore (`fitness/kb/exercises`).
- **`ClientsPanel.jsx`** (seit 2026-08-20): Klientenzentrierter Workflow —
  links eine Liste aller User aus `getAllUserProfiles()` (Klick wählt einen
  Klienten), rechts Detail-Tabs. Auswahl öffnet standardmäßig **Verlauf &
  Feedback** (`workouts`) — nicht Trainingsplan — damit Sessions sichtbar
  sind, auch ohne zugewiesenen Cloud-Plan. Trainingsplan / Nachrichten /
  6Pack folgen in der Tableiste; ältere Plan-Ansichten bleiben per Deep-Link.
  Status-Toggle (`client`/`friend`/`hidden`) sitzt im Detail-Header.
- **`ClientConsole.jsx`** (Verlauf-Tab): Konsole für den gewählten Klienten.
  Liest dieselben freigegebenen Pfade wie der restliche Coach-Tab
  (`getClientJournalFeed` auf `fitness/{uid}/…`, plus `nutrition/{uid}/logs`
  mit dem angemeldeten Konto) und behält nur Zeilen mit `userId` dieses
  Klienten. Zeigt die Kraft-Logs, die mittlere Ruhephase (Tage zwischen
  Einheiten desselben Blocks) und die mittleren Makros, sobald ein Tageswert
  in diesen Daten liegt. Aktivität ohne Übungen ist Cardio und geht nicht in
  die Ruhephase ein, auch mit Block. Fehlt die Nutrition-Freigabe, bleibt die
  Makro-Kachel leer — ohne zweiten Zugriffsweg. Auswertung:
  `clientConsoleStats.js`.
- **`ClientWorkoutsFeed.jsx`**: eigenständig nutzbar (Klienten-Dropdown +
  Typ-Filter, `getGlobalJournalFeed()`) **oder** eingebettet mit
  `clientUid`-Prop (kein eigener Dropdown, nutzt stattdessen
  `getClientJournalFeed(clientUid)` — siehe Datenfluss unten).
- **`AssignPlan.jsx`** (Mehr-Tab „Rotation“): kein eigener Editor mehr. Lädt
  `@plan/views/Plan/TrainingPlans` für denselben Klienten-Macrocycle-Pfad wie
  „Individuellen Plan gestalten“. Speichern/Versionen laufen über den gepinnten
  Plan-Vertrag; der frühere Parallelweg (Schreiben bei jeder Eingabe) ist
  entfernt. Optional `clientName` nur für die Kopfzeile.
- **`ClientTrainingWorkspace.jsx`**: Klientenansicht plus Coach-eigene
  Programmbibliothek; `initialScreen="individual"` öffnet direkt die
  Plan-Verwaltung. `CoachRoutineEditor.jsx` bearbeitet Vorlagen im Coach-
  Datenraum über Plan `RoutineBuilder`. `trainingProgramStore.js` veröffentlicht
  immutable Programm-Snapshots und erstellt bei Zuweisung den Klienten-Makrozyklus.
- **Firestore-Integration**: `firestore/routines.js` und `firestore/macrocycles.js`
  re-exportieren den gepinnten Plan-Stand (`modules/plan`). Die Makrozyklus-
  Dokumente halten den von der Klienten-Plan-App konsumierten Vertrag ein.


## Datenfluss (Firebase / Firestore)

- **Inbox**: `getGlobalInbox()` (in `firestore/sessions.js`) fragt `collectionGroup(db, "inbox")` ab und lädt alle ausstehenden Übungsanfragen (`pending_review`, `ai_enriched`), filtert `approved`/`rejected` raus.
- **Klienten-Feed (global, `ClientWorkoutsFeed` standalone)**: `getGlobalJournalFeed()` (`firestore/coach.js`) lädt per `collectionGroup` Daten aus `sessions`, `journal` und `habitJournals` über **alle** User, gedeckelt auf 50 Items **insgesamt** (nicht pro Klient). `getAllUserProfiles()` löst Namen/Metadaten über `profile` und `settings` Subcollections auf.
- **Klienten-Feed (gezielt, `ClientWorkoutsFeed` mit `clientUid`-Prop)**:
  `getClientJournalFeed(clientUid)` (`firestore/coach.js`, seit 2026-08-20) —
  direkte `collection(db, "fitness", clientUid, "sessions"|"journal"|"habitJournals")`-Query,
  keine `collectionGroup`, kein globaler Cutoff. Grund: der globale Feed kann
  bei mehreren aktiven Usern (Coach nutzt die App auch selbst) die Einträge
  eines bestimmten Klienten komplett verdrängen, bevor ein clientseitiger
  Filter sie sieht.   Lokales Pendant: `local/coach.js::getClientJournalFeed()`
  → `GET /fitness/coach/feed?uid=<x>` (`fitness/api/routers/coaching.py`),
  liest nur den einen `~/.aos/fitness/users/<uid>/`-Ordner. Fehlt der Ordner
  oder ist die uid ungültig, bleibt der Feed leer statt andere Klienten zu liefern.
- **Feedback**: `saveCoachFeedback()` speichert Kommentare direkt in der entsprechenden Klienten-Dokument-Referenz.
- **Katalog**: `searchExercises()`, `getAnatomy()`, `saveExercise()` arbeiten direkt mit `fitness/kb/exercises` und `fitness/kb/anatomy`.
- **Plan-Zuweisung**: `assignPlanToClient(coachUid, clientUid, plan)` — Firestore schreibt per `setDoc` (merge) auf `fitness/{clientUid}/wf_workouts/{planId}` (neue ID via `doc(collection(...)).id` falls `plan.id` fehlt); Local-Build ruft `POST /fitness/coach/plans/:clientUid` (`server.mjs`) auf, das nach `~/.aos/fitness/users/<clientUid>/plans/<planId>.json` schreibt. Beide Backends teilen sich dieselbe Funktionssignatur (`src/lib/db/{firestore,local}/assignedPlans.js`). Klienten-seitiges Abarbeiten des zugewiesenen Plans läuft außerhalb dieses View-Ordners in `src/views/Plan/AssignedPlans.jsx` (Training-Tab, kein eigener Coach-Unterpunkt).
- **Trainingsprogramme**: `fitness/{coachUid}/coachTrainingPrograms` enthält Coach-Bibliothek und Versions-Snapshots. Zuweisungen kopieren Routine-Snapshots plus veröffentlichte Makrozyklen nach `fitness/{clientUid}`. Das Modell wird direkt im Coach-Code geschrieben.

## Hash-Routing (seit 2026-10-15)

Sub-Tab, Klient und Detail-Tab stehen im URL-Hash (`coachRoute.js` rein, `useCoachRoute.js` als Hook):

- `#/exercises` · `#/catalog` · `#/clients` · `#/traction`
- `#/clients/<uid>/<tab>?date=YYYY-MM-DD` — `<tab>` ∈ `workouts` (Standard), `frame` (Fuel Frame, schreibgeschützt, `ClientFuelFrame.jsx`), `sixpack` (schreibgeschützter 6Pack-Spiegel, `ClientSixPack.jsx`), `insights`, `habits`, `templates`, `trainingplan`, `plan`
- Älterer Push-Link `#/coach?client=<uid>&date=…` wird nach `#/clients/<uid>` übersetzt.

Zurück-Taste und Reload bleiben an derselben Stelle. Die Push-Links der Cloud Function `onClientWorkout`
(fitness-dev, `functions/clientWorkout.js`) zeigen auf dieses Format. Liegt `?date=` auf dem Verlauf,
markiert die Klientenkonsole jede geladene Kraft-Einheit dieses Kalendertags, scrollt die erste
in die Mitte und nennt die Anzahl. Fehlt der Tag in den geladenen Logs, sagt die Leiste das.
„Markierung schließen“ nimmt `date` aus dem Hash. Dieselbe Zuordnung kann der Übersicht-Feed
nutzen, wenn er `highlightDate` bekommt; ein Typ-Filter lässt sich dort zurücksetzen.
Test: `node --test src/views/Coach/coachRoute.test.mjs src/views/Coach/feedHighlight.test.mjs`.


## 2026-10-30: Coach-owned Trainingsprogramme

Die Klientenansicht bündelt Planstatus, Programmauswahl und Verlauf. Coach
erstellt wiederverwendbare Workout-Vorlagen und Programme im eigenen Firebase-
Datenraum. Ein Programm wird als Version veröffentlicht und erst auf explizite
Zuweisung in den Datenraum des gewählten Klienten kopiert. Die Version enthält
Übungssnapshots, damit spätere Änderungen an Coach-Vorlagen bestehende
Zuweisungen nicht verändern.

Die Zuweisung erstellt Klienten-Routinen plus einen veröffentlichten
`macrocycles`-Datensatz, den die bestehende Plan-App lesen kann. Trainingslogs
bleiben unabhängig davon in den normalen Klienten-Workouts. Autor, Editoren und
Plan-/Routine-CRUD nutzen Coach-UID bzw. die fest ausgewählte Klienten-UID;
veraltete Antworten nach einem Klientenwechsel werden verworfen.

Firestore Rules und ihre Durchsetzung bleiben im VitalOS-Owner. Datenmodell und
Bedienung: `../../../docs/COACH-PLAN-WORKFLOW.md`.

## Plan source ownership — 2026-10-30

`modules/plan/` is the pinned source owner for program authoring and assignment.
`ClientTrainingWorkspace` owns client context and navigation, opens Plan's
`ProgramEditor` for program composition and `TrainingPlans` for individual plans.
`CoachRoutineEditor` delegates to Plan's RoutineBuilder. `trainingProgramStore`
and the Firestore routine/macrocycle adapters are thin re-exports. Heavy editor
surfaces load lazily. Vite and Tailwind resolve only the pinned submodule; CI
initializes it explicitly. No runtime sibling checkout is used.

## 2026-10-31 — Shared plan documents

Published client cards open Plan's lazy `PlanDocument` renderer. Plan's
`clientView` selects the released snapshot, so later draft edits do not change
this view. This is the same table/mobile/print renderer used by local planning;
Coach owns the back navigation and rejects reads for a previously selected client.

## 2026-10-31 — Source corrections

CatalogBrowser and the exercise inspector reuse Inbox SourceEditor for approved
single-exercise records. Inbox cards use the same component. Sources can be
searched by name/ID, replaced or disconnected; raw alternatives remain searchable
regardless of curated search suppression. Approved edits retain exercise IDs.
Search keeps approved records that share an import ID, deduplicates by ID with
curated precedence, and hides raw records only by explicit confirmed references.

## 2026-11-01 — Coach/Klienten-Nachrichten

`ClientMessages` ist ein eigener, pro Klient gekeyter Detail-Tab (`messages`).
Er nutzt `firestore/communication.js` für Live-Nachrichten und Lesestände in
`coachConversations/{uid}`. Optionaler Bezug auf die veröffentlichte Planversion;
vor dem Senden wird deren Stand geprüft. Gespeichert/Gesehen/Pending sind getrennt.
Der Laptop-Worker wird dafür nicht verwendet. Protokoll und Release-Reihenfolge:
`docs/COACH-COMMUNICATION.md`. Die zugehörige Client-UI liegt in Fitness Inbox.

### Nachrichten: ausführliche Dokumentation

[Protokoll und Zuständigkeiten](../../../docs/COACH-COMMUNICATION.md),
[Test-/Release-/Diagnose-Runbook](../../../docs/COACH-COMMUNICATION-RUNBOOK.md).
Lesestände sind zeitbasierte UI-Signale, nicht Push-Zustellung. Alle qualifizierten
Coaches haben derzeit projektweiten Zugriff; keine zugewiesene-Coach-ACL annehmen.

## 2026-11-01 — Planbereitstellung und Rückmeldungen

ClientTrainingWorkspace lädt unter „Plan ansehen“ neben PlanDocument auch den gemeinsamen PlanFeedback-Baustein aus dem gepinnten Plan-Modul. Klient, Plan-ID und freigegebene Versionsnummer bilden den Schlüssel. Empfangsbestätigung und Antworten kommen aus `planResponses`, unabhängig vom freien Nachrichtenbereich. Der individuelle Planeditor bindet denselben Plan-Baustein ein. Vertrag: `modules/plan/docs/PLAN-FEEDBACK.md`. Keine Änderung an Gateway, lokaler Registry oder Katalog-Enrichment.

## 2026-11-01 — Durchgehender Betreuungsablauf

ClientsPanel zeigt den gemeinsamen PlanDeliveryOverview je Klient; `?plan=<id>` führt direkt in die Planansicht und bleibt über Reload/Zurück erhalten. Wechsel von Klient/Detailtab löscht den Planbezug. ClientTrainingWorkspace zeigt denselben Status mit bereits geladenen Plänen, öffnet nach Programmzuweisung den erzeugten Klientenplan und bietet einen Versionsselektor für historische Snapshots samt Feedback. Fehlende Bibliothek/Vorlagen/Trainingsergebnisse blockieren vorhandene Klientenpläne nicht mehr pauschal (Teilresultate mit sichtbarer Fehlermeldung).

ClientForge ist die gemeinsame Plan-Komposition: der lokale Einstieg liegt unter `/clientforge/`, der Cloud-Klientenbereich nutzt denselben erweiterten Plan-Pin mit Workout-/Übungs-Muskelansicht und Klientenvorschau.

## Klientenwechsel: Insights und Habit-Zyklus (2026-11-12)

`ClientsPanel` bindet auch `ClientInsights` und `ClientHabitCycle` mit
`key={selectedUid}` an die Klientenidentität. Beim Wechsel werden Entwürfe,
Trainingslücken, Zyklus-Konfiguration und laufende UI-Zustände neu initialisiert.
Verspätete Antworten des vorherigen Klienten aktualisieren dadurch keine Ansicht
des nächsten Klienten. Das entspricht den übrigen klientengebundenen Bereichen.

## Insights: bestätigte Ergebnisse und Dienstfehler (2026-11-12)

Die lokalen und Firestore-Datenadapter geben Fehler bei Trainingslücken,
Entwürfen und Review-Entscheidungen an `ClientInsights` weiter. Nur gültige
Arrays gelten als Abfrageergebnis; eine Review-Entscheidung benötigt `ok: true`
vom Dienst. Ein fehlender lokaler Insights-Dienst auf Firebase Hosting wird
explizit als nicht verfügbar angezeigt. Er wird nicht als erfolgreicher Check
mit null Trainingslücken interpretiert.

Die Ansicht zeigt Ladefehler bei Entwürfen mit Wiederholen-Aktion, unterdrückt
in diesem Fall den Leerzustand und behält bei fehlgeschlagenen Reviews den
bisherigen Status. Ein neuer Gap-Check entfernt vorherige Gap-Ergebnisse, damit
ein fehlgeschlagener neuer Versuch keine alten Ergebnisse als aktuell ausgibt.

## Reproduzierbare Insights-Browserprüfung (2026-11-12)

Die isolierte Fixture `insights.browser.html` rendert `ClientInsights` mit den
Produktionsstyles und einem kontrollierten Datenadapter ohne echte Konten.
Start: `node src/views/Coach/insights.browser-server.mjs` (:15918).
Ein separater Chromium-/Thorium-Testprozess mit eigenem temporären Profil muss
CDP auf localhost:19238 bereitstellen. Anschließend:
`node src/views/Coach/insights.browser-test.mjs`.
Benötigt initialisierte `modules/plan` am gepinnten Commit für Tailwind sowie
die gemeinsame Fitness-Quelle gemäß `scripts/shared-fitness-root.cjs`.

Geprüft: Ladefehler statt Leerzustand, Retry, abgelehnte und bestätigte
Freigabe, fehlerhafter Gap-Check, neuer Zustand bei geänderter Klienten-Key,
44px-Trefferflächen und kein horizontaler Überlauf bei 390/844/768/1024px.
Die Schlüsselbindung im Fixture entspricht `ClientsPanel`; der komplette
ClientsPanel-Router wird hier nicht gerendert. Screenshot:
`/tmp/coach-insights-browser.png` (temporär, nicht versioniert).
Die Prüfung nutzt Chromium-Emulation; echte Safari-/Geräteabnahme und
Authentifizierung gegen Firebase sind davon nicht abgedeckt.

## Habit-Zyklus: expliziter Konfigurationsentwurf (2026-11-12)

`ClientHabitCycle` hält bearbeitete und zuletzt angenommene Konfiguration
getrennt. Tags und Zyklusziel ändern zunächst den sichtbaren Entwurf;
„Änderungen speichern“ führt einen Schreibvorgang aus. Währenddessen sind
Eingaben gesperrt und ein Ref verhindert doppelte Übermittlung. Nur `ok: true`
übernimmt den Entwurf als neuen Ausgangsstand. Fehler lassen Änderungen zur
Korrektur/erneuten Übermittlung stehen; „Verwerfen“ stellt den Ausgangsstand
wieder her. Ganze, nicht negative Zyklusziele werden vor Übermittlung geprüft.
Die Fortschrittsanzeige verwendet den sichtbaren Entwurf als Vorschau.

Fehlgeschlagene Konfigurationsabfragen werden von beiden Datenadaptern
weitergegeben statt als leere Konfiguration zurückgegeben. Die Ansicht bietet
in diesem Fall Wiederholen statt eines bearbeitbaren leeren Formulars.
Firestore verwendet weiterhin die gemeinsame Offline-Schreibqueue; deren
lokale Annahme ist keine Bestätigung der späteren Serversynchronisierung.

Die Browser-Fixture unterstützt `?habits` und prüft zusätzlich Lade-Retry,
explizite Speicherung, abgelehnte/erfolgreiche Speicherung und Verwerfen.
Der gemeinsame Browser-Test durchläuft Insights und Habit-Zyklus nacheinander
mit kontrollierten Adaptern ohne reale Klientendaten.

## Aktivitätsfeed: Feedback-Identität (2026-11-12)

`feedEntryKey` in `feedHighlight.js` bildet die Identität als JSON-Tupel aus
`userId`, `type` und `id`. Dokument-IDs allein sind in einem globalen Feed
nicht eindeutig. `ClientWorkoutsFeed` verwendet den Schlüssel für React-Karten,
Kommentarentwürfe, laufende Speicherungen und Datumsmarkierungen. Der an den
Datenadapter übergebene Dokument-Identifier bleibt unverändert.

Speicherungen sind pro Eintrag gesperrt (Ref plus sichtbares Set); parallele
Speicherungen anderer Einträge bleiben unabhängig. Nur der passende Eintrag
bekommt nach Erfolg das Feedback. `{ok:false}` wird als Fehler angezeigt.
Die Browser-Fixture `?feed` prüft gleiche IDs bei zwei Klienten und in einem
Journal, getrennte Texte, korrekte Schreibparameter und zwei unabhängig
abgeschlossene Schreibvorgänge. Testdaten bleiben im Fixture-Adapter.

## Habit-Entwürfe im aktuellen Tab (2026-11-12)

`habitCycleDraft.js` speichert die Konfiguration samt noch nicht hinzugefügtem
Tag und ursprünglichem Ausgangsstand in `sessionStorage`, getrennt nach
angemeldetem Coach (`getUid()`) und Klienten-ID. Der Editor stellt einen
validierten Entwurf nach Remount/Reload wieder her. Bei verändertem gespeicherten
Ausgangsstand bleibt ein Konflikthinweis bis Speichern oder Verwerfen sichtbar;
das Wiederherstellen allein bestätigt den neuen Ausgangsstand nicht.

Nur erfolgreich angenommene Änderungen oder ausdrückliches Verwerfen entfernen
den Entwurf. Ein angefangener Tag wird beim Speichern mit übernommen. Ohne
verfügbare Tab-Sicherung zeigt der Editor eine Fehlermeldung. `beforeunload`
warnt ergänzend bei offenen Änderungen; das Betriebssystem kann dieses Ereignis
beim Beenden mobiler Apps auslassen. Die Entwürfe gehören zum aktuellen Tab,
sind keine Cloud-Synchronisierung und kein dauerhafter Browser-Backup.

Die Schreibwirkung ist an die erfolgreich geladene Coach/Klient-Kombination
gebunden, damit ein Identitätswechsel keine alten Eingaben unter einem neuen
Schlüssel ablegt. Unit-Tests prüfen Identitätstrennung, Entfernung, beschädigte
Daten und nicht verfügbaren Storage. Die Browser-Fixture prüft Wiederherstellung
nach Reload, fortbestehenden Konflikthinweis nach erneutem Reload und Verwerfen.


## Unread-Zähler vor Authentifizierung (2026-11-12)

`useCoachUnreadCounts(actor)` erhält seine freigegebene Coach-ID explizit aus
`CoachShell` (`allowed && !authLoading ? user?.uid : null`). Ohne Actor werden
keine Profile gelesen oder Gesprächslistener gestartet. Der Hook ruft beim
Rendern kein `getUid()` auf, da dies vor Authentifizierung wirft und die gesamte
Hosting-App vor dem Login leerlaufen ließ. Ein Actor-Wechsel räumt bestehende
Listener und Zähler/Profile auf. Die isolierte Browser-Fixture `?auth` prüft
Rendern bei werfendem `getUid`, null Reads ohne Actor, Listener nach Freigabe
und Cleanup bei Abmeldung. Sie ersetzt nicht die erneute Hosting-Abnahme.

## Übungsinspektor: ein Anatomie-Ladeweg (2026-11-12)

`CoachShell` (Coach-Rahmen) wählt die Übung und öffnet `ExerciseInsightModal`; er lädt keine
zusätzliche Anatomie. Der Modal-Effekt besitzt den einzigen Ladeweg und
verwirft Antworten nach Übungswechsel oder Schließen über sein Cleanup.
Die funktionale Aktualisierung der Shell-Auswahl prüft zusätzlich die
ursprüngliche Objektreferenz, damit auch eine unmittelbar vor der Antwort
eingereihte Auswahländerung oder Schließung erhalten bleibt.
Vorher konnten zwei weitere Shell-Requests ihre verspätete Antwort an eine
inzwischen andere Auswahl hängen. Die Browser-Fixture `?inspector` prüft
verzögerte Antworten A/B, genau einen Request pro Auswahl und Schließen vor
Antwort C. Dabei werden ausschließlich Fixture-Daten verwendet.

## Übungsinspektor: ausstehende Schreibaktionen (2026-11-12)

Der äußere `ExerciseInsightModal` bindet eine Inspektor-Instanz an
Benutzer, Inbox-Datei und Katalog-ID. Ein Wechsel oder Schließen entfernt die
alte Instanz samt Formular- und Ladezuständen. Alle Rückmeldungen an die
Shell-Auswahl werden funktional gegen das ursprüngliche Auswahlobjekt geprüft;
eine alte Speicherantwort darf eine neuere Auswahl nicht ersetzen. Bereits
abgeschickte Schreiboperationen werden dadurch nicht abgebrochen; ihre
Inbox-Ereignisse betreffen weiterhin den ursprünglichen Eintrag.

Notiz-, Lesson-, Freigabe- und Verwerfen-Aktionen verlangen `ok:true`, bevor
sie Erfolg anzeigen oder den lokalen Datensatz als geändert darstellen.
Die Browser-Fixture prüft zwei Inbox-Dateien mit derselben Katalog-ID,
Speichern über einen Auswahlwechsel hinweg, Schließen vor Speicherantwort,
negative Adapterantworten in allen vier Aktionen und einen erfolgreichen
Lesson-Save. Die beiden Save-Buttons haben zugängliche Namen und mindestens
44px große Touch-Flächen. Firebase-Serverbestätigung bleibt durch die gemeinsame
Offline-Schreibqueue begrenzt; die Prüfung von `ok:true` ändert diesen Vertrag
nicht.

## Eine Quelle für ungelesene Nachrichten (2026-11-12)

Nur `CoachShell` ruft `useCoachUnreadCounts` mit der freigegebenen Actor-ID
auf. Die Shell leitet dasselbe Ergebnis an `Coach`, die Klientenliste und
beide Navigationsvarianten weiter; die Navigationssumme wird direkt aus
`unread.total` abgeleitet. `Coach` startet keinen zweiten Listener und meldet
keine unabhängig geladene Summe zurück. Ein Aufruf ohne Actor würde seit der
Auth-Absicherung absichtlich keine Daten lesen und die sichtbaren Zähler auf
null setzen.

`unreadWiring.test.mjs` rendert die echten Komponenten `CoachShell` und `Coach`
mit isolierten Auth-/Daten- und Blattkomponenten. Die Regression prüft genau
einen freigegebenen Hook-Aufruf, die klientenbezogenen Werte, beide
Navigationssummen, die Fehleranzeige und das Auth-/Zugriffsgate. Der Test
prüft die Verdrahtung; Firebase-Listener und mobile Darstellung benötigen
ihre eigenen Integrationsprüfungen.

## Kontowechsel und Coach-Freigabe (2026-11-12)

`useCoachAccess` bindet jede Freigabe an das geprüfte Firebase-User-Objekt.
Bei Kontowechsel oder Logout ist bereits der erste Render gesperrt; die neue
Identität benötigt ihre eigene Prüfung. Lokaler Modus, feste Owner-UID,
Coach-Claim und Rollen-Dokument behalten ihre bisherigen Freigaberegeln.
`coachAccess.test.mjs` führt den echten Hook mit kontrollierten State-/
Effektprimitiven aus und prüft den Render vor Effect-Cleanup sowie verspätete
Antworten nach Identitätswechsel und Logout. Das ersetzt keine authentifizierte
Firebase- oder Safari-Abnahme.

## Profil-Discovery und fehlgeschlagene Aktualisierung (2026-11-12)

Firestore-Discovery veröffentlicht erst nach erfolgreichen `profile`- und
`settings`-Abfragen einen vollständigen Snapshot. Fehler dürfen keinen leeren
oder teilweisen Profilstand als erfolgreiches Ergebnis cachen. Der lokale
Adapter verlangt eine gültige `profiles`-Map und reicht Transportfehler weiter.
Ein echter leerer Stand bleibt erlaubt.

`cachedQuery` behält bei fehlgeschlagenem Refresh den gespeicherten Snapshot
und veröffentlicht `vos-coach-cache-error` mit `{key,message}`. `ClientsPanel`
zeigt bei `profiles:all` einen Aktualisierungsfehler samt Retry an; ein frisches
Cache-Ergebnis räumt diesen Ladefehler auf. Status-Schreibfehler werden getrennt
gehalten. Beim Kaltstart zeigt ein Lesefehler Retry statt „Keine Nutzer“.
Adaptertests prüfen beide Firestore-Quellen und lokale Antwortverträge; die
Browser-Fixture prüft echte IndexedDB-Erhaltung und Fehler/Retry im realen
ClientsPanel mit isolierten Detailansichten. Die ergänzende lokale Auth-
Benutzersuche bleibt optional, weil sie auf Hosting nicht verfügbar ist.

## Rotations-Einstieg nach Klientenwechsel (2026-11-14)

`AssignPlan` delegiert seit `c5087e42` an den gepinnten Plan-Editor. Der
Coach-eigene Trainingsdaten-Read besitzt eine fortlaufende Request-ID:
Antworten nach Klientenwechsel, Unmount oder einer neueren Aktualisierung
werden verworfen. `ClientsPanel` und der eingebundene Plan-Editor haben einen
Klienten-Key, damit auch Editorzustände beim Wechsel getrennt bleiben.
Ein fehlgeschlagener Refresh erhält bereits geladene Trainingsdaten und zeigt
„Erneut versuchen“. Die Browser-Fixture `?rotation` prüft A→B mit verspäteter
A-Antwort, Fehler/Retry und zwei vertauschte Antworten desselben Klienten.
Der echte Coach-Einstieg wird gerendert; die Plan-Detailansicht wird für diese
Wiring-Prüfung ersetzt. Die getrennten Vertragstests lesen den tatsächlichen
gepinnten Plan-Adapter inklusive Übungen, Versionen und Completions.

## Klientenstatus: parallele Saves (2026-11-14)

Status-Schreibvorgänge werden pro UID verwaltet. Eine sofortige Ref-Sperre
verhindert doppelte Writes desselben Klienten; verschiedene Klienten dürfen
parallel speichern. Profil-Refreshes übernehmen währenddessen die offenen
Statuswerte, statt sie mit einem älteren Snapshot zu ersetzen. Ein Fehlschlag
rollt nur die betroffene UID zurück und nennt den Klienten in der Fehlermeldung.
Erfolgreiche Änderungen aktualisieren auch den lokalen Profilstand.

Eine spät bestätigte Ausblendung navigiert nur dann zurück zur Liste, wenn
der betroffene Klient weiterhin ausgewählt und das Panel noch gemountet ist.
`?clients&status` in der Browser-Fixture prüft parallele Saves, älteren
Cache-Refresh, einen fehlgeschlagenen zweiten Save und Ausblenden bei
zwischenzeitlichem Klientenwechsel. Die Statusbuttons und der Status-Selektor
besitzen mindestens 44px Höhe; die Fixture kontrolliert horizontale Überläufe
bei 390/844/768/1024px. Der Adaptervertrag bleibt Boolean und die gemeinsame
Firestore-Offlinequeue liefert weiterhin keine garantierte Serverbestätigung.

## Feed- und Fortschrittsfehler bleiben Fehler (2026-11-14)

`getClientJournalFeed` und `getGlobalJournalFeed` veröffentlichen erst nach
erfolgreichen Reads aller drei Quellen (`sessions`, `journal`, `habitJournals`)
einen vollständigen Feed. `getClientRoutinesProgress` verlangt beide Reads
(`routines`, `workouts`). Verbindungs- oder Berechtigungsfehler dürfen keinen
leeren/teilweisen Stand als erfolgreiches Ergebnis cachen. Lokale Adapter
verlangen entsprechende Arrays und propagieren Transportfehler. Bestehende
IndexedDB-Snapshots bleiben beim fehlgeschlagenen Refresh erhalten.

`ClientWorkoutsFeed` zeigt dauerhafte Lade-/Aktualisierungsfehler und Retry,
statt nach einem Fehler „Keine Workouts“ zu behaupten. Vorhandene Karten bleiben
bei Refreshfehlern sichtbar. Klientennamen und Verlauf werden getrennt behandelt;
fehlende Namen verhindern nicht die Anzeige bereits geladener Einträge.
Cache-Ergebnisse und Fehler werden nur für den tatsächlich angeforderten
Feed-Key konsumiert. Ein später beendeter Namens-Read darf einen zuvor gemeldeten
Feed-Refreshfehler nicht löschen. Ein inzwischen eingetroffenes frisches
Cache-Ergebnis hat Vorrang vor dem älteren Ergebnis des ursprünglichen Reads.

`coachFeedReads.test.mjs` prüft alle Quellen einzeln, echte Leerstände,
Identitäten und lokale Antwortverträge. Die Browser-Fixture `?feed&feedFailure`
prüft Kaltstartfehler/Retry, erhaltene Karten und fremde Cache-Ereignisse;
`?feed&slowProfiles` prüft die Reihenfolge von Namens-Read und Refreshfehler.
Dies sind isolierte Tests ohne reale Coach-/Klientenkonten.

## Hauptkonsole: Feed-Refresh und Kommentarentwürfe (2026-11-14)

Die Klientenkonsole verarbeitet Cache-Erfolg und Cache-Fehler ausschließlich
für ihren Standardfeed `feed:client:<uid>:100`. Gespeicherte Logs bleiben bei
Aktualisierungsfehlern sichtbar; ein fehlgeschlagener Kaltstart zeigt Fehler
und Wiederholung statt leerer Trainingshistorie oder Nullsummen.
Kommentarentwürfe liegen als Overlay über den Feed-Daten und bleiben bei
Refresh/Retry einschließlich absichtlich geleertem Text erhalten. Erfolgreiche
Saves entfernen nur den tatsächlich gesendeten Entwurf, sodass zwischenzeitliche
Eingaben erhalten bleiben. Pro Log bestehen unabhängige Schreibsperren.
Klientenwechsel erzeugt eine neue Console-Instanz; verspätete Antworten und
entfernte Listener können diese nicht beeinflussen.

`node src/views/Coach/clientConsole.browser-test.mjs` startet einen eigenen
Vite-/Browser-Prozess mit virtuellen Daten und kontrolliert diese Abläufe bei
vier Bildschirmgrößen. Der Test verwendet ein eigenes temporäres Cache-/
Browserverzeichnis und beendet seine Prozesse. Entwürfe sind komponentenlokal;
Browser-Neustart und Navigation sind keine dauerhafte Entwurfssicherung.

## App-Aktivität (2026-11-24)

`ClientsPanel` zeigt einen vom Klientenstatus getrennten Nutzungsstatus samt Filter.
`useClientActivity` liest je bekanntem Profil ausschließlich den neuesten
`fitness/{uid}/tractionDaily`-Datensatz (orderBy lastSeenAt desc, limit 1), ohne
Sieben-Tage-Grenze und ohne historische Tagesdaten komplett zu laden.
Ab exakt 14 × 24 Stunden gilt ein Konto als inaktiv. Fehlende, fehlerhafte,
zukünftige oder ausschließlich gecachte Zeitpunkte ergeben „Unbekannt“.
Eine Minutenuhr aktualisiert den Status auch ohne neue Events. Fitness sendet
bereits Öffnungs-/Vordergrund-Events und sichtbare Fünf-Minuten-Heartbeats.
Fuel/Relax und weitere Apps sind noch keine Aktivitätsquellen.

## Offene Coaching-Übersicht und lokale Workspaces (2026-11-24)

Der leere Hash öffnet jetzt `clients`: eine breite, durchsuchbare Klientenübersicht
mit Aktivitätsfilter, ungelesenen Nachrichten und direkten Console-/Plan-/Nachrichten-Aktionen.
Die Seite scrollt als Ganzes; feste Panel-Höhe und verschachtelte Listen-/Detail-Scroller
entfallen. Beim ausgewählten Klienten sind alle sieben Bereiche direkt als Navigation
sichtbar; das redundante Klienten-Untermenü in der Desktop-Sidebar entfällt.
Bestehende Workout-/Nachrichten-/Plan-Deep-Links und Datumsmarkierungen bleiben erhalten.
Firebase-Hosting öffnet die React-App direkt statt in einer zweiten Shell mit iframe;
der lokale ClientForge-Einstieg bleibt erhalten.

`useWorkspaceSummary` lädt einmal pro Console-Mount und bei „Aktualisieren“ eine
lesende Projektion über `GET /api/clients/workspaces`. Lokal: gleicher Origin;
Firebase: bestehender Tailnet-Zugang `https://ideapad.tail7a15d6.ts.net:8443`.
Die Route ist über die bereits vorhandene `/api/clients`-Serve-Regel erreichbar;
kein neuer Port, Dienst oder Funnel-Pfad. Acht Sekunden Timeout, kein persistenter
Cache; Offline, Auth-Fehler und ungültige Antworten werden sichtbar gemeldet.

`src/coach_workspace_api.py` verwendet die bestehende Klientenwurzel und LocalPlans.
Vor dem Lesen: lokale/Tailnet-Zugangsprüfung, Funnel-Verbot, Firebase-ID-Token-Prüfung
inkl. Revocation und Coach-Rolle (Owner-UID, coach claim oder `roles/{uid}`).
Die Antwort enthält nur Workspace-Identität, explizite UID-Zuordnungen,
Plan-Metadaten (Entwurf/Freigabe, Version, Versand) und den Konfigurationsstatus
von Taskwarrior. Keine Rohprofile, Notizen, Trainingsinhalte oder Dateipfade.
Kein Schreibzugriff, kein automatischer Upload. Doppelte UID-Zuordnungen bleiben
unklar und zeigen niemals willkürlich einen Workspace.
`WorkspaceOverview` bleibt beim gewählten Klienten sichtbar (Desktop seitlich,
Mobil oben). Änderungen am Backend brauchen den nächsten autorisierten Service-Reload;
in dieser Session wird kein laufender Server neugestartet.


## Workspace-Arbeitsvorrat und Cloud-Planstände (2026-11-24)

`WorkspaceDirectory` zeigt auch reine lokale Betreuungen ohne Firebase-Profil,
mit eigener Suche, Filter für offene Übergaben und fehlende Cloud-UID.
`localWorkspaceUrl` öffnet die vorhandene lokale Planung mit exakter Client-ID;
keine neue Registry oder zweiter Editor. Cloud-Aktionen verwenden bestehende
Klienten-/Planrouten; mehrdeutige UID-Zuordnungen erzeugen keine Direktzuweisung.

`useWorkspaceCloudPlans` beobachtet nur die Macrocycles des ausgewählten Klienten
über Firestore. UID-Wechsel blendet alte Ergebnisse sofort aus; Listener werden
abgeräumt. Cache und Pending Writes gelten nicht als bestätigter Cloud-Stand,
Lesefehler bleiben sichtbar und können erneut geprüft werden. Cloud-Pläne bleiben
auch bei ausgefallenem lokalen Backend sichtbar.

Der Vergleich nutzt den bestehenden LocalPlans-Vertrag `local-${plan.id}` plus
`source == coach-local-plan` und `sourceLocalVersion`. Lokale Freigabeversion,
lokaler Versandvermerk und Cloud-headVersion werden getrennt angezeigt; Cloud-
und lokale Versionsnummern dürfen nicht gleichgesetzt werden. Gleiche Herkunfts-
version bedeutet keinen Inhaltsvergleich. Cloud-only-Pläne werden separat mit
Deep-Link zum bestehenden Plan-/Feedback-Bereich angezeigt. Kein automatischer
Versand, Rückimport oder Überschreiben, keine Backend-Änderung für diesen Schritt.


## Ernährungsentwurf: CLI und Web teilen den Rezeptmechanismus (2026-11-25)

`src/lib/nutrition/targets.js` berechnet Tages-/Mahlzeitenziele deterministisch.
`recipeRuns.js` besitzt Prompt, strukturierte Ein-Gericht-Prüfung und seriellen
Batch-Scheduler. `recipe-cli.mjs` nutzt den vorhandenen Fuel-Gemini-Client als
Transport; `ideas.js` den vorhandenen Firebase-AI-Zugang. Pro Slot genau ein
Provideraufruf, kein versteckter Reparatur-/Retrylauf. CLI und UI verwenden dieselbe
Prüfung. Bedienung, Regeldateien und echte Terminalabnahme in
`src/lib/nutrition/README.md`.

Die UI bietet ein Gericht für das gewählte Mahlzeitenbudget, sieben Gerichte
(Mo–So) für dieses Budget, Fortschritt, Stoppen und individuelles Neuerstellen.
Das ist kein vollständiger Wochenplan mit allen täglichen Mahlzeiten. Teilresultate
bleiben bei Fehlern/Abbruch erhalten. Input-/Regeländerung, Klientenwechsel und
Unmount verhindern das Einspielen verspäteter Antworten. Stoppen verhindert weitere
Aufrufe; ein bereits gesendeter Provideraufruf kann noch Kosten verursachen.

Keine feste Lebensmittel-Whitelist. Vorräte/Vorlieben sind optional. Österreichisches
Standarddeutsch, Tofu nur bei ausdrücklich veganem Stil; zusätzliche FUEL-Ausschlüsse
haben Vorrang. Paleo ist als Variante ohne Getreide, Milchprodukte, Hülsenfrüchte und
Erdäpfel explizit benannt, Süßerdäpfel erlaubt. Stil-/Ausschlussheuristik ersetzt
keine vollständige Allergen-/Nährwertabnahme. Zutatenmengen und berechnete Nährwerte
bleiben KI-Schätzungen, keine bestätigten Fuel-Katalogwerte.

`FUEL.md`, ersatzweise `NUTRITION.md`, ist eine menschlich gepflegte **Eingabe** im
bestehenden Klienten-Workspace. `coach_nutrition_preferences.py` liest passende
Regelzeilen, keine Rohprofile oder Kontaktdaten; niemals schreiben/neu anlegen.
Die bestehende Coach-API projiziert diese unter
`GET /api/clients/<uid>/nutrition-preferences` mit Coach-ID-Token, lokaler/Tailnet-
Prüfung, Funnel-Sperre und eindeutiger UID-Zuordnung. Keine neue Route auf Funnel,
kein neuer Port. Neue Route wird erst nach autorisiertem Service-Reload aktiv.
`useNutritionPreferences` liest vor der Generierung, zeigt Regeln/Fehler und
überspringt unbekannte Regeln bei Netz-/Serverfehlern nicht stillschweigend.

Browserentwürfe und JSON-Export: Schema 2 mit `ideas.entries` (Slot, Status,
Rezept/Fehler); bestehende Schema-1-Entwürfe werden lesend migriert. CLI speichert
JSON plus lesbare MD-Projektion und Rohantworten zur Nachprüfung, atomar und ohne
FUEL.md zu überschreiben. Keine neue SQLite-/Klienten-DB, keine automatischen
Intake-Buchungen, kein Cloud-Zielupdate. Explizites Speichern bleibt erforderlich.

## Push-Einstellungen

`CoachPushSettings` nutzt `usePushNotifications(user)` für Berechtigung, Geräteanmeldung, Pause und Testnachricht. Der aktuelle Token bestimmt den Status dieses Geräts.

### Aufgaben im Athletenportal

ClientMessages markiert Aufgaben mit dem Präfix `Aufgabe · ` im bestehenden Gespräch.
Das Portal wertet die letzten 100 Nachrichten aus. Nur Nachrichten mit Coach-Rolle
erzeugen Aufgaben. Eine bestätigte Klientenantwort mit `Erledigt · <Nachrichten-ID> · <Text>`
schließt genau diese Aufgabe. Ältere offene Aufgaben können aus der Ansicht fallen.

## Fuel Frame — Lesesicht (2026-12-27)

`ClientFuelFrame.jsx` (Detail-Tab `frame`, unter „Mehr“) zeigt die Ernährungs-Reflexion
des Klienten: den aktuellen Entwurf (`users/{uid}/meta/fuelFrame`) und den Verlauf
festgehaltener Stände (`users/{uid}/fuel_frames/{id}`) mit der Zahl der gegenüber dem
Vorgänger geänderten Antworten. Der Klient schreibt in der Fuel-App, der Coach liest nur.

- Lesepfad: `getClientFuelFrame(clientUid)` in `lib/db/firestore/coach.js` liefert
  `{ access: 'ok'|'denied'|'error'|'unavailable', draft, snapshots }`. Lokaler Build:
  Stub `unavailable` (der Frame existiert nur in Firestore). Rules: `users/{uid}/**`
  (Owner oder Coach) — kein Rules-Deploy nötig.
- Reine Hilfen in `clientFuelFrame.js` (Test: `clientFuelFrame.test.mjs`). Das ist eine
  bewusste Kopie von fuel-dev `fuelFrameLogic.js`, weil coach-dev standalone baut. Ändern
  sich die Fragen, beide Dateien anpassen. Konzept: fuel-dev `docs/FUEL-FRAME.md`.
- Wie die übrigen Klientenbereiche mit `key={selectedUid}` an die Klientenidentität gebunden.
