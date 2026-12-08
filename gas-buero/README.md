# Büro-Automatik (Google Apps Script)

Die zwei Büro-Abläufe für Daniels Einzelunternehmen als eigenes Apps-Script-Projekt.
Läuft in Google unter Daniels Konto, ohne Grok, ohne Laptop, ohne Server.
Gleiches Muster wie [`gas-coach-summary/`](../gas-coach-summary/README.md): `clasp`, Script Properties, Zeit-Trigger, Telegram über `@aos_fitness_bot`.

| Ablauf | Wann | Funktion |
|---|---|---|
| **A · Zahlungen & Rechnungen** | werktags ~18 Uhr | `runZahlungenUndRechnungen` |
| **B · Wöchentlicher Büro-Check** | sonntags ~9 Uhr | `runBueroCheck` |

**Leitplanke:** Nichts geht automatisch an Klienten. Rechnungen landen höchstens als Gmail-**Entwurf**.
Gemeldet wird nur, wenn etwas anliegt (Telegram, sonst E-Mail an dich selbst).
Keine Klientendaten im Repo: Namen, Beträge und PDFs liegen nur in Drive/Gmail.

> **Live seit 2026-12-06** (Account nimmsel23@gmail.com): https://script.google.com/d/1CCkg4JL-bTZzHSiryn8NqjHRcIgvW9x50jsNV4hHhIRNVC0tRBQvXN6S/edit — Script-ID `1CCkg4JL-bTZzHSiryn8NqjHRcIgvW9x50jsNV4hHhIRNVC0tRBQvXN6S`

## Was die Abläufe tun

**A · Zahlungen & Rechnungen**
1. Sucht in Gmail Zahlungsmails (Bank, Stripe, Calendly; Suche in `Config.js` → `ZAHLUNGEN_QUERY`).
2. Steht eine offene Rechnungsnummer (`JJJJ-NNN`) drin → Rechnung in der Liste auf „bezahlt“.
3. Sonst: neue Rechnung aus `Rechnung.html` mit nächster Nummer, Kleinunternehmer-Hinweis, EPC-QR-Code.
   PDF nach `02 Buchhaltung/Ausgangsrechnungen/<Jahr>`, Zeile in `Rechnungsliste <Jahr>` (Google Sheet, wird beim ersten Lauf angelegt).
   Ist eine E-Mail-Adresse bekannt: Gmail-Entwurf mit PDF, **nicht** verschickt.
4. Eigene Rechnungen ohne Zahlungsmail: Zeile in der Rechnungsliste anlegen (Klient, Adresse, E-Mail, Leistung, Betrag) und in Spalte **Erzeugen** „ja“ eintragen → beim nächsten Lauf Nummer + PDF (+ Entwurf). Genauso nach Korrekturen (z. B. Adresse nachgetragen): „ja“ → PDF wird neu erzeugt.
5. Meldet offene Rechnungen, die mehr als 7 Tage über der Fälligkeit sind.
6. Sobald in der Rechnungsliste (alle Jahre) die erste Rechnung den Status `bezahlt` hat – per Zahlungserkennung oder von dir von Hand – geht **einmalig** die Meldung „Gewerbe jetzt anmelden“ plus „Erste bezahlte Rechnung: Nummer, Datum“ an dich (Telegram oder Selbst-Mail). Keine Checkliste, keine Links, kein rechtlicher Text. Das Skript merkt sich das in der Script Property `GEWERBE_HINWEIS_GESENDET` (kannst du auch selbst setzen, dann kommt nichts). `GEWERBE_HINWEIS_AUS=true` schaltet den Hinweis ab. Im Testlauf nur Log, kein Versand.

Fälligkeit: Pakete (THE FIRE, 10er-Block, Gutschein) im Voraus, Einzelstunden 7 Tage. Status-Werte in der Liste: `offen`, `bezahlt`, `storniert`.

**B · Wöchentlicher Büro-Check** (sonntags)
- Linear, Team ELD, Projekt „Org & Büro“: offene Issues, die in 14 Tagen fällig oder überfällig sind.
- Lose Dateien direkt in `02 Buchhaltung` oder `Eingangsbelege` → `Eingangsbelege/<Jahr>`.
- Jeder so abgelegte Beleg (lose Dateien und, am ersten Sonntag im Monat, Gmail-Anhänge) bekommt eine Zeile in `Ausgabenliste <Jahr>` (Google Sheet im selben Jahresordner, wird beim ersten scharfen Lauf mit fixierter Kopfzeile angelegt). Spalten in dieser Reihenfolge: Datum, Absender, Dateiname, Link, Betrag, Kategorie, Notiz. Datum ist das Mail- bzw. Erstelldatum der Datei, Absender die Absenderin der Mail (bei losen Dateien leer), Link die Drive-URL der abgelegten Datei. **Betrag, Kategorie und Notiz bleiben leer – Betrag selbst nachtragen.** Bestehende Zeilen werden nicht geändert. Dieselbe Datei (gleicher Link bzw. dieselbe Datei-ID) wird nicht ein zweites Mal eingetragen. Im Testlauf keine Schreibvorgänge.
- Behördenmails (SVS, Finanzamt/FinanzOnline): Fristdatum → Google Kalender als „Frist: …“ mit Erinnerung eine Woche vorher. Kein Datum erkennbar → Meldung zum Selbst-Ansehen.
- „Frist: …“-Einträge der nächsten 14 Tage werden gemeldet.
- **Erster Sonntag im Monat:** Anhänge (PDF/Bilder) aus Beleg-Mails → `Eingangsbelege/<Jahr>`.
- **Erster Sonntag im Jän/Apr/Jul/Okt:** Umsatz laut Rechnungsliste gegen 55.000 € Kleinunternehmer-Grenze, Warnung ab 70 % (im Jänner fürs abgelaufene Jahr).

Alles Einstellbare (Suchen, Tage, Grenze, Leistungen, Labels) steht oben in `Config.js`.

## Einmal einrichten (ca. 15 Minuten)

```bash
cd ~/dev/coach-dev/gas-buero
npx @google/clasp login                # einmalig, mit dem Google-Konto, dem „Büro Vitaltraining“ gehört
npx @google/clasp create --type standalone --title "Büro-Automatik" --rootDir .
```

Nach dem Merge auf `master` schiebt [der automatische Clasp-Push](../docs/clasp-auto-push.md) den Code; `clasp push` von Hand entfällt. `.claspignore` hält README und Tests draußen.

`clasp create` schreibt `.clasp.json` mit der Script-ID (kein Geheimnis, darf committet werden; Vorlage: `.clasp.json.example`).

Dann im Apps-Script-Editor (`npx @google/clasp open`):

1. **Script Properties** setzen (Projekteinstellungen → Script Properties). Nur Namen hier, Werte nie ins Repo:

   | Name | Pflicht | Inhalt |
   |---|---|---|
   | `RECHNUNG_NAME` | ja | Name auf der Rechnung |
   | `RECHNUNG_STRASSE` | ja | Straße + Nr. |
   | `RECHNUNG_PLZ_ORT` | ja | PLZ Ort |
   | `RECHNUNG_EMAIL` | ja | E-Mail auf der Rechnung |
   | `KONTOINHABER` | ja | Name zur IBAN |
   | `IBAN` | ja | Privatkonto |
   | `RECHNUNG_TELEFON` | nein | Telefon |
   | `BIC` | nein | BIC |
   | `LINEAR_API_KEY` | nein | Linear → Settings → API → Personal API key (ohne: Linear-Teil wird übersprungen) |
   | `TELEGRAM_BOT_TOKEN` | nein | wie in `gas-coach-summary` (`@aos_fitness_bot`) |
   | `TELEGRAM_CHAT_ID` | nein | deine Chat-ID |
   | `NOTIFY_EMAIL` | nein | Mail-Ziel, falls kein Telegram (Standard: dein Google-Konto) |
   | `DRY_RUN` | nein | **Standard = Testlauf.** Erst `false` schaltet scharf |
   | `GEWERBE_HINWEIS_AUS` | nein | `true` schaltet den einmaligen Gewerbe-Hinweis ab |
   | `GEWERBE_HINWEIS_GESENDET` | nein | Wird nach dem Versand gesetzt. Manuell setzen verhindert den Hinweis ebenfalls |

2. `einrichtungPruefen` ausführen → Google fragt einmal nach Berechtigungen (Gmail, Drive, Kalender, Sheets). Bestätigen.
3. `musterRechnungErzeugen` ausführen → Muster-PDF in `Ausgangsrechnungen/<Jahr>/_Muster`. Layout prüfen, QR-Code mit der Banking-App scannen (nicht bezahlen).
4. `testlaufZahlungen` und `testlaufBueroCheck` ausführen → im Log steht, was passieren würde. Es wird nichts geschrieben oder verschickt.
5. Passt alles: `DRY_RUN` auf `false`, dann `triggerEinrichten` ausführen.
6. Grok-Routinen „Zahlungen & Rechnungen“ und „Wöchentlicher Büro-Check“ abschalten, sonst läuft alles doppelt.

Abschalten: `triggerEntfernen`.

## Tests

```bash
node --test 'gas-buero/tests/*.test.mjs'
```

Prüft die reinen Hilfsfunktionen (Nummern, Beträge, Fristen, EPC-QR, Grenze, Gewerbe-Hinweis, Ausgabenliste) und beide Abläufe im Testlauf gegen nachgebaute Google-Dienste (nichts darf geschrieben werden).

## Dateien

| Datei | Inhalt |
|---|---|
| `Config.js` | Einstellungen (zum Selbst-Ändern) |
| `Lib.js` | reine Hilfsfunktionen, in Node getestet |
| `Basis.js` | Testlauf-Schalter, Drive, Labels, Meldungen |
| `Rechnungen.js` | Ablauf A |
| `Buerocheck.js` | Ablauf B |
| `Setup.js` | Trigger, Prüfung, Muster-Rechnung |
| `Rechnung.html` | Rechnungsvorlage (nach `nimmsel23/Vitaltrainer` `business/finanzen/rechnungsvorlage.html`) |
| `QrCode.js` | qrcode-generator 1.4.4 (MIT), unverändert eingebettet |

## Warum Apps Script und nicht Supabase/coach-api

Gmail, Drive, Kalender und Sheets sind in Apps Script eingebaut, ohne OAuth-Apps, Server oder Keys für Google.
Die coach-api (`server.py`, `:9150`) läuft nur lokal auf dem Coach-Rechner und wäre wieder ein Gerät, das ausfallen kann.
Supabase (`vos`) braucht hier keine neue Tabelle: die Rechnungsliste liegt als Sheet neben den PDFs in Drive.

## Grenzen

- Zahlungsmails werden über Text erkannt (Betrag, „Name:“, „E-Mail:“). Name/Adresse fehlen oft → Meldung, in der Liste nachtragen, „Erzeugen = ja“.
- Bank-Benachrichtigungen kommen nur an, wenn sie per Mail eingeschaltet sind.
- Fristerkennung sucht Datumsangaben nach Wörtern wie „fällig“, „bis“, „spätestens“. Unklare Mails werden gemeldet, nicht geraten.
- Keine Rechts- oder Steuerberatung; die Inhalte der Rechnung folgen der vorhandenen Vorlage.
