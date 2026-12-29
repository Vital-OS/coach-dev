# Implementierungsspezifikation: Qualitative Zeitachse und Review über `ClientProgress`

Status: Spec-Draft nach PR-Draft-Regel #188 · Bezug: Epic #300, #195, #39, #193 und Bestandsabgleich #302

Reine Spezifikation, kein Feature-Code. Diese Datei schließt weder #300 noch #204, #195 oder #39.

## 1. Bestand, auf dem aufgebaut wird

Im aktuellen `master` existiert `ClientProgress.jsx` bereits samt `progressTracking.js`. PR #222 zu #204 ist gemergt. Die Komponente zeigt:

- 12-Wochen-Heatmap und aktive Tage
- Wochen-Adhärenz über vier Wochen
- Streak
- Plan/Ist
- vorhandene Körperdaten

`ClientOverview.jsx` bindet diese Komponente bereits ein. Die neue Zeitachse wird **direkt unter `ClientProgress`** in derselben Klientenübersicht ergänzt. Quantitative Werte werden in ihr nicht neu berechnet. Vorhandene Berechnungen und `ClientProgress` bleiben bestehen.

## 2. Ziel und Abgrenzung

Die neue Ansicht verbindet vorhandene Trainings-/Journaldaten mit neuen, coachseitigen qualitativen Einträgen:

- Beobachtung
- freie Verlaufsnotiz
- Meilenstein
- Selbsteinschätzung (sofern aus einer vorhandenen Quelle übernommen oder manuell dokumentiert)
- Review eines Zeitraums

Sie enthält keine neue Gesamtnote und keine „Vitalitätsbewertung“. Fehlende Daten sind kein Nullwert. Trainingsdaten bleiben in ihren bisherigen Firestore-Pfaden; für Reviews werden nur Referenzen und belegte Zusammenfassungen verwendet, keine zweite Trainingsdatenbank.

## 3. Eine coach-private Unterstruktur pro Klient

Neue Firestore-Subcollection unter der bereits ausgewählten Klienten-UID:

`coach_timeline/{clientUid}/items/{entryId}`

Vorteil gegenüber einer zusätzlichen Supabase-Mischung im selben Editor:

- Der Pfad liegt außerhalb von `fitness/{uid}/...`; die breite Parent-Regel dort würde Klienten den Zugriff sonst zusätzlich über `OR` erlauben.
- Session- und Journalreferenzen verweisen auf dieselbe Datenwelt.
- Kein zusätzlicher Supabase-Login in der Coach-PWA nötig.
- Es entsteht keine weitere Klientenregistry, nur der Coach-Verlauf zu einer bereits vorhandenen UID.

### Felder

| Feld | Typ | Zweck/Regel |
| --- | --- | --- |
| `kind` | string | `observation`, `note`, `milestone`, `self_assessment`, `review` |
| `title` | string | 0–200 Zeichen; bei Review Pflicht, sonst optional |
| `body` | string | 1–12.000 Zeichen, getrimmt nicht leer |
| `status` | string | `draft` oder `approved`; für Nicht-Reviews immer `approved` |
| `occurredOn` | string | `YYYY-MM-DD` für fachliches Datum des Eintrags |
| `energy` | number/null | optional 1–5, nur `self_assessment` |
| `sleep` | number/null | optional 1–5, nur `self_assessment` |
| `strain` | number/null | optional 1–5, nur `self_assessment` |
| `bodyContact` | number/null | optional 1–5, nur `self_assessment` |
| `sources` | array | max. 20 Strings; stabile Quell-IDs/Pfade, keine Freitextbehauptungen |
| `relatedSessionId` | string/null | optional, max. 128 Zeichen |
| `relatedPlanId` | string/null | optional, max. 128 Zeichen |
| `reviewFrom` | string/null | Pflicht bei `review`, `YYYY-MM-DD` |
| `reviewTo` | string/null | Pflicht bei `review`, `YYYY-MM-DD`, nicht vor `reviewFrom` |
| `createdBy` | string | bei Create `request.auth.uid` |
| `createdAt` | timestamp | bei Create `request.time` |
| `updatedAt` | timestamp | bei Create/Update `request.time` |
| `approvedAt` | timestamp/null | Zeitpunkt der letzten Freigabe |

### Fachliche Statusregeln

- `observation`, `note`, `milestone` und `self_assessment` werden nach dem Speichern als `approved` geführt; sie sind redaktionelle Coach-Einträge, keine externen Entwürfe.
- `review` wird zunächst als `draft` gespeichert. Erst ausdrückliches **Freigeben** setzt `approved` und `approvedAt`.
- Bearbeiten eines freigegebenen Reviews setzt es zurück auf `draft`; es muss erneut freigegeben werden.
- Abgeleitete Quelldaten werden nie in die Timeline zurückgeschrieben.

## 4. Rules und Rollout

`firestore.rules.part` erhält einen eigenen Block für `coach_timeline/{clientUid}/items/{entryId}`:

- `allow read` nur `isCoach()`; da keine andere Parent-Regel auf diesen Root-Pfad zeigt, ist die Coach-Privatheit auch mit `OR`-Semantik wirksam.
- `allow create` nur `isCoach()` mit vollständiger Feld-, Typ- und Längenprüfung, `createdBy == request.auth.uid` und `createdAt`/`updatedAt == request.time`.
- `allow update` nur `isCoach()`; Pfad bleibt gleich, `createdBy` und `createdAt` unverändert, `updatedAt == request.time`.
- `allow delete` nur `isCoach()`.
- Statuswerte und `kind`-Werte sind auf die genannten Listen begrenzt.
- Für Nicht-Reviews ist `status` immer `approved`; Reviews besitzen Pflichtfelder `reviewFrom` und `reviewTo`.
- Die numerischen Selbsteinschätzungsfelder sind entweder null oder Zahlen im Bereich 1 bis 5.

Die Regeln müssen vor produktivem Schreiben über den VitalOS-Import und dessen Deployment aktiv sein. Kein direktes Deployment aus coach-dev. Im Implementierungs-PR werden Emulator- oder Rules-Tests mit Coach, fremdem angemeldeten Konto und `unauthenticated` vorgesehen, soweit die vorhandene Testinfrastruktur dies zulässt.

## 5. Quellen und Zeitachsen-Aufbau

Neue reine Logikdatei `qualitativeTimeline.js` (kein React, kein Firebase-Import).

### Einträge in der kombinierten Zeitachse

Die Ansicht mergt:

1. vorhandene Trainings- und Journalitems aus `getClientJournalFeed(clientUid, limit)` — nur lesend, mit ihrem vorhandenen Typ (`workout`, `journal`, `habit_journal`);
2. neue Dokumente aus `coaching_timeline`;
3. Plan-/Review-Bezüge nur, wenn sie bereits als vorhandene Datenitems verfügbar sind und eine eindeutige ID besitzen.

Jeder Zeitachsen-Eintrag bekommt eine gemeinsame Darstellung:

- `key` (`timeline:<id>` oder `<sourceType>:<id>`)
- `occurredOn`
- `kind` und deutsches Label
- `origin` (`coaching` oder `fitness`)
- `title`, Kurztext, `status`
- `sourceCount` beziehungsweise Anzeige „Quelle ansehen“

Sortierung: `occurredOn` absteigend, innerhalb gleichen Datums Coach-Einträge nach `createdAt` absteigend, danach bestehende Items nach vorhandener Zeit.

### Filter

- Eintragsart: Alle, Training/Journal, Beobachtung, Notiz, Meilenstein, Selbsteinschätzung, Review
- Zeitraum: `from` und `to` (`YYYY-MM-DD`)
- Standard: alle vorhandenen Typen, keine Vorauswahl auf „nur positive Veränderungen“

Kein Zeitachsen-Item wird durch einen Fetch-Fehler still entfernt und als „kein Fortschritt“ interpretiert.

## 6. Fehler- und Quellenstatus für Reviews

Der bestehende Helfer `getClientSessionsRange` fängt Fehler derzeit ab und gibt `[]` zurück. Für Reviews ist das ungeeignet, weil aus „leer“ und „Fehler“ nicht unterschieden werden kann.

Deshalb neue, nichtschluckende Lesezusatzfunktion in `src/app/src/lib/db/firestore/progress.js`:

`getClientReviewSources(clientUid, { from, to })`

Rückgabe:

- `sessions`: Liste der vorhandenen Sessions im Zeitraum
- `journalCount`: Anzahl gefundener Journal-/Habit-Einträge, soweit über denselben Lesezugang erreichbar
- `sources`: Liste stabiler Quell-IDs für tatsächlich gelesene Einträge

Bei Fehler wird eine verständliche Exception geworfen. Das UI zeigt **„Quellen konnten nicht vollständig geladen werden“** und deaktiviert das Erzeugen einer behaupteten Auswertung. Die bisherige Funktion und ihr Verhalten für `ClientProgress` bleiben unverändert.

## 7. Review-Erzeugung, Prüfung und Freigabe

Der Review-Dialog enthält:

1. Zeitraum (`reviewFrom`, `reviewTo`)
2. Button **„Quellen laden“**
3. Quellenübersicht: Anzahl tatsächlich gelesener Einträge, Zeitraum und sichtbare Abdeckungslücken
4. automatisch zusammengestellte, deterministische Ausgangsstruktur (Zählwerte und Auswahl vorhandener Notiz-/Meilenstein-Verweise)
5. großes bearbeitbares Textfeld `body`
6. Buttons **„Als Entwurf speichern“**, **„Verwerfen“** und **„Freigeben“**

Für diese Implementierung ist die Unterstützung bewusst deterministisch: Sie fasst vorhandene Zählwerte und verlinkte Quellen zusammen, erfindet keine inhaltliche Interpretation und braucht keinen LLM-Aufruf. Eine spätere KI-Formulierung aus #39/#126 kann als eigener PR mit denselben Freigaberegeln angesetzt werden.

Beim Freigeben wird in einer Firestore-Transaktion geprüft, dass das gelesene `updatedAt` noch aktuell ist. Bei einem zwischenzeitlichen Speichern durch einen anderen Tab erscheint ein Konflikthinweis und der Text des Benutzers bleibt im Dialog erhalten. Das gilt auch für normale Bearbeitung gespeicherter Einträge.

## 8. UI-Einstieg und Darstellung

Neue Komponente `ClientQualitativeTimeline.jsx`, eingebettet in `ClientOverview.jsx` unter `<ClientProgress clientUid={clientUid} />`.

Abschnitte:

- Kopf mit Titel **„Verlauf und Beobachtungen“**, Filterleiste und Aktion **„Eintrag hinzufügen“**
- Schnellauswahl der Eintragsart
- chronologische Liste mit klaren Badges für Herkunft (`Coach`/`Training`) und Status (`Entwurf`/`freigegeben`)
- Review-Button **„Review erstellen“**
- Aufklappbarer Review-Editor und Quellenliste

Spezialfälle:

- Bei `self_assessment` werden nur die tatsächlich eingetragenen Werte genannt. Vier leere Felder erzeugen keine „0/20“-Anzeige.
- Meilensteine sind visuell hervorgehoben, ohne Fortschrittswerte zu erzeugen.
- Externe Quellen werden nicht per `innerHTML` ausgegeben; Text bleibt Text.
- Links zu bestehenden Ansichten verwenden die interne Navigation beziehungsweise Hash-Struktur.
- Mobile einspaltig, Filter kompakt, kein horizontales Scrollen der Karten.

## 9. Dateien für den Implementierungs-PR

- `firestore.rules.part` plus Tests bzw. dokumentierten Rules-Abgleich
- `src/app/src/lib/db/firestore/coachingTimeline.js`
- `src/app/src/lib/db/firestore/progress.js` (nur neue, nichtschluckende Review-Lesefunktion)
- `src/app/src/lib/db/index.firestore.js` beziehungsweise zuständige Re-Exports
- `src/app/src/views/Coach/qualitativeTimeline.js`
- `src/app/src/views/Coach/qualitativeTimeline.test.mjs`
- `src/app/src/views/Coach/ClientQualitativeTimeline.jsx`
- `src/app/src/views/Coach/ClientOverview.jsx` (nur Einbindung)
- `src/app/src/views/Coach/coachDashboard.css` (nur falls nötig)
- `src/app/src/views/Coach/ARCHITECTURE.md` und `AUDIT.md` gemäß View-Regel

## 10. Tests und Abnahmekriterien

### Reine Tests

- Merge und Sortierung von vorhandenen Sessions, Journalen und neuen Timeline-Einträgen
- Filter nach Art und Zeitraum ohne Informationsverlust
- fehlende Selbsteinschätzungsfelder werden nicht als 0 dargestellt
- Meilensteine verändern keine quantitativen Berechnungen
- Review-Statusübergänge (`draft` → `approved`; Bearbeitung → wieder `draft`)
- Quellenliste enthält nur tatsächlich geladene IDs; keine synthetischen Verweise

### Akzeptanz

- [ ] Die vorhandenen `ClientProgress`-Karten erscheinen unverändert und nur einmal.
- [ ] Timeline lädt neue Coach-Einträge sowie lesbare Trainings-/Journaldaten desselben `clientUid`.
- [ ] Coach kann Einträge mit Datum und Text anlegen, bearbeiten und löschen.
- [ ] Meilensteine sind erkennbar und bekommen keine Gesamtnote.
- [ ] Reviews lassen sich aus einem wählbaren Zeitraum mit belegten Quellen erstellen.
- [ ] Quellenfehler verhindern eine scheinbar fertige Auswertung und werden verständlich angezeigt.
- [ ] Ein Review kann gespeichert, verworfen und ausdrücklich freigegeben werden.
- [ ] Nach Bearbeitung eines freigegebenen Reviews ist es wieder ein Entwurf.
- [ ] Gleichzeitige Änderung aus einem zweiten Tab überschreibt keinen Text kommentarlos.
- [ ] Kein Klient kann die coach-private Collection lesen; `unauthenticated` und fremde Nicht-Coach-Konten werden abgewiesen.
- [ ] Kein Versand an Klienten, kein Schreiben in Trainingslogs, keine Regeln-Deployment aus coach-dev.
- [ ] `ARCHITECTURE.md` und `AUDIT.md` sind aktualisiert.

## Referenzen

- #300 (Restumfang), #195 (Quellen und Datenlücken), #193 (Check-ins/unbekannt), #39 (Freigabe), #204 und PR #222 (vorhandener quantitativer Basisblock)
- Bestandsabgleich PR #302, PR-Draft-Regel #188, Produktgrenzen #186
