# Audit: Coach

## Update 2026-12-29: Tagesarbeitsweg (#297)

Das Dashboard erhält oberhalb des bisherigen Feeds eine Aufgaben- und Terminansicht. Manuelle Einträge werden in `coach_agenda` gespeichert; offene Anfragen bleiben in `inquiries` und werden nur abgeleitet angezeigt. Lesefehler der Agenda werden als Warnung angezeigt statt als leerer Datenstand. Bis zur Aktivierung der neuen Firestore-Rules ist die manuelle Persistenz nicht produktiv schreibbar; das UI behält Fehlermeldungen und Formulareingaben sichtbar. Keine Live-Abnahme durch diese Codeprüfung.

## Update 2026-12-29: Qualitative Zeitachse und Review (#300)

Unter der vorhandenen `ClientProgress`-Anzeige erscheint eine kombinierte Zeitachse. Die quantitative Auswertung wird nicht dupliziert. Neue Einträge liegen in der Root-Substruktur `coach_timeline` mit Coach-only Rules; eine Platzierung unter `fitness/{clientUid}` wurde verworfen, weil die breite Parent-Regel dort auch Klientenzugriff per `OR` erlaubt. Reviews speichern Entwürfe und setzen nach einer Bearbeitung wieder auf Entwurf zurück. Lese- und Berechtigungsfehler werden im UI angezeigt und nicht in leere Quellenlisten umgewandelt. Die Rules müssen separat über VitalOS deployed werden, bevor der Schreibpfad produktiv genutzt werden kann. Keine Live-Abnahme mit Klientendaten.

## Zweck
Admin-Ansicht für Coach-seitige Verwaltung — nicht in der Nav, erreichbar per `#coach` (fitness-dev) bzw. eigener Sidebar-Button (vitalos, Sichtbarkeit per UID/Local-Mode-Gate).

## Update 2026-11-12: Klientenkonsole im Verlauf

Der Verlauf-Tab eines gewählten Klienten ist `ClientConsole.jsx` statt des
eingebetteten Feeds. Die Übersicht ohne Auswahl bleibt `ClientWorkoutsFeed`.
Die Konsole zeigt Logs, Ø Ruhephase und Ø Makros des gewählten Klienten.
Fremde `userId`s fallen vorher weg. Aktivität ohne Übungen zählt als Cardio,
auch mit Block, und geht nicht in die Ruhephase ein. Makros kommen nur aus den
bereits gelesenen Einträgen oder aus `nutrition/{uid}/logs`, wenn die
bestehenden Rules das für den Coach erlauben. `?date=` markiert die
Kraft-Logs dieses Tages (`feedHighlight.js`).

## Update 2026-11-02: Fitness-Nutzung

`TractionPanel.jsx` ergänzt die Coach-Navigation um eine Live-Traction-Ansicht.
Sie aggregiert App-Öffnungen, Bereichsaufrufe und Aktivitätszeitpunkte aus
`fitness/{uid}/tractionDaily` für sieben Tage. Firestore-Rules müssen den
Coach-`collectionGroup`-Read auf `tractionDaily` erlauben; Fitness pflegt
dafür den entsprechenden Rules-Fragment.

## Update 2026-12-12: Dashboard als Default (#202)

Leerer Hash öffnet `#/dashboard` (Feed: ungelesene Nachrichten, offene Anfragen/Buchungen, inaktive Klienten >14d). Klienten-Detail defaultet auf `overview` (Profil/Programm/Schnellaktionen). Push-Links `#/coach?client=…` zeigen weiterhin auf `workouts` (Rückwärtskompatibilität). UI-Mode Zen ist Wrapper + Config (`uiModes.js`), kein verstreutes Ausblenden.

## Komponenten
| Datei | Zweck | Zeilen |
|-------|-------|--------|
| `index.jsx` | 4 Sub-Tabs (Übungsanfragen/Klienten-Workouts/Katalog Browser/Plan-Zuweisung), lädt Journal-Feed + User-Profiles | 365 |
| `CatalogBrowser.jsx` | Vierter faktischer Bereich, eingebettet als 3. Sub-Tab: Übungssuche + Enhancer-Editor | 278 |
| `AssignPlan.jsx` | 4. Sub-Tab: Klient wählen, Plan bauen + an Klient pushen, zugewiesene Pläne + Fortschritt anzeigen | 235 |

## Sub-Tabs
1. **Übungsanfragen** (`activeSubTab === 'exercises'`) — nutzt `useInbox({ global: true })` + `InboxCard` als Review-Karte (Entscheidungssurface; Details → Insight-Modal). Approve/Delete/Reenrich aus dem Hook.
2. **Klienten-Workouts** (`activeSubTab === 'journals'`) — `getGlobalJournalFeed()` (collectionGroup über sessions/journal/habitJournals, max. 50 Items) + `getAllUserProfiles()` für Klarnamen. Seit 2026-07-22: Filter-Leiste (Dropdown nach Klient, Toggle nach Typ Workout/Habit, Reset-Button) — vorher ungefiltert und bei vielen Klienten unübersichtlich.
3. **Katalog Browser** (`activeSubTab === 'catalog'`) — eigene Komponente `CatalogBrowser.jsx`, nutzt `searchExercises()` (liefert bei leerem Query bewusst `[]` — "erst tippen, dann suchen" ist Absicht, kein Bug), `getAnatomy()`, `saveExercise()`.
4. **Plan-Zuweisung** (`activeSubTab === 'plans'`) — eigene Komponente `AssignPlan.jsx`. Bis 2026-08-01 reine Stub-Funktionen (`getCoachAssignedPlans`/`assignPlanToClient`/`getClientPlanProgress` in `src/lib/db/index.js` gaben immer `[]`/`false`/`null` zurück, ohne Backend-Anbindung); jetzt echte Implementierung in `src/lib/db/{local,firestore}/assignedPlans.js`. Klienten-Auswahl per Dropdown aus `getAllUserProfiles()` (vorher: manuelle UID-Texteingabe).

## Datenfluss
- Inbox: `useInbox({ global: true })` → `getGlobalInbox()`/`getInbox()` (Firestore `collectionGroup(db, "inbox")`, siehe `firestore/sessions.js`) → State im Hook, nicht hier
- Journals: `getGlobalJournalFeed()` + `getAllUserProfiles()` (beide `firestore/utils.js`, `collectionGroup`-Queries auf `sessions`/`journal`/`habitJournals`/`profile`/`settings`) → lokaler State `journals`/`userProfiles`
- `filteredJournals` (Memo-freies `.filter()` bei jedem Render) — abgeleitet aus `journals` + `filterUserId` + `filterType`, kein eigener Fetch
- `saveCoachFeedback(userId, sessionId, type, text, habitId, date)` — Kommentar-Funktion, schreibt Feedback + Push-Notify (laut UI-Toast-Text)
- Catalog: eigenständiger State/Datenfluss komplett in `CatalogBrowser.jsx`, siehe dort
- Plan-Zuweisung: `getPlanSuggestion()` baut einen Plan (Template-Auswahl, ruft `/fitness/plan` bzw. Firestore-Pendant), `assignPlanToClient(coachUid, clientUid, plan)` schreibt ihn direkt in den Klienten-Datenraum (Firestore `wf_workouts` oder lokal `~/.aos/fitness/users/<uid>/plans/`), `getCoachAssignedPlans()` + `getClientPlanProgress()` laden die Liste + Tages-Fortschritt zurück. Eigenständiger State/Datenfluss komplett in `AssignPlan.jsx`.

## Kernfeatures (müssen nach jedem Refactoring erhalten bleiben)
- Journal-Feed: `coachFeedback` wird beim Laden in `commentsText` vorbefüllt, damit bestehende Kommentare beim erneuten Öffnen sichtbar sind
- Filter-Leiste (Klient-Dropdown + Typ-Toggle) ist rein clientseitig, kein Re-Fetch bei Filterwechsel — `journalClients` wird aus den bereits geladenen `userProfiles` + tatsächlich vorkommenden `userId`s in `journals` abgeleitet, nicht aus der vollen Profil-Liste (sonst tauchen Klienten ohne Aktivität im Filter auf)
- Header-Zähler zeigt `gefiltert/gesamt` im Journals-Tab, reine Zahl in den anderen Tabs
- `onInspectExercise` wird an `InboxCard` (Übungsanfragen) und `CatalogBrowser` (Detail Inspector Button) durchgereicht — optional, beide Views funktionieren ohne

## Auffälligkeiten
- Kein eigener Loading-/Error-State für die Filter-Leiste selbst (rein synchron, unkritisch)
- `CatalogBrowser.jsx` und `index.jsx` haben keinen gemeinsamen State — Auswahl einer Übung im Katalog-Browser wirkt sich nicht auf die anderen Tabs aus (z.B. kein "diese Übung wurde gerade in der Inbox freigegeben, jetzt im Katalog bearbeiten"-Fluss)
- `journals`-Feed ist auf 50 Items gedeckelt (`getGlobalJournalFeed(limitCount = 50)`) — bei aktiven Klienten mit vielen Sessions könnten ältere Einträge rausfallen, ohne dass das in der UI sichtbar wäre (kein "mehr laden")

## Bekannte, in dieser Session gefixte Bugs (nicht mehr aktuell, zur Historie)
- `.reference` statt `.ref` in `getGlobalInbox()`/`getGlobalJournalFeed()`/`getAllUserProfiles()` (Firestore v8-vs-v9-API-Verwechslung) — verursachte einen stillen Crash, alle drei Sub-Tabs zeigten nichts an. Fix: Commit `c46c713`.
- Inbox-Writes von Nicht-Coach-Usern schlugen an `firestore.rules` fehl (fehlendes `userId`-Feld) — Klienten-Einträge kamen nie an. Fix: Commit `4647717`.

## Status
Funktioniert (Stand 2026-07-22, nach den o.g. Fixes live verifiziert: Übungsanfragen zeigen Daten). Katalog-Browser- und Klienten-Workouts-Sub-Tab in derselben Session ebenfalls verifiziert bzw. um Filter ergänzt. Plan-Zuweisung (2026-08-01) per Build-Check verifiziert (Lint + `npm run build` sauber), nicht live gegen Prod-Firestore getestet — siehe `~/.claude/projects/-home-alpha-vitalos--git-modules-fitness-dev/memory/project_coach_assigned_plans_vs_klienten_dev.md` für den vollen Architektur-Kontext (klienten-dev/klienten-python als älteres Parallelsystem, VitalOS als geplante Coach-Shell).

## Update 2026-08-20 (Teil 3): Habit-Beobachtung für Coach
Neuer 3. Sub-Tab `Habits` in `ClientsPanel.jsx` (zwischen Workouts und
Trainingsplan) — read-only Sicht auf die Ziel-Häufigkeiten, die der Klient
selbst pro Routine im Strong-Style Plan-Tab (`views/Plan/WorkoutList.jsx`,
"Ziel festlegen") gesetzt hat. Neue Komponente `ClientHabits.jsx`, nutzt
`getClientRoutinesProgress(clientUid)` (lokal: `?uid=`-Override auf
`/routines`+`/workouts`; Firestore: direkte `fitness/{uid}/routines`+
`.../workouts`-Query statt `collectionGroup`, bypass `getUid()`). Fortschritts-
Formel lebt jetzt zentral in `src/lib/habitProgress.js` (vorher in
`WorkoutList.jsx` dupliziert), geteilt zwischen Plan-Tab (Self-Service) und
Coach-Tab (Beobachtung). Live verifiziert (`?uid=`-Query liefert korrekt
fremde Klienten-Routine mit gesetztem Ziel).

## Update 2026-08-20 (Teil 4): Basic Schreib-UI nachgezogen
Der oben genannte "kein Schreib-Pfad"-Punkt ist überholt: `ClientHabits.jsx`
kann jetzt für den gewählten Klienten Routinen anlegen, Übungen per Suche
hinzufügen (`searchExercises` aus `@db`) und Ziel-Häufigkeit setzen —
`createClientRoutine`/`addClientRoutineExercise`/`setClientRoutineTarget`/
`deleteClientRoutine`/`getClientRoutine` in `firestore/coach.js` +
`local/coach.js`. Backend brauchte dafür **keine** Änderung: Pythons
`_uid_from_request()` akzeptiert `?uid=` schon für alle HTTP-Methoden, nicht
nur GET (live verifiziert: POST/PATCH/DELETE mit `?uid=` funktionieren
identisch zum Klienten-eigenen Self-Service-Pfad). Bewusst weiterhin
schlank: kein Reorder, kein Template-Sets-Feintuning (RIR/Tempo/Satz-Typ) im
Coach-UI — das bleibt Sache des Klienten in dessen eigenem
`RoutineBuilder.jsx`. Live end-to-end getestet (Routine anlegen → Übung
hinzufügen → Ziel setzen → verifizieren → löschen).

## Update 2026-08-20 (Teil 2): Klienten-zentrierter Workflow + echter Feed-Bug behoben
- **Struktur**: `index.jsx` von 5 auf 3 Sub-Tabs reduziert (Übungsanfragen /
  Katalog Browser / Klienten). `ClientManagement.jsx` (Status-Toggle) +
  `ClientWorkoutsFeed.jsx` (global) + `AssignPlan.jsx` (Klient-Dropdown) waren
  vorher drei unabhängige Tabs ohne gemeinsamen State — behoben durch neue
  `ClientsPanel.jsx`: links Klientenliste, rechts Detail mit `Workouts`/
  `Trainingsplan` als Sub-Tabs. `ClientManagement.jsx` **gelöscht**, Status-
  Toggle-Logik lebt jetzt in `ClientsPanel.jsx`. `AssignPlan.jsx` und
  `ClientWorkoutsFeed.jsx` akzeptieren jetzt optional `clientUid`
  (+ `AssignPlan`: `clientName`) und blenden ihre eigene Klientenauswahl aus,
  wenn sie eingebettet unter `ClientsPanel` laufen — bleiben aber als
  eigenständige Komponenten mit interner Auswahl nutzbar, falls sie je wieder
  standalone gebraucht werden.
- **Echter Bug behoben (nicht nur der alte Filter-Dropdown, der jetzt
  ohnehin durch die Klientenliste ersetzt ist):** `getGlobalJournalFeed()`
  holt/deckelt global über ALLE Klienten (50 Firestore / 100 lokal), bevor
  überhaupt gefiltert wird. Bei mehreren aktiven Usern (der Coach selbst
  nutzt die App ebenfalls für eigene Sessions) konnten die Einträge eines
  bestimmten Klienten dadurch komplett aus dem Feed fallen, obwohl sie
  existieren — sichtbar als "Filter zeigt nichts/falsches an". Fix: neue
  `getClientJournalFeed(clientUid)` (`firestore/coach.js`: direkte
  `collection(db, "fitness", uid, ...)`-Query statt `collectionGroup` über
  alle User; `local/coach.js` + `server.mjs` `/fitness/coach/feed?uid=`:
  liest nur den einen User-Ordner). `ClientWorkoutsFeed.jsx` nutzt diese
  Funktion automatisch, sobald `clientUid` gesetzt ist. Live gegen
  `server.mjs` verifiziert: `?uid=<x>` liefert ausschließlich Einträge dieses
  einen Users, ohne den Parameter waren 3 User gemischt und bei `limit=100`
  gekappt.
- **Redesign (Concept A / "Ruhig")**: alle Sub-Views von
  `font-black uppercase tracking-widest` auf sentence-case `font-semibold`/
  `font-medium` umgestellt, harte Boxen/Badges durch `rounded-full` Chips
  ersetzt, `var(--dim)`-Inline-Styling für de-emphasized Labels — konsistent
  mit Session/Learn/Review/Settings. Titel "Hidden Chamber" → "Coach".
- Build grün (`npm run build`), lokaler API-Test der neuen `?uid=`-Route
  bestanden. Noch **nicht** live gegen Firestore-Prod getestet (nur
  Struktur-Parität zur Firestore-Dokumentstruktur per `firebase-admin`
  live verifiziert, siehe Fund oben zu `fitness/{uid}/sessions/...`).

## Update 2026-08-15: Struktur-Split + 5. Sub-Tab nachgetragen
- `index.jsx` ist jetzt 5 Sub-Tabs (diese Tabelle/Auflistung oben nannte nur 4 —
  `Klienten` (`ClientManagement.jsx`, seit 2026-08-06) fehlte hier schlicht).
- `index.jsx` selbst: 374 → ~90 Zeilen, reiner Tab-Router. Der komplette
  "Klienten-Workouts"-Block (Zeile 15 oben, Filter-Leiste + Feed-Rendering)
  lebt jetzt in eigener `ClientWorkoutsFeed.jsx` — gleiches Verhalten, nur
  eigene Datei, Muster jetzt konsistent mit `CatalogBrowser.jsx`/`AssignPlan.jsx`/
  `ClientManagement.jsx`. Build grün, keine funktionale Änderung.
- Der unter "Auffälligkeiten" genannte Punkt (kein gemeinsamer State zwischen
  Tabs) besteht unverändert fort — reiner Struktur-Split, keine State-Arbeit.

## Update 2026-10-15 — Coach-Shell auf VitalOS-Design
- Die Tabelle/Sub-Tab-Liste oben ist historisch: aktuell 3 Bereiche (Übungsanfragen, Katalog, Klienten), Klienten-Detail-Tabs in `ClientsPanel.jsx`, Routing per Hash (`coachRoute.js`).
- `index.jsx` enthält keine Navigation/Command-Bar mehr; die liegt in `src/shell/` (Sidebar/Tab-Bar/Header). Der offene-Anfragen-Zähler wird per `onInboxCount` an die Shell gemeldet.
- `coach-console.css` und alle `cc-*`-Klassen entfernt → `vos-*` (siehe ARCHITECTURE.md). Kernfeature, das erhalten bleiben muss: Auswahl Klient/Detail-Tab/Datum steckt im URL-Hash (Push-Links aus `functions/clientWorkout.js`). Seit 2026-11-11 hebt der Verlauf den `?date=`-Tag hervor (`feedHighlight.js`).
- `CatalogBrowser` ist mobil als Liste → Detail (mit „Übungen"-Zurück-Button) nutzbar.
- Nicht visuell im Browser abgenommen (nur Lint/Build/Route-Tests) — bei Gelegenheit auf Handy + Desktop, dunkel + hell prüfen.


## 2026-10-16: Trainingspläne und Klientenablauf

Den bisherigen Basis-Template-Editor durch den gemeinsamen Plan-Editor ersetzt:
Yuhonas-Suche mit Anleitung und Atlas-Link, Satzvorgaben, Pausen, Reihenfolge und
Hinweise. Trainingsplanentwürfe werden explizit bereitgestellt. Vorlagen und
Trainingspläne haben einen sichtbaren nächsten Schritt; echte Plan-Ergebnisse
stehen im selben Klientenkontext. Ältere Zusatzbereiche sind weiterhin erreichbar.
E-Mail-Heuristik zur Coach-Freigabe entfernt; die gemeinsame Rollenprüfung gilt.

Browserabnahme mit isolierten Testidentitäten bestanden: Vorlage beim Klienten
anlegen, Sätze/Hinweise bearbeiten, Plan bereitstellen, gespeicherte Klientenwerte
prüfen und leeren Coach-Datenpfad bestätigen. 390-px-Ansicht ohne horizontalen
Überlauf, keine unbehandelten Browser-Ausnahmen. Build und Routingtests bestanden.

Offen: authentifizierte Firebase-Abnahme, Versionierung veröffentlichter Pläne,
Mehrgeräte-Konfliktauflösung und persistenter Entwurf ungespeicherter
Vorlagenänderungen. Die Snapshot-Grenzen des Plan-Owners gelten auch in Coach.


### Releaseprüfung: CSS der gemeinsamen Komponenten

Tailwind scannt dieselbe aufgelöste Plan-Quelle wie Vite. Der zentrale Resolver
ist für ESM und CommonJS verfügbar. Damit bleiben nur in Plan verwendete
Editor-/Dialogklassen (z. B. 88dvh-Dialoghöhe) im Coach-Release erhalten.

## 2026-10-30 — Pinned Plan authoring

Replaced duplicate Coach editors/plan stores with adapters to the `plan`
submodule. Client context, permissions and routing remain Coach-owned. Existing
programs hydrate their template references; new edits capture exercise snapshots.
A pointer bump is required to adopt future Plan changes. Physical-device and
authenticated Cloud acceptance remain separate from isolated checks.

## 2026-10-31 — Documents and worker reconnect

Published plan documents consume the pinned Plan renderer and snapshot helper;
there is no copied Coach layout. Two shared consumer/assignment contract tests,
targeted ESLint and the Coach build pass. Hosted authenticated navigation still
requires release and account/device acceptance. Catalog heartbeat now exposes
worker failures separately; Fitness's missing-source crash and stopped upstream
8100 were repaired and actual re-enrichment completed through the worker.

## 2026-10-31 — Incorrect merges and missing manual alternative

Dips and Bench Dips were mixed in an approved record. Inference used subset
similarity and existing linking accumulated IDs. Source correction now works in
inbox cards, the inspector and approved catalog entries. Deliberate rejection
survives enrichment and approval. Three search-pool tests cover imported IDs,
variant visibility and stale links; a mobile browser fixture verified unlink,
raw-source search and choosing another variant. Backend source-selection,
existing inbox/approval/enrichment tests: 28 passed. No cloud frontend release.

Follow-up: source badges now use the same explicit source selection as search
and editing. A legacy import-shaped exercise ID cannot recreate a removed
source badge. Four search/reference regression tests pass. Live worker search
returns Bench Dips, Chest Version, Triceps Version and Ring Dips separately.

## 2026-11-01 — Durchgängiger Rückkanal

Nachrichten-Tab pro Klient, Antwortmöglichkeit in der bisherigen Fitness-Inbox,
Planversion als Bezug und serverseitige Lesestände. Bestehende Kommentar-Erfolge
behaupten keinen nicht überprüften Push mehr. Regeln im separaten VitalOS-
Feature-Worktree; keine Produktivregeln geändert oder echten Nachrichten gesendet.
Mobiler Emulator-Browserablauf samt Klienten-/Entwurfsisolation bestanden, fünf
Rules-Tests und Plan-/Routing-Verträge bestanden. Beide App-Builds bestanden.
Cloud-Abnahme/Release, globale Unread-Zähler, ältere Nachrichten und Push offen.

### Dokumentationsabnahme 2026-11-01

Vertrag, Cache/Pending-Verhalten, flüchtige Entwürfe, Mehrcoach-Lesestände und
projektweite Coach-Berechtigung gegen Code und Regeln abgeglichen. Vollständige
Test-/Freigabe-/Fehlerbild-Anleitung im Runbook. Dokumentation kennzeichnet
Geräte-/Login-Abnahme, Negativfälle bei Plan-Head-Wechsel und Netzwechsel als
noch separat zu prüfen; frühere lokale Tests sind kein Live-Deploy-Nachweis.

## 2026-12-27 — Fuel Frame Lesesicht

Neu: `ClientFuelFrame.jsx`, `clientFuelFrame.js`, Detail-Tab `frame` (Registry in
`clientSubTabs.js`, Route in `coachRoute.js`). Auffälligkeiten:
- Fragen und Zeit-Hilfen sind eine Kopie aus fuel-dev (siehe `ARCHITECTURE.md`); Drift möglich.
- Die Rules erlauben dem Coach auch Schreiben unter `users/{uid}/**`. Die Sicht liest nur.
- Der Frame wird noch nicht in die lokale Klientenakte (`client.json`/`clients.db`) gespiegelt.
