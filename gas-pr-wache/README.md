# PR-Wache (Google Apps Script)

Die zwei Routinen der PR-Agentin **Nila West**, die bei Grok stehengeblieben sind, weil das Guthaben leer ist. Eigenes Skript in Daniels Google-Konto. Kein Grok, kein Laptop, kein Server.

Gleiches Muster wie [`gas-buero/`](../gas-buero/README.md) und [`gas-klienten-wache/`](../gas-klienten-wache/README.md): `clasp`, Script Properties, Zeit-Trigger, `DRY_RUN` standardmäßig an.

| Ablauf | Wann (Europe/Vienna) | Funktion |
|---|---|---|
| **Konsistenz-Check** | mittwochs ~09:00 | `runKonsistenzCheck` |
| **THE-FIRE-Entwürfe** | freitags ~09:00 | `runFireEntwuerfe` |

> **Live seit 2026-12-07** (Account nimmsel23@gmail.com): https://script.google.com/d/1yhK5O25QcuIvA5HsQmuHlyJaxiKE_kZvZfUhshAHqhz6fM3GdgULfYgm/edit — Script-ID `1yhK5O25QcuIvA5HsQmuHlyJaxiKE_kZvZfUhshAHqhz6fM3GdgULfYgm`

## Harte Regeln

- **Einziger Empfänger ist Daniel** (`DANIEL_EMAIL`). Kein Versand an jemand anderen, keine Entwürfe im Postfach.
- **Nichts wird veröffentlicht.** Kein Buffer, kein willhaben, kein Schreiben ins Google-Unternehmensprofil, kein Push nach `nimmsel23/Vitaltrainer`.
- Keine Klientendaten im Repo. Öffentliche Seiten und die Geschäftstexte werden zur Laufzeit gelesen.
- Schlüssel nur in den Script Properties. Im Code stehen nur die Namen der Properties.
- Ohne `GEMINI_API_KEY` schreibt das Skript ins Log `nicht eingerichtet` und schickt nichts.
- `DRY_RUN` ist der Standard. Solange der Wert nicht `false` ist, gibt es keine Mail und kein Anlegen von GitHub-Issues, nur Logs.
- Jede der beiden Funktionen läuft im scharfen Betrieb höchstens einmal pro Kalendertag (Stempel `LAUF_…`). Ein Testlauf setzt den Stempel nicht, sonst würde der scharfe Lauf am selben Tag ausfallen. `testlaufAlle` setzt ihn ebenfalls nicht.
- Eine Fehlermail geht höchstens einmal pro Funktion in 3 Tagen, und auch die nur an Daniel.

Wenn die Grok-Routinen wieder Guthaben haben: dort abschalten, sonst läuft beides doppelt.

## Konsistenz-Check (Mittwoch)

Liest, mit kleinem Seiten-Deckel:

- vitalos.at: Startseite, Impressum und verlinkte Angebotsseiten derselben Domain
- YouTube: Data API, wenn `YOUTUBE_API_KEY` und `YOUTUBE_CHANNEL_ID` gesetzt sind, sonst den öffentlichen Kanal-RSS (`YOUTUBE_CHANNEL_ID`)
- Google-Unternehmensprofil nur, wenn `GBP_TEXT_URL` oder `GBP_TEXT` gesetzt ist
- das private Repo `nimmsel23/Vitaltrainer` (nur lesen, `GITHUB_TOKEN`): `business/angebot/`, `business/produkt/`, `business/marketing/`, `AGENTS.md`

Gemini vergleicht das mit dem Preisblatt. Seiten- und Repo-Text gehen vorher durch dieselbe Bereinigung wie die Freitags-Entwürfe (Namen, E-Mails, Telefonnummern, Orte, Euro-Beträge). Die festen Prüfungen sehen den Originaltext. Zusätzlich prüft das Skript fest:

- Preisblatt vom 28.11.2026: PT 120 €, 10er-Block 1.080 €, THE FIRE Basis 430 €. Ein öffentlicher Preis ist immer eine Entscheidung für Daniel, auch wenn er zum Blatt passt. Im Repo ist ein passender Preis kein Befund, ein anderer schon.
- Kontakt ist `daniel@vitalos.at`.
- Ort: Impressum und Repo widersprechen sich nicht.
- Angebote, Heilversprechen, „Ernährungsberater“ (richtig ist Ernährungstrainer).
- Impressum: Gewerbe, Adresse, Angabe zu Umsatzsteuer, Kleinunternehmer oder UID.
- vitalos.at ist die Vitaltrainer-Seite. Entspannung, Qigong, Yoga und Outdoor gehören dorthin und sind kein Wellness-Befund. Der HIT-Ton gilt nur für Quellen, deren Pfad oder Titel HIT oder THE FIRE ist.

**Mail nur, wenn Daniel entscheiden muss.** Sonst nichts.

Befunde, die er abgelehnt hat, kommen nicht wieder. Ein unveränderter Befund kommt höchstens alle 4 Wochen. Ablehnen:

- im Editor `befundAbgelehnt('b_…')` mit der Id aus der Mail, oder
- in der Tabelle `BEFUNDE_SHEET_ID`, Spalte Status = `abgelehnt`.

Spalten der Tabelle, wenn sie genutzt wird: `id`, `regel`, `quelle`, `text`, `status`, `gemeldet_am`. Das Skript legt die Zeilen an. Die Ablehnung steht in Spalte `status`.

## THE-FIRE-Entwürfe (Freitag)

GitHub-Issues im Repo `ISSUE_REPO` (Standard `nimmsel23/vos`), Token `GITHUB_ISSUES_TOKEN` oder sonst `GITHUB_TOKEN` mit „Issues: Lesen und Schreiben“.

- Liegen die Entwürfe dieser ISO-Woche schon und wurden sie noch nicht gemeldet, kommt nur eine Mail mit den Links.
- Liegen ältere Entwürfe noch offen mit Label `owner-gate` („Wartet auf Daniel“) und die Quellen (Repo-Texte und YouTube) sind unverändert, schreibt das Skript einen kurzen Kommentar ans Parent-Issue (Parent = Issue mit Label `pr-entwurf`, Unterissues tragen `Teil von #<Parent>` in der ersten Zeile). Keine neuen Varianten, keine Mail.
- Sonst entsteht das Parent „KW&lt;nn&gt; THE FIRE Entwürfe zur Freigabe“ mit Unterissues: willhaben-Anzeige, Google-Profilbeschreibung und ein Paket je YouTube-Video (Titel, Beschreibung, Kapitel, Tags; Deckel `MAX_VIDEOS` in `Config.js`). Je mindestens drei deutsche Varianten von Gemini.

Jedes Unterissue beginnt mit `Owner: Nila West`, enthält die Texte, die Checkliste und die Regeln. Die Unterissues tragen die Labels `pr-entwurf` und `owner-gate` (wartet auf Daniel). Freigabe heißt: Issue schließen. Fehlende Labels legt GitHub beim Anlegen selbst an.

Die Regeln stehen im Prompt und werden danach fest geprüft. Text, der eine Regel bricht, wird verworfen und einmal neu erzeugt, nicht ins Issue geschrieben:

- voller Name `THE FIRE 4x4 TRANSFORMATION BLUEPRINT`
- kein Ort, kein WhatsApp, keine Personennamen
- `Präventiver Vitaltrainer`, nicht Personal Trainer
- Kontakt nur über willhaben-Nachrichten
- Preise nur als `[Preis nur nach Freigabe]`, keine Euro-Beträge
- keine Heilversprechen, keine Ernährungsberatung
- sachlicher Ton, keine Posts, keine Gutscheine

Eine Mail an Daniel mit den Issue-Links.

Ein Archiv nach `nimmsel23/Vitaltrainer` schreibt dieses Skript nicht. Ein Push auf `main` bräuchte eine eigene Freigabe. Das kann später ein eigener Schritt werden, nicht dieser.

## Einmal einrichten

```bash
cd gas-pr-wache
npx @google/clasp login
npx @google/clasp create --type standalone --title "PR-Wache" --rootDir .
# bei bestehendem Projekt: .clasp.json.example nach .clasp.json kopieren und scriptId eintragen
git checkout -- appsscript.json   # falls clasp create das Manifest überschrieben hat
npx @google/clasp push            # .claspignore hält README und Tests draußen
```

`.clasp.json` mit der Script-ID darf ins Repo, sobald das Projekt angelegt ist (Vorlage: `.clasp.json.example`). Werte der Properties nie.

Dann im Editor (`npx @google/clasp open`):

1. **Script Properties** (Projekteinstellungen → Script Properties). Nur Namen hier, Werte nie ins Repo:

   | Name | Pflicht | Inhalt |
   |---|---|---|
   | `DANIEL_EMAIL` | ja | einzige Empfängeradresse |
   | `GEMINI_API_KEY` | für beide Läufe | Schlüssel aus Google AI Studio, Free Tier |
   | `GEMINI_MODEL` | nein | Standard `gemini-3.8-flash` |
   | `GITHUB_TOKEN` | für Repo-Abgleich und Freitag | fine-grained: Contents lesen auf `nimmsel23/Vitaltrainer`, Issues lesen und schreiben auf `ISSUE_REPO`. Für Vital-OS-Repos darf die Laufzeit höchstens 366 Tage sein |
   | `GITHUB_REPO` | nein | Standard `nimmsel23/Vitaltrainer` |
   | `YOUTUBE_CHANNEL_ID` | für YouTube | Kanal-ID |
   | `YOUTUBE_API_KEY` | nein | ohne ihn wird der öffentliche RSS-Feed gelesen |
   | `GBP_TEXT_URL` | nein | URL mit dem aktuellen Profiltext, den Daniel selbst ablegt |
   | `GBP_TEXT` | nein | kurzer Profiltext von Hand (Script Properties fassen nur wenig) |
   | `GITHUB_ISSUES_TOKEN` | nein | eigener Token nur für Issues; ohne ihn gilt `GITHUB_TOKEN` |
   | `ISSUE_REPO` | nein | Standard `nimmsel23/vos` |
   | `BEFUNDE_SHEET_ID` | nein | Tabelle für Befunde; Status `abgelehnt` blendet aus |
   | `ZUSAETZLICHE_NAMEN` | nein | weitere Namen, die in THE-FIRE-Texten nicht vorkommen dürfen, kommagetrennt |
   | `VITALOS_URL` | nein | Standard `https://vitalos.at` |
   | `DRY_RUN` | nein | Standard ist der Testlauf. Erst `false` schaltet scharf |

2. `einrichtungPruefen` ausführen. Berechtigungen bestätigen (Mail nach außen, `UrlFetch`, ScriptApp, optional Tabelle).
3. `testlaufAlle` ausführen. Im Log steht, was eine Mail oder ein Issue wäre. Es wird nichts verschickt und kein Issue angelegt.
4. Passt das: `DRY_RUN` auf `false`, dann `triggerEinrichten`.
5. Die beiden Grok-Routinen von Nila West abschalten.

Abschalten: `triggerEntfernen`.

## Tests

```bash
node --test 'gas-pr-wache/tests/*.test.mjs'
```

Prüft die festen Regeln (Preise, Kontakt, Impressum, HIT-Ton, THE-FIRE-Verstöße, Befund-Gedächtnis, ISO-Woche) und beide Abläufe gegen nachgebaute Google-Dienste.

## Dateien

| Datei | Inhalt |
|---|---|
| `Config.js` | Preisblatt, Regeln, Deckel |
| `Lib.js` | reine Prüfungen, in Node getestet |
| `Basis.js` | Testlauf, Mail nur an Daniel, Gemini, Befund-Gedächtnis |
| `Quellen.js` | vitalos.at, YouTube, optionales Profil, GitHub nur lesen |
| `Issues.js` | GitHub-Issues lesen; schreiben nur außerhalb des Testlaufs |
| `Konsistenz.js` | Mittwoch |
| `Fire.js` | Freitag |
| `Setup.js` | Trigger, `einrichtungPruefen`, `testlaufAlle` |

## Nicht scriptbar / Einschränkungen

- **Google-Unternehmensprofil.** Es gibt keine freie Lese-API ohne OAuth und ohne Verifizierung als Unternehmen. Das Skript schreibt das Profil nie. Lesen geht nur über `GBP_TEXT_URL` oder `GBP_TEXT`, wenn Daniel den Text selbst irgendwohin legt. Sonst steht im Log „Google Business Profile nicht scriptbar“ und der Check läuft ohne Profil weiter.
- **Trigger-Uhrzeit.** Apps Script trifft `atHour` nur auf etwa ±15 Minuten. Mittwoch und Freitag 09:00 heißen deshalb „gegen 9 Uhr“.
- **Gemini Free Tier.** Standardmodell ist `gemini-3.8-flash` (änderbar über `GEMINI_MODEL`). Kontingente stehen in Google AI Studio und gelten pro Projekt, nicht pro Schlüssel. Freie Anfragen kann Google zum Verbessern der Modelle verwenden. Schlägt ein Aufruf fehl (Kontingent, HTTP-Fehler), geht höchstens alle 3 Tage eine Fehlermail an Daniel. Es werden keine halbfertigen THE-FIRE-Texte angelegt, die die festen Regeln verletzen.
- **YouTube.** Ohne `YOUTUBE_CHANNEL_ID` entfällt der Kanal. Die Data API braucht ein eigenes Kontingent; ohne `YOUTUBE_API_KEY` bleibt der öffentliche RSS-Feed, dessen Beschreibungen kürzer sein können.
- **Laufzeit.** Ein Apps-Script-Lauf endet nach wenigen Minuten. Deshalb der Deckel auf Seiten, Repo-Dateien und Videos (`Config.js`).
- **Script Properties.** Ein Wert ist kurz. Die Befundliste wird bei 180 Einträgen gekürzt; abgelehnte Einträge bleiben.
- **Repo-Archiv.** Eine Kopie der freigegebenen Entwürfe nach `nimmsel23/Vitaltrainer` ist kein Teil dieses Skripts. Das wäre ein Push auf `main` und braucht eine eigene Freigabe.
