# Klienten-Wache (Google Apps Script)

Die fünf Klientenmanagement-Automationen als eigenes Skript in Daniels
Google-Konto. Sie laufen ohne Grok, ohne den Coach-Rechner und ohne
`coach-api` (die läuft nur lokal auf `127.0.0.1:9150` und ist aus der Cloud
nicht erreichbar). Datenquelle sind Gmail, Google Kalender und die
Supabase-Akten im Projekt `vos` (`crm.html` im Coach-Hub).

## Harte Regeln (im Code verankert)

- **Einziger Empfänger ist Daniel** (`DANIEL_EMAIL`, siehe `Notify.js`). Kein Versand an
  Klienten oder Interessenten, keine Entwürfe im Postfach. Textvorschläge stehen nur in
  der Mail an Daniel, er schickt selbst.
- Keine Namen, Kontakte oder Anamnesen im Code oder im Repo. Alles wird zur Laufzeit gelesen.
- Schlüssel nur in den Script Properties, nie im Code.
- Texte: immer „Du“, Krafttraining, keine Heilversprechen, keine Ernährungsberatung.
  Gemini-Texte mit Begriffen von der Sperrliste (`Texte.js`) werden verworfen, dann
  kommt der feste Baustein.
- Linear wird nur gelesen.

## Was jede Automation macht

| Funktion | Trigger | Quelle | Ausgang |
|---|---|---|---|
| `runAntwortWache` | alle 30 Min. | Gmail: ungelesen, Hauptbereich, Absender zum ersten Mal | Mail an Daniel mit Auszug und Antwortvorschlag |
| `runNachfassWecker` | täglich ~18:00 | Gmail-Label `Interessent` (letzte Mail von Daniel, älter als 3 Tage); Kalender „Erstgespräch“ ohne Folgetermin | Erinnerung mit Nachfasstext |
| `runTerminVorbereitung` | täglich ~19:00 | Kalender morgen (Stichworte Training/Session/Einheit/THE FIRE/Coaching) + Supabase-Akte | Karte je Termin: wer, Ort, letzte Session, THE-FIRE-Woche, was fehlt |
| `runWochenendAbschluss` | Samstag ~10:00 | Supabase: aktive Klienten mit THE-FIRE-Start | Frage „Solo-Einheiten gemacht?“, ab Woche 4 Fortsetzungstext |
| `runDienstagsLieferung` | Dienstag ~09:00 | Supabase-Akten, Kalender 7 Tage, Linear Team ELD | Lücken in Akten, THE-FIRE-Stand, Termine, liegengebliebene Issues |
| `runWorkoutAlert` | stündlich | Firestore (fitness-aos): Sessions mit neuer `updateTime` seit letztem erfolgreichen Lauf | Sammelmail mit Übungen, Effort, Notizen, Schmerz-Warnung (ersetzt den Zapier-Zap „Coach Alert: New Client Workout Logs“) |
| `runLogBriefing` | täglich ~07:00 | Firestore (fitness-aos): Sessions + Mood gestern, Namen aus `profile` | Wer trainiert hat, Mood-Auffälligkeiten, wer pausiert |

Der Workout-Alert merkt sich den Zeitpunkt des letzten erfolgreichen Laufs
(`WORKOUT_ALERT_LAST`) und schreibt ihn erst nach versendeter Mail fort. Ein
fehlgeschlagener Lauf holt beim nächsten Mal nach. Schlagen alle Abfragen fehl,
bricht er mit Fehler ab (Apps-Script-Benachrichtigung). Probelauf im Editor:
`testWorkoutAlert24h` (letzte 24 Stunden).

Jede Meldung wird nur einmal geschickt (Gedächtnis in den Script Properties).

Das Log-Briefing übernimmt den Substanz-Kern des alten Coach-Summary-Bots
(Trainings-Logs, Mood — bewusst ohne Gemini, rein faktisch). Wenn es läuft,
kann der alte Bot stillgelegt werden; `FIRESTORE_PROJECT` (Default
`fitness-aos`) steckt in den Script Properties.

## Einrichten (einmalig, nach Daniels Ja)

Live-Projekt (seit 2026-12-06, Account nimmsel23@gmail.com):
https://script.google.com/d/1DnDGa8ABxMNd9TlAnC8iipt7GmTSON8guUfw-9e11zQ_66c14I8dUUVD/edit
Script-ID: `1DnDGa8ABxMNd9TlAnC8iipt7GmTSON8guUfw-9e11zQ_66c14I8dUUVD`

1. Im Google-Konto, in dem die Klientenmails und der Trainingskalender liegen:
   ```bash
   cd gas-klienten-wache
   npx @google/clasp login
   npx @google/clasp create --type standalone --title "Klienten-Wache"
   # oder bei bestehendem Projekt: .clasp.json.example nach .clasp.json kopieren und scriptId eintragen
   git checkout appsscript.json   # falls clasp create das Manifest überschrieben hat
   ```
   Nach dem Merge auf `master` schiebt [der automatische Clasp-Push](../docs/clasp-auto-push.md) den Code; `clasp push` von Hand entfällt.
2. Script Properties setzen (Apps Script → Projekteinstellungen → Script Properties):

   | Property | Pflicht | Wert |
   |---|---|---|
   | `DANIEL_EMAIL` | ja | Daniels eigene Adresse (einziger Empfänger) |
   | `SUPABASE_URL` | für 3–5 | `https://flujtgatnpqhfgxfdzxx.supabase.co` |
   | `SUPABASE_SECRET_KEY` | für 3–5 | Secret/Service-Key aus Supabase → API Keys |
   | `LINEAR_API_KEY` | optional | persönlicher Linear-Key (nur lesen) |
   | `GEMINI_API_KEY` | optional | für freiere Antwortvorschläge, sonst feste Bausteine |
   | `LINEAR_TEAM_KEY` | optional | Default `ELD` |
   | `INTERESSENT_LABEL` | optional | Default `Interessent` |
   | `TERMIN_STICHWORTE` | optional | Default `Training,Session,Einheit,THE FIRE,Coaching` |
   | `ERSTGESPRAECH_STICHWORT` | optional | Default `Erstgespräch` |
   | `NACHFASS_TAGE` | optional | Default `3` |
   | `HINWEISE_IN_SUPABASE` | optional | `true` schreibt jede Meldung auch nach `coach_hinweise` |

3. Im Editor `testMailAnDaniel` ausführen und Berechtigungen bestätigen.
4. Im Editor `installTriggers` ausführen. Abschalten: `removeTriggers`.

Optional: `sql/0006_coach_hinweise.sql` im Supabase SQL-Editor anwenden, wenn die Meldungen
auch im Coach-Hub erscheinen sollen. Die Datei liegt absichtlich nicht in
`supabase/migrations/`, weil die GitHub-Anbindung von `vos` diesen Ordner aus `dev` liest.

## Voraussetzungen in den Daten

- Interessenten-Mails bekommen in Gmail das Label `Interessent`.
- Erstgespräche heißen im Kalender „Erstgespräch <Name>“.
- Aktive Klienten stehen in `crm_clients` mit `status = active`; THE-FIRE-Start über
  `fire_enrollment_id` → `the_fire_enrollments.actual_start_date`.
- Einverständnis = Notiz mit `kind = contract`, Session-Notizen `kind = session`
  (kommen aus `/coach/heute`).
