# CEO-Wache (Google Apps Script)

Die fünf Routinen des CEO-Bots als eigenes Apps-Script-Projekt in Daniels Google-Konto.
Sie liefen bisher als Grok-Bot-Routinen und sind in dieser Woche ausgefallen, weil das
Grok-Guthaben aufgebraucht war. Als Skript brauchen sie kein Grok-Guthaben, keinen Coach-Rechner
und keinen Server. Gleiche Bauart wie [`gas-klienten-wache/`](../gas-klienten-wache/README.md)
(Script Properties, Zeit-Trigger, Mail nur an Daniel) und [`gas-buero/`](../gas-buero/README.md)
(`DRY_RUN` und `triggerEinrichten`).


> **Live seit 2026-12-07** (Account nimmsel23@gmail.com): https://script.google.com/d/1X_7R3QNLTnsl-YwQt0HhHrD5HUBGvemwCVIkLj9yUPtTQilg_nFNu5Lk/edit — Script-ID `1X_7R3QNLTnsl-YwQt0HhHrD5HUBGvemwCVIkLj9yUPtTQilg_nFNu5Lk`

## Journal-Check abgeschaltet

Daniel hat am 06.12.2026 gesagt, dass die Journal-Video-Impulse nichts bringen. Darum legt
`triggerEinrichten` für `runJournalCheck` (täglich ~19:30) und `runJournalImpuls` (täglich ~07:30)
keinen Trigger mehr an. Findet es vorhandene Journal-Trigger, löscht es sie. Erst nach einem
erneuten `triggerEinrichten` sind sie also sicher weg. Der Code in `Journal.js` bleibt erhalten,
läuft aber nur noch bei einem Start von Hand. Alle anderen Teile bleiben unverändert.

## Harte Regeln (im Code verankert, durch Tests abgesichert)

- **Einziger Empfänger ist Daniel** (`DANIEL_EMAIL`, siehe `Notify.js`). Keine Mail an Klienten,
  Interessenten oder Dritte, keine Entwürfe, **nichts Öffentliches**.
- **`DRY_RUN` ist Standard.** Solange die Property nicht genau `false` heißt, wird nichts verschickt,
  nichts als GitHub-Kommentar geschrieben und nichts gemerkt. Die Mail steht dann nur im Log.
- **Keine erfundenen Zahlen.** Fehlt ein Schlüssel oder schlägt eine Abfrage fehl, steht im Digest
  „nicht eingerichtet“ oder „nicht lesbar“, nie eine Schätzung. Keine Zielgruppen, keine Prioritäten:
  die Zusammenstellungen sortieren nur nach Nummer oder Alter, die Priorität legt der CEO-Bot fest.
- **Keine tägliche Statusmail.** Mails gibt es nur beim Montag-, Mittwoch-, Donnerstag- und
  Freitag-Digest und bei einem technischen Fehler
  (höchstens alle 3 Tage je Funktion, damit ein abgelaufener Schlüssel nicht täglich mailt).
- Keine Klientendaten: Zahlungen und Leads erscheinen nur als Zählung und Summe, ohne Namen und Adressen.
  Die Skripte lesen nur. Einziger Schreibzugriff: ein optionaler Kommentar auf ein GitHub-Issue (siehe 1).
- Schlüssel nur in den Script Properties, nie im Code oder im Repo. Fehlermeldungen werden maskiert.
- Jede Funktion läuft höchstens einmal je Kalendertag (Schutz vor doppelten Triggern).

## Was jede Routine macht

| Funktion | Trigger (Europe/Vienna) | Quellen | Ausgang |
|---|---|---|---|
| `runJournalCheck` | **abgeschaltet**, kein Trigger | Buffer | merkt sich, wenn heute kein Video raus ging; optional einzeiliger Kommentar auf ein GitHub-Issue |
| `runJournalImpuls` | **abgeschaltet**, kein Trigger | Buffer (Nachprüfung) | Mail „Journal-Impuls“, nur wenn am Vortag kein Video raus ging |
| `runMontagWochenkurs` | Montag ~07:05 | GitHub | Mail: offene GitHub-Issues |
| `runMittwochPipeline` | Mittwoch ~09:00 | Calendly, Stripe, PayPal, GitHub (Lead-Label) | Mail: Lead-Zahlen der letzten 7 Tage, ohne Namen |
| `runDonnerstagKursCheck` | Donnerstag ~16:00 | GitHub | Mail: offene PRs mit Alter, offene Issues der Woche |
| `runFreitagWochenbilanz` | Freitag ~07:05 | Stripe, PayPal, Rechnungsliste, Buffer, GitHub | Mail: Zahlende, Umsatz, veröffentlichter Content, Issue-Status |

Google löst `nearMinute` auf ±15 Minuten genau aus, die Zeiten sind also „ungefähr“.

### 1 · Journal-Check und Impuls (abgeschaltet, siehe oben)

- Buffer-Kanäle: Instagram mit dem Handle `daniel.nimm` (`BUFFER_IG_HANDLE`) und LinkedIn
  (alle LinkedIn-Kanäle, oder nur der mit `BUFFER_LINKEDIN_NAME` im Namen). Gibt es genau einen
  Instagram-Kanal, aber keinen mit dem Handle, wird er genommen und das im Log vermerkt.
- „Journal-Video ging raus“ heißt: Auf mindestens einem der beiden Kanäle wurde heute (Kalendertag
  Europe/Vienna) ein Buffer-Beitrag mit Video-Anhang **gesendet**. Mit `JOURNAL_NUR_VIDEO=false`
  zählt jeder gesendete Beitrag.
- Ging keines raus, merkt sich der Check den Tag. Am nächsten Morgen prüft `runJournalImpuls`
  Buffer noch einmal (Video nach 19:30 gilt noch) und schickt dann den Journal-Impuls:
  Frage nach der letzten echten Frage aus dem Training, Format laut `org/CONTENT-ROUTINE.md`
  in `nimmsel23/vos` (60–90 Sekunden Handy-Video, wie zum jüngeren Selbst, innerhalb von 24 Stunden,
  höchstens 10 Minuten). Kein Rückblick auf gestern, keine Mahnung. Text: `journalImpulsText_()` in `Lib.js`.
- Optional: Kommentar auf ein GitHub-Issue (`JOURNAL_ISSUE`, Format `owner/repo#Nummer`, leer = kein Kommentar), einmal je Tag, nur Fakten, z. B.
  `Journal-Check 06.12.: kein Video in Buffer gefunden (Instagram 0, LinkedIn 0).`
  Abschalten: `JOURNAL_KOMMENTAR=false`.
- Fehlt `BUFFER_API_KEY` oder antwortet Buffer nicht, wird **kein** „kein Video“ behauptet, sondern
  ein technischer Fehler gemeldet.

### 2 bis 5 · Digests

Alle vier sammeln nur Daten. Zeitraum „Woche“ = letzte 7 Tage.

- **Montag:** GitHub: offene Issues in allen Repos der Owner `GITHUB_OWNERS` (Standard `nimmsel23,Vital-OS`, weil die
  Arbeits-Repos wie `coach-dev` unter `Vital-OS` liegen).
- **Mittwoch:** Calendly (neu gebucht in 7 Tagen, anstehend in 14 Tagen, je Terminart), Stripe (bezahlte
  Zahlungen, Zahlende, Summe abzüglich Erstattungen, neue Kunden), PayPal (eingegangene Zahlungen, brutto),
  GitHub (offene Issues mit Label `Interessent`, `LEAD_LABEL`, in allen Repos der Owner).
- **Donnerstag:** GitHub: alle offenen PRs, älteste zuerst, dazu offene Issues, die in den letzten 7 Tagen geändert wurden.
- **Freitag:** Stripe, PayPal und (optional) die Rechnungsliste aus `gas-buero` für Überweisungen: Zahlende, Zahlungen,
  Umsatz. Buffer: gesendete Beiträge der Woche je Kanal. GitHub: Issues offen/neu/geschlossen, PRs offen/gemergt.
  „Zahlende Klienten“ werden je System gezählt und **nicht** zusammengeführt,
  weil das Skript keine Personen kennt.

## Einrichten (einmalig, nach Daniels Ja)

Im Google-Konto, in dem auch `gas-klienten-wache` und `gas-buero` laufen:

```bash
cd gas-ceo-wache
npx @google/clasp login
npx @google/clasp create --type standalone --title "CEO-Wache" --rootDir .
git checkout appsscript.json   # falls clasp create das Manifest überschrieben hat
npx @google/clasp push         # .claspignore hält README und Tests draußen
```

`clasp create` schreibt `.clasp.json` mit der Script-ID (Vorlage: `.clasp.json.example`).

Dann im Apps-Script-Editor, Projekteinstellungen, **Script Properties** (nur Namen hier, Werte nie ins Repo):

| Property | Pflicht | Wert / Woher |
|---|---|---|
| `DANIEL_EMAIL` | ja | dieselbe Adresse wie in der Klienten-Wache (einziger Empfänger) |
| `DRY_RUN` | nein | **nicht setzen = Testlauf.** Erst `false` schaltet scharf |
| `BUFFER_API_KEY` | für Freitag | Buffer → Settings → API → Personal API Key (im Free-Plan enthalten, 1 Key) |
| `GITHUB_ISSUES_TOKEN` | nein | nur für den Journal-Kommentar: Fine-grained Token mit „Issues: Lesen und Schreiben“ auf dem Ziel-Repo. Fehlt er, wird nicht kommentiert |
| `GITHUB_TOKEN` | für 2, 4, 5 | Fine-grained Token, nur lesen: Metadata, Issues, Pull requests. Ohne Token nur öffentliche Repos |
| `GITHUB_TOKEN_<OWNER>` | nein | Token je Owner, z. B. `GITHUB_TOKEN_VITAL_OS`. Fine-grained Tokens gelten nur für einen Owner, darum zwei |
| `GITHUB_OWNERS` | nein | Standard `nimmsel23,Vital-OS` |
| `CALENDLY_TOKEN` | für 3 | Calendly → Integrations → API & Webhooks → Personal Access Token |
| `STRIPE_API_KEY` | für 3, 5 | **Eingeschränkter** Key (`rk_live_…`) mit nur: Charges lesen, Customers lesen |
| `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` | für 3, 5 | developer.paypal.com → Live-App; Feature „Transaction Search“ muss an der App aktiv sein |
| `PAYPAL_ENV` | nein | `live` (Standard) oder `sandbox` |
| `RECHNUNGSLISTE_SHEET_ID` | nein | ID des Sheets „Rechnungsliste 2026“ aus `gas-buero`, nur für Überweisungen am Freitag (im Jahreswechsel neu setzen) |
| `BUFFER_ORG_ID`, `BUFFER_IG_HANDLE`, `BUFFER_LINKEDIN_NAME`, `JOURNAL_NUR_VIDEO`, `JOURNAL_ISSUE`, `JOURNAL_KOMMENTAR`, `LEAD_LABEL` | nein | Feinabstimmung, Standardwerte siehe `Config.js` |

Ablauf:

1. `einrichtungPruefen` ausführen. Google fragt einmal nach Berechtigungen (Mail senden, externe Abfragen,
   Trigger, Tabellen lesen). Das Log zeigt, welche Quellen fehlen.
2. `testMailAnDaniel` ausführen: eine Testmail an `DANIEL_EMAIL`. Das ist der einzige Versand, der nicht von `DRY_RUN` abhängt.
3. `testlaufAlle` ausführen (oder jede `run…`-Funktion einzeln): `DRY_RUN` steht noch nicht auf `false`, also steht jede Mail nur
   im Log (Ansicht → Ausführungen). `vorschauJournalImpuls` zeigt den Impuls-Text.
4. Passt alles: Property `DRY_RUN` = `false` setzen, dann `triggerEinrichten` ausführen.
5. Dem CEO-Bot Bescheid geben, dann pausiert er die fünf Grok-Routinen, damit nichts doppelt läuft.

Abschalten: `triggerEntfernen`.

## Was sich nicht (sicher) per Skript abbilden lässt

- **Direkt gepostete Videos:** Buffer kennt nur, was über Buffer lief. Instagram- und LinkedIn-APIs
  verlangen eigene Entwickler-Apps mit Prüfung, das ist für ein privates Skript nicht sinnvoll.
  Postet Daniel ein Video direkt in der App, sieht der Journal-Check es nicht und schickt am Morgen den
  (harmlosen) Impuls. Abhilfe: Journal-Videos über Buffer teilen.
- **Buffer-API:** laut Buffer in allen Plänen enthalten, Free hat 1 Key und 600 Anfragen je 24 h
  (reicht weit). Der Key lässt sich nur als Organisations-Owner anlegen.
- **PayPal:** ohne REST-App mit aktivierter „Transaction Search“ geht nichts; PayPal verzögert Daten um bis zu 3 Stunden.
  Die Summe ist brutto, Gebühren stehen nicht in der Zusammenstellung.
- **Zahlende Klienten genau:** Überweisungen kennt nur die Rechnungsliste. Dieselbe Person kann in Stripe und PayPal
  vorkommen, das Skript führt nicht zusammen (keine Namen).
- **Prioritäten, Zielgruppen, Einschätzungen:** bleiben beim CEO-Bot, das Skript liefert nur Daten.
- **Live-Test:** Die API-Abfragen sind gegen die veröffentlichten Schemas und Doku (Buffer, GitHub, Stripe,
  PayPal, Calendly) gebaut. Ob die Schlüssel die nötigen Rechte haben, zeigt erst der Testlauf mit den echten Keys.

## Tests

```bash
node --test 'gas-ceo-wache/tests/*.test.mjs'
```

Prüft Hilfsfunktionen und alle Läufe gegen nachgebaute Google-Dienste: Testlauf schreibt und verschickt nichts,
scharf geht jede Mail nur an `DANIEL_EMAIL`, Schlüssel tauchen nie in Mails auf, fehlende Quellen werden als
„nicht eingerichtet“ gemeldet, Fehlermails haben eine Pause, Trigger-Zeiten stimmen.

## Dateien

| Datei | Inhalt |
|---|---|
| `Config.js` | Einstellungen, Properties-Zugriff, `DRY_RUN`, Empfänger |
| `Lib.js` | reine Hilfsfunktionen (Daten, Texte, Journal-Logik), in Node getestet |
| `Http.js` | Abfragen mit Wiederholung bei 429/5xx, Fehler ohne Schlüssel |
| `Notify.js` | einziger Ausgang (Mail an Daniel), Fehlermeldung mit Pause, Tagesschutz |
| `Buffer.js`, `Github.js`, `Zahlungen.js` | Quellen (GitHub schreibt nur den optionalen Journal-Kommentar) |
| `Journal.js`, `Montag.js`, `Mittwoch.js`, `Donnerstag.js`, `Freitag.js` | die fünf Routinen |
| `Triggers.js` | `triggerEinrichten`, `triggerEntfernen`, `einrichtungPruefen`, `testMailAnDaniel`, `testlaufAlle` |
