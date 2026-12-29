# Implementierungsspezifikation: „Heute“ im bestehenden Coach-Dashboard

Status: Spec-Draft nach PR-Draft-Regel #188 · Bezug: Epic #297 und Bestandsabgleich #302

Reine Spezifikation, kein Feature-Code. Diese Datei schließt weder #297 noch eines der referenzierten Issues.

## 1. Ziel und bewusste Platzierung

Der bestehende PWA-Einstieg `#/dashboard` wird um einen kompakten Tagesarbeitsbereich ergänzt. Der bisherige Aktivitätsfeed bleibt darunter erhalten. Es entsteht keine zweite Dashboard-Route und keine zweite Standard-Startseite.

**Ausdrücklich nicht verwendet wird die Altkarte `crm.html`.** Sie und `src/crm` existieren zwar noch auf `master`, aber Issue #33 wurde auf Wunsch des Owners als überholt gegenüber #90 geschlossen. Ebenso wird die Firebase-Rewrite `/coach/heute` in diesem PR nicht auf eine neue Oberfläche umgebogen. Die Entscheidung über diese Altroute bleibt getrennt.

Die Umsetzung findet in `src/app/` statt, konkret aufbauend auf:

- `src/app/src/views/Coach/DashboardPanel.jsx`
- `src/app/src/views/Coach/dashboardFeed.js`
- `src/app/src/views/Coach/coachRoute.js` (keine Änderung der Defaults)
- bestehenden Firestore-Lesepfaden für Anfragen und Klientenprofile

## 2. Zielbild der Ansicht

Reihenfolge innerhalb von `DashboardPanel`:

1. **Als Nächstes (maximal drei Handlungen)**
2. **Heutige Sessions**
3. **Offene Follow-ups**
4. Bestehender Abschnitt **„Neu“ / Aktivitätsfeed**
5. Bestehender Abschnitt **„Inaktiv“**

Die kompakte Geschäftsübersicht aus #297 wird erst ergänzt, wenn die zugrunde liegenden Quellen (insbesondere Paket- und Angebotsstände) fachlich verbindlich sind. Fehlende Quellen werden nicht durch geschätzte Zahlen ersetzt.

### Karteninhalte

- **Nächste Handlung:** Titel, Person, Grund (z. B. „heute fällig“, „überfällig seit 2 Tagen“), Ziel-Link und passende Aktion.
- **Heutige Session:** Uhrzeit (falls bekannt), Klient, Fokus, Status; Aktionen „Dokumentation öffnen“ und „Bearbeiten“.
- **Offenes Follow-up:** Aufgabe, Person, Fälligkeitsdatum, Quelle (`manuell` oder `Anfrage`), Aktion „Erledigen“ beziehungsweise „Einplanen“ für manuelle Aufgaben.

## 3. Manuelle Agenda-Daten: eine kleine, eindeutige Quelle

Für vom Coach angelegte Termine und Follow-ups wird **eine** coach-private Root-Collection verwendet:

`coach_agenda/{itemId}`

Sie ist keine Klienten- oder CRM-Registry. Sie enthält ausschließlich Arbeits- und Terminitems.

### Felder

| Feld | Typ | Regel |
| --- | --- | --- |
| `kind` | string | `session` oder `task` |
| `title` | string | 1–200 Zeichen, nicht nur Leerzeichen |
| `clientUid` | string/null | leer oder gültige Klienten-UID, max. 128 Zeichen |
| `dueDate` | string | `YYYY-MM-DD` |
| `dueTime` | string/null | optional `HH:mm` |
| `focus` | string | max. 500 Zeichen, default `''` |
| `status` | string | `open`, `done` oder `cancelled` |
| `createdAt` | timestamp | bei Create `request.time` |
| `updatedAt` | timestamp | bei Create/Update `request.time` |
| `completedAt` | timestamp/null | bei Erledigen `request.time`, sonst null |

`clientUid` wird nicht aus Namen oder E-Mail-Adressen abgeleitet. Die Anzeige des Klientennamens erfolgt über die bereits geladenen Profile; beim fehlenden Profil wird nur die ID beziehungsweise „Klient nicht zugeordnet“ gezeigt, kein Name erfunden.

### Rules-Partrag

`firestore.rules.part` erhält einen eigenen Block `coach_agenda`:

- `allow read, create, update, delete` nur für `isCoach()`.
- Feldliste mit `hasOnly`, Pflichtfelder mit `hasAll`.
- Datentyp- und Längenprüfung analog zu den vorhandenen strengen `inquiries`-/`coachConversations`-Regeln.
- `createdAt` und `updatedAt` müssen bei Server-Timestamp-Schreibungen `request.time` entsprechen.
- `completedAt` ist nur bei `status == 'done'` ein Timestamp und sonst null.

**Rollout:** Rules werden nicht von coach-dev deployed. Nach dem Commit in `firestore.rules.part` erfolgt die Übernahme und Veröffentlichung über den vorgesehenen VitalOS-Import. Vorher darf der Feature-Code nicht produktiv gegen die Collection schreiben.

## 4. Abgeleitete Follow-ups ohne Duplikat

Nicht alle Follow-ups werden in `coach_agenda` kopiert.

### Firestore `inquiries`

Offene Anfragen (`status` nicht erledigt) erscheinen als abgeleitete Follow-ups mit:

- Schlüssel `inquiry:{id}`
- Klienten-/Kontaktanzeige aus den normalisierten Feldern
- Quelle „Anfrage“
- Ziel-Link `#/inquiries`

Sie werden nicht zusätzlich als manuelle Agenda-Items gespeichert. Ein Anfragen-Status wird nicht automatisch verändert, wenn eine andere Aufgabe erledigt wird.

### Bestehende Kommunikations- und Aktivitätssignale

Ungelesene Nachrichten und Inaktivität bleiben Bestand des vorhandenen Feeds. Sie werden nicht automatisch in dauerhafte Follow-up-Aufgaben umgewandelt. Damit verhindert man, dass ein bloßer Systemzustand ohne bewusste Coach-Entscheidung eine neue Aufgabe erzeugt.

## 5. Reine Modellfunktion und Priorisierung

Neue Datei `src/app/src/views/Coach/todayModel.js` ohne React- und ohne Firebase-Imports.

### Eingabemodell

- `manualItems` (normalisierte `coach_agenda`-Dokumente)
- `inquiries`
- `today` im Format `YYYY-MM-DD`
- `profilesByUid` für Anzeigenamen

### Normalisierung

Jede Darstellung erhält einen einheitlichen Datensatz:

- `key` (eindeutig über Herkunft und ID)
- `kind` (`session`, `task`, `inquiry`)
- `title`, `focus`, `clientUid`, `clientName`
- `dueDate`, `dueTime`
- `status` (`open`, `done`, `cancelled`)
- `origin` (`manual` oder `inquiry`)
- `target` (Struktur für interne Navigation, kein ungeprüfter externer Link)

### Sortierung

- Heutige Sessions: offen zuerst, dann nach `dueTime` (leer ans Ende), dann Titel. Abgesagte nur optional im Filter „Abgesagte anzeigen“.
- Offene Follow-ups: überfällig, heute fällig, danach ohne Datum beziehungsweise später; innerhalb der Gruppe chronologisch.

### „Als Nächstes“

Kandidaten sind nur offene Handlungen. Rangfolge:

1. überfällige manuelle Follow-ups
2. heute fällige manuelle Follow-ups
3. offene Anfragen aus `inquiries` nach ältestem Eingang
4. weitere offene manuelle Follow-ups nach Fälligkeit

Ausgabe maximal drei Elemente. Jeder Eintrag bekommt einen verständlichen Grund (`reason`) und die Information `overdueDays`. Bei null Kandidaten erscheint „Keine offenen Folgeschritte für heute erkannt“, nicht eine künstliche Aufgabe.

## 6. Datenzugriff und Schreibverhalten

Neue Datei `src/app/src/lib/db/firestore/todayAgenda.js`, Export über den bestehenden DB-Index nach Projektvertrag.

Funktionen:

- `listTodayAgendaItems()` — nur eigene/Coach-lesbare Items; beim Lesefehler Fehler werfen, nicht `[]` zurückgeben
- `createTodayAgendaItem(input)`
- `updateTodayAgendaItem(id, patch)`
- `completeTodayAgendaItem(id)`
- `cancelTodayAgendaItem(id)`

Schreiboperationen verwenden die vorhandenen Wrapper aus `offline.js` und `serverTimestamp()`. Fehler beim Speichern werden im Formular angezeigt; eingegebener Text bleibt erhalten. Nach erfolgreicher Aktion werden die lokalen Anzeigedaten aktualisiert beziehungsweise die Liste neu geladen.

## 7. UI und Aktionen

Neue Komponente `TodayPanel.jsx` oder klar abgegrenzte Unterkomponenten unter `src/app/src/views/Coach/`.

- Schnellaktionen: **„Termin“, „Follow-up“, „Anfragen öffnen“**.
- Termin-/Follow-up-Formular: Titel, optionale Klientenzuordnung aus bekannten Profilen, Datum, Uhrzeit, Fokus. Pflicht sind nur Titel und Datum für zeitgebundene Items; Follow-ups dürfen bewusst auch ohne Terminzeit auskommen.
- „Dokumentation öffnen“ führt bis zur Umsetzung von #299 zur vorhandenen Klienten-Workout-Ansicht mit Datum (`#/clients/<uid>/workouts?date=...`). Es wird keine zweite Dokumentation vorgetäuscht.
- Manuelle Items können als erledigt oder abgesagt markiert werden. Erledigte Items verschwinden aus den offenen Listen, erscheinen aber im Tagesverlauf.
- Alle Formulare sind per Tastatur bedienbar; Buttons haben klare deutsche Labels. Bestehende CSS-Variablen und `coachDashboard.css` werden verwendet.
- Mobile: einspaltige Karten, keine breiten Tabellen, Aktionen mindestens in normaler Button-Größe.

## 8. Bewusst vertagte Quellen

### Paketenden und Angebotswerte

Es werden erst angebunden, wenn das Datenmodell aus #196 beziehungsweise der gemeinsame Vertrags-/Angebotsvertrag bestätigt ist. Dafür ist eine Schnittstelle `packageItems` im `todayModel` vorgesehen. Ist sie nicht geladen oder meldet sie `unavailable`, wird die Paketsektion nicht mit Nullen oder Demo-Zahlen befüllt. Die Abnahme von #297 insgesamt bleibt bis zu diesem Anschluss offen.

### Alte CRM-Akten

Kein Import aus `crm_clients`, keine Verbindung zu `src/crm` und kein Umzug vorhandener `crm_notes` in dieser Spezifikation.

## 9. Dateien für den späteren Implementierungs-PR

- `firestore.rules.part` (Partrag; Rollout separat über VitalOS)
- `src/app/src/lib/db/firestore/todayAgenda.js`
- `src/app/src/lib/db/index.firestore.js` beziehungsweise zuständiger Re-Export
- `src/app/src/views/Coach/todayModel.js`
- `src/app/src/views/Coach/todayModel.test.mjs`
- `src/app/src/views/Coach/TodayPanel.jsx`
- `src/app/src/views/Coach/DashboardPanel.jsx`
- `src/app/src/views/Coach/coachDashboard.css` (nur falls nötig)
- `src/app/src/views/Coach/ARCHITECTURE.md` und `AUDIT.md` gemäß View-Regel

Keine Änderung an `coachRoute.js` und `firebase.json` erforderlich.

## 10. Tests und Akzeptanz

### Reine Tests (`node --test`)

- Zeitzone-/Datumsvergleich ohne Umstellung über UTC-Mitternacht: Prüfung mit festgegebenem `today`-String.
- Sortierung heutiger Sessions mit und ohne Uhrzeit.
- Überfällige, heutige und spätere Aufgaben werden richtig geordnet.
- Maximal drei Handlungen, keine Dopplung aus `manualItems` und abgeleiteten Anfragen.
- Fehlende Profile erzeugen keine erfundenen Namen.
- Abgesagte Items stehen nicht in den offenen Aufgaben.

### Implementierungsabnahme

- [ ] `/dashboard` bleibt Default und bestehender Feed ist weiterhin sichtbar.
- [ ] Manuelle Termine und Follow-ups lassen sich anlegen, ändern, erledigen und abwenden.
- [ ] Offene Anfragen erscheinen ohne Kopie in `coach_agenda` und führen zu `#/inquiries`.
- [ ] „Als Nächstes“ begründet jede Anzeige mit Fälligkeit beziehungsweise Eingang.
- [ ] Ein Lese- oder Schreibfehler wird sichtbar gemeldet und nicht als leere Liste dargestellt.
- [ ] Unsaved Formulareingaben überleben einen Fehlschlag.
- [ ] Es werden keine Testdaten oder Beispielpakete im produktiven UI erzeugt.
- [ ] Es gibt keine Verbindung zur als überholt beendeten `crm.html`-Pilotlogik.
- [ ] Keine automatischen externen Nachrichten oder Firestore-Deployments.
- [ ] Struktur- und Audit-Doku sind aktualisiert.

## Referenzen

- Epic #297, Bestandsabgleich PR #302
- Vorgänger #202, Spec `docs/COACH-DASHBOARD-SPEC.md`, Spec-PR #211
- #192 (nächster Schritt), #193 (Check-in-Fälligkeit), #196 (Pakete/Einheiten)
- #188 (PR-Draft-Regel), #186 (Produktgrenzen)
