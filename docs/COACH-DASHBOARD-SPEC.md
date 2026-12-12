# Spec: Coach-Dashboard & Klientenübersicht (Issue #202)

Stand 2026-12-12. PR-Draft-Regel (#188): reine Spezifikation, kein
Feature-Code. Implementierung folgt nach Owner-Review in eigenen PRs.

Benchmark-Referenz: Hevy Coach Dashboard + Client Overview (Epic #198) —
**nur Feature-Referenz**. Design-Maßstab bleibt der VitalOS-Standard
(ui-design/impeccable); die App darf dadurch nicht schlechter werden
(Owner-Festlegung 2026-12-12, Gap-Matrix Abschnitt Produktgrenzen).

## 1. Ziel

1. **Dashboard-Landing** `#/dashboard`: neueste Aktivitäten über alle Klienten
   an einem Ort (Feed), statt Einstieg über die reine Klientenliste.
2. **Klientenübersicht** als Detail-Landing `#/clients/<uid>/overview`: Profil,
   aktuelles Programm, letzte Session, Adhärenz, offene Nachrichten — gebündelt.
3. **Schnellaktionen** aus beiden Ansichten: Programm zuweisen, Nachricht
   schreiben, Notiz anlegen.

## 2. Ist-Stand (Basis)

- Hash-Routing in `app/src/views/Coach/coachRoute.js`:
  `SUB_TAB_IDS = [inquiries, catalog, clients, traction]`,
  `DEFAULT_ROUTE = { sub: 'clients', detail: 'workouts' }`,
  Detail-Tabs: messages, workouts, sixpack, insights, habits, templates,
  trainingplan, plan, nutrition.
- `ClientsPanel` (Liste + Unread-Badges via `useCoachUnreadCounts`),
  `ClientConsole` (+Stats) als Klienten-Detail, `AssignPlan`,
  `ClientMessages`/`coachConversations`, `InquiriesPanel`.
- Aktivität: `clientActivity.js` (`INACTIVE_AFTER_MS` = 14 Tage),
  `useClientActivity(uids)`.

## 3. Soll-Design

### 3.1 Routing

- Neuer Sub-Tab `dashboard` in `SUB_TAB_IDS`, wird **neuer Default**
  (`DEFAULT_ROUTE.sub = 'dashboard'`). `#/clients` bleibt explizit erreichbar.
- Push-Links (`#/coach?client=…`) zeigen weiterhin auf `clients/<uid>/workouts` —
  unverändert, Rückwärtskompatibilität gewahrt.
- Neuer Detail-Tab `overview` in `DETAIL_TAB_IDS`, wird **neuer Default-Detail**
  (`DEFAULT_ROUTE.detail = 'overview'`). Bestehende Detail-Links bleiben gültig.
- Navigation: Dashboard · Klienten · Anfragen · Katalog · Traction.

### 3.2 Dashboard-Feed (`#/dashboard`)

Feed-Item-Typen (neueste zuerst), je mit Klient, Zeitstempel, Verlinkung in
 die jeweilige Detail-Ansicht:

| Typ | Quelle (Firestore) | Ziel |
| --- | --- | --- |
| Neue Nachricht | `coachConversations` (unread/lastMessageAt) | `#/clients/<uid>/messages` |
| Neuer Workout-Log | Sessions/Workouts des Klienten | `#/clients/<uid>/workouts` |
| Neue Anfrage | `inquiries` (neu, nicht erledigt) | `#/inquiries` |
| Neue Buchung | `inquiries` mit `source: 'booking'` | `#/inquiries` |
| Inaktiv > 14 Tage | `clientActivity(lastSeenAt)` | `#/clients/<uid>/overview` |

- Feed aggregiert serverseitig/abfrageseitig aus den bestehenden Collections —
  **keine neue Collection**, kein Schreibpfad.
- Sektionen: „Neu" (ungelesen/neu), „Aktiv“, „Inaktiv".
- Badge-Zahlen: Anfragen-Badge wie heute, Klienten-Badge = Summe ungelesener
  Nachrichten (bestehende `useCoachUnreadCounts`-Logik wiederverwenden).

### 3.3 Klientenübersicht (`#/clients/<uid>/overview`)

Bestehender `ClientConsole` wird um einen Tab `overview` ergänzt (Default):

- **Profilkarte**: Name, Avatar, Kontakt, Tags/Notizen (bestehende Datenfelder).
- **Aktuelles Programm**: aktiver Plan aus `trainingProgramStore` /
  Plan-Zustellung (#168), Fortschritt Plan/Ist kompakt (Platzhalter —
  Detail-Ausbau in #204).
- **Letzte Session**: letzter Workout-Log (Datum, Übungen, Sätze) mit Link zu
  `workouts`.
- **Adhärenz**: kompakt (z. B. „4/5 Einheiten diese Woche") — Berechnung aus
  bestehenden Log-Daten, Detail in #204.
- **Offene Nachrichten**: ungelesene Anzahl + letzte Nachricht, Link zu `messages`.
- **Schnellaktionen**: „Programm zuweisen" (AssignPlan-Dialog),
  „Nachricht schreiben" (Fokus auf messages), „Notiz" (coaching_notes-Router).

### 3.4 Design-Regeln (verbindlich)

- VitalOS-Design-Standard: bestehende Komponenten, CSS-Variablen und
  `coachDashboard.css` wiederverwenden; Mobile-first wie die bestehende
  Tab-Bar/Navigation.
- Keine UI-Elemente aus Hevy übernehmen; Hevy definiert nur *welche* Inhalte
  sichtbar sind, nicht wie.
- Dark Theme und bestehende Typografie bleiben.

### 3.5 Zen-Modus (Owner-Wunsch 2026-12-12)

Ein optionaler „Zen"-Modus (reduzierte Chrome, Fokus auf Inhalt) — als
**zentraler Wrapper, nicht als hartkodiertes Ausblenden**:

- Eigener UI-Mode-Layer: `UiModeProvider` mit `mode: 'standard' | 'zen'`,
  umschaltbar per Toggle in der Navigation.
- Sichtbarkeit liegt als **reine Daten** in einer zentralen Config
  (z. B. `app/src/views/Coach/uiModes.js`:
  `zen: { nav: ['dashboard', 'clients'], hidePanels: [...], compact: true }`).
  Der Wrapper (Nav + Content-Shell) liest diese Config und rendert danach —
  kein `if (zen) hide()` verstreut in Komponenten.
- Anpassbar **zur Laufzeit vom Code her**: Config editieren genügt, kein
  Code-Patch nötig. Neue Modi sind weitere Einträge in derselben Config.
- Zen reduziert nur Chrome (Sidebar-Dichte, Sekundär-Panels, Quickactions),
  nie Inhalt oder Design-Qualität. Standard bleibt VitalOS-Design.

## 4. Umsetzungsschritte (nach Freigabe)

1. `coachRoute.js`: `dashboard` + `overview` ergänzen, Defaults setzen;
   Route-Tests erweitern (`coachRoute.test.mjs`).
2. `DashboardPanel.jsx`: Feed-Komponente + Datenabfragen (lesend aus
   bestehenden Collections); in `index.jsx` einhängen.
3. `ClientOverview.jsx` (neu) oder `ClientConsole`-Tab `overview` mit den
   Karten oben; Schnellaktionen verdrahten.
4. Tests: Route-Unit-Tests, Feed-Aggregations-Funktion als reine Funktion
   (node --test), Browser-Test wie bestehende `*.browser-test.mjs`.

## 5. Out of scope

- Fortschritts-Analytics im Detail → #204
- Live-Session-Logging (Hevy Coach App H11) → eigenes Paket
- Chat-Benachrichtigungen → #206
- Änderungen an Firestore-Regeln → #180 (via VitalOS)

## 6. Akzeptanz (aus #202)

- Dashboard-Route mit klientenübergreifendem Aktivitäts-Feed
- Klientenübersicht bündelt Profil/Programm/Fortschritt/Nachrichten
- Schnellaktionen funktionieren aus beiden Ansichten
- PR-Draft-Regel eingehalten; Produktgrenzen #186/#198 gewahrt

## Referenzen

- Issue #202, Epic #198, Benchmark Epic #186 / Linear ELD-263
- Gap-Matrix: docs/HEVY-COACH-GAP-MATRIX.md (Draft-PR #210)
- Bestehender Code: coachRoute.js, ClientsPanel.jsx, ClientConsole.jsx,
  useClientActivity.js, useCoachUnreadCounts.js, AssignPlan.jsx
