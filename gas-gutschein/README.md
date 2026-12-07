# Gutschein-Generator (Google Apps Script)

Digitaler Verkauf des Geschenkgutscheins **THE FIRE 4x4 TRANSFORMATION BLUEPRINT – Basis, 430 €**:

**Stripe-Kauf → Skript erzeugt das Gutschein-PDF → Mail an den Käufer von `nimmdaniel@gmail.com`, Kopie an Daniel.**

Eigenes Apps-Script-Projekt neben `gas-klienten-wache/` und `gas-buero/`. Bewusst getrennt: Die Klienten-Wache darf nur Daniel mailen, dieses Skript mailt (im Live-Modus) Käufer. Kein Zapier, kein Web-App-Deploy, kein `doPost`: ein Zeit-Trigger fragt alle 10 Minuten Stripe ab.

> **Live seit 2026-12-07** (Account **nimmdaniel@gmail.com** — LIVE-Sperre verlangt genau dieses Konto): https://script.google.com/d/1JrH1i1cCPEa0Yp8PXF01fVk_C5FbJV1AAQJrkLYPceRwNNg3ldIXFvZ0/edit — Script-ID `1JrH1i1cCPEa0Yp8PXF01fVk_C5FbJV1AAQJrkLYPceRwNNg3ldIXFvZ0`

## Leitplanken

- **`MODE` ist standardmäßig `TEST`.** Im Testmodus geht jede Mail **nur an Daniel** (`DANIEL_EMAIL`), nie an einen Käufer. Erst `MODE=LIVE` verschickt an Käufer. Erst umstellen, wenn du mit `testGutschein` und einem Testlauf das Ergebnis gesehen hast.
- LIVE läuft nur, wenn das Skript unter `nimmdaniel@gmail.com` läuft (sonst Abbruch, nichts wird verschickt).
- Der Stripe-Key liegt nur in den Script Properties (eingeschränkter Key, nur Lesen). Er steht nie im Repo, nie im Chat, nie im Log.
- Das Skript liest nur (Checkout Sessions). Es ändert nichts in Stripe.

## Ablauf

1. Liest die abgeschlossenen Checkout Sessions des Gutschein-Payment-Links (`plink_1Ugs8LQbZKk8eFMu44Y9igdS`, `https://buy.stripe.com/bJe6oJ6SjaTXc3sfgOg7e01`) der letzten 14 Tage. Nur `payment_status = paid`.
2. Für jeden noch nicht erledigten Kauf: **Gutschein-Nummer** vergeben, `Vorlage.html` füllen (Für, Von aus den Zusatzfeldern am Link; Nummer; Ausstellungsdatum in Wiener Zeit; keine Gültigkeit, solange `GUELTIG_TAGE` leer oder 0 ist), per Apps Script zu PDF machen, Mail verschicken.
3. Eintrag im Log-Sheet.

### Gutschein-Nummern: nicht fortlaufend

Format `TF-` plus 6 zufällige Zeichen, z. B. `TF-7KQ4RX`. Zeichensatz `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (31 Zeichen, ohne 0 O 1 I L). Man kann am Code nicht erkennen, der wievielte Käufer man ist.

- Zufall: SHA-256 über zwei `Utilities.getUuid()` (Java SecureRandom) plus Zeit; Rejection Sampling, damit jedes Zeichen gleich wahrscheinlich ist. Kein `Math.random`.
- Eindeutigkeit: Jede Nummer wird gegen das Log geprüft (auch Testnummern). Bei einem Treffer wird neu gewürfelt.
- Rund 31⁶ ≈ 887 Millionen Möglichkeiten: Raten ist praktisch aussichtslos. Die Nummer ist trotzdem eine Referenz, kein Passwort. Prüfe beim Einlösen gegen das Log-Sheet.

### Log-Sheet (`Gutschein-Log`)

Wird beim ersten Lauf in Daniels Google Drive angelegt; die ID steht danach in der Script Property `GUTSCHEIN_SHEET_ID` (oder dort ein vorhandenes Sheet eintragen). Spalten: **Nummer, Stripe-Session, Käufer-Mail, Datum, Status, Gültig bis**. „Gültig bis“ bleibt leer, solange keine Frist gilt. Ein schon angelegtes Sheet bekommt die Spalte beim nächsten Lauf. Das Sheet ist zugleich der Schutz vor Doppelversand.

| Status | Bedeutung |
|---|---|
| `TEST` | Probemail an Daniel, kein Käufer wurde angeschrieben. Beim Wechsel auf LIVE geht der Kauf noch einmal live raus, mit neuer Nummer. |
| `RESERVIERT` | LIVE, Nummer ist vergeben, Mail ist noch nicht raus (z. B. Fehler beim Versand). Der nächste Lauf versucht es mit **derselben** Nummer erneut. |
| `LIVE` | Gutschein ist beim Käufer. Dieser Kauf wird nie wieder verarbeitet. |

Das Sheet enthält Käufer-E-Mail-Adressen: nicht teilen.

### Gültigkeit

Entscheidung Daniel, 06.12.2026: **keine Frist.** `GUELTIG_TAGE` leer oder `0` ist der Standard. Dann fehlt die Zeile „Gültig bis“ im PDF ganz, und die Log-Spalte bleibt leer. `einrichtungPruefen` meldet das als Normalfall, nicht als Warnung. Eine positive Zahl bleibt möglich: `GUELTIG_TAGE=365` setzt „Gültig bis“ auf Ausstellungsdatum plus 365 Tage, im PDF und in der Log-Spalte.

### Käufer-Mail (LIVE)

Von `nimmdaniel@gmail.com`, PDF im Anhang. Betreff und Text sind fest:

**Betreff:** Dein Gutschein für THE FIRE 4x4 TRANSFORMATION BLUEPRINT

```
Hallo,

danke für deinen Kauf. Im Anhang findest du den Gutschein für THE FIRE 4x4 TRANSFORMATION BLUEPRINT (Basis) als PDF, zum Ausdrucken oder Weiterleiten.

So wird er eingelöst: Den QR-Code im PDF scannen und ein kostenloses 20-Minuten-Erstgespräch buchen. Dort besprechen wir den Start.

Fragen? Einfach auf diese Mail antworten.

Daniel
```

Im Modus `TEST` geht dieselbe Mail nur an `DANIEL_EMAIL`. Der Betreff bekommt das Präfix `[TEST]`.

## Einmal einrichten

Wichtig: Das Projekt muss unter dem Google-Konto **`nimmdaniel@gmail.com`** angelegt werden (Absender). Die anderen Büro-Skripte laufen unter `nimmsel23@`, dieses nicht.

```bash
cd ~/dev/coach-dev/gas-gutschein
npx @google/clasp login                # mit nimmdaniel@gmail.com
npx @google/clasp create --type standalone --title "Gutschein-Generator" --rootDir .
```

Nach dem Merge auf `master` schiebt [der automatische Clasp-Push](../docs/clasp-auto-push.md) den Code; `clasp push` von Hand entfällt. `.claspignore` hält README und Tests draußen. Die Script-ID aus `clasp create` kommt in `clasp-deploy.json` (steht noch leer).

`clasp create` schreibt `.clasp.json` (Vorlage: `.clasp.json.example`).

1. **Stripe-Key anlegen:** Stripe Dashboard → Entwickler → API-Schlüssel → *Eingeschränkten Schlüssel erstellen*. Nur **Checkout Sessions: Lesen**, alles andere „Keine“. Den Key **nur** direkt in die Script Properties eintragen, nie in einen Chat.
2. **Script Properties** (Apps-Script-Editor → Projekteinstellungen → Script Properties). Nur Namen hier, Werte nie ins Repo:

   | Name | Pflicht | Inhalt |
   |---|---|---|
   | `STRIPE_API_KEY` | ja | eingeschränkter Key (nur Checkout Sessions lesen) |
   | `DANIEL_EMAIL` | ja | Adresse für Testmails und die Kopie |
   | `MODE` | nein | Standard `TEST`. Erst `LIVE` schickt an Käufer |
   | `GUELTIG_TAGE` | nein | Standard leer: keine Gültigkeit. `0` ebenso. Eine positive Zahl = Tage ab Ausstellung |
   | `GUTSCHEIN_SHEET_ID` | nein | vorhandenes Log-Sheet; leer = wird beim ersten Lauf angelegt |

3. `einrichtungPruefen` ausführen. Google fragt einmal nach Berechtigungen (Sheets, Mail senden, externe Aufrufe). Das Log zeigt: Properties, Konto, Stripe-Zugang, Sheet.
4. `testGutschein` ausführen: schickt einen **Muster-Gutschein** (Max Muster / Anna Beispiel) nur an `DANIEL_EMAIL`. Prüfen: Layout, Seitenformat, QR-Code mit dem Handy scannen (führt auf das Calendly-Erstgespräch).
5. `triggerEinrichten` ausführen (alle 10 Minuten). Weiter im Modus `TEST`: Bei jedem echten Kauf kommt **eine** Probemail nur an dich, mit dem Präfix `[TEST]` im Betreff. Der Text ist derselbe wie später an den Käufer.
6. Gefällt dir das Ergebnis: `MODE` auf `LIVE` setzen. Ab dann bekommt der Käufer die Mail, du die Kopie.

Abschalten: `triggerEntfernen` (oder `MODE` zurück auf `TEST`).

## Stripe-Zusatzfelder „Für“ und „Von“

Am Payment Link sind zwei optionale Textfelder mit den Schlüsseln `fuer` und `von` eingerichtet (max. 60 Zeichen). Der Link `https://buy.stripe.com/bJe6oJ6SjaTXc3sfgOg7e01` bleibt gleich. Leere Felder werden auf dem Gutschein nicht angezeigt.

## Tests

```bash
node --test 'gas-gutschein/tests/*.test.mjs'
```

Prüft Zeichensatz, Länge und Verteilung der Nummern, Kollisions-Neuwurf, Platzhalter-Füllung (leere Zeilen weg, Escaping), Dedupe, Datum/Sommerzeit und den ganzen Ablauf in TEST und LIVE gegen nachgebaute Google-Dienste (keine echten Mails, kein Stripe). Der Ablauf prüft jede Session nach dem Lock noch einmal gegen das Log und ruft `SpreadsheetApp.flush()` auf, bevor das Lock frei wird.

## Grenzen

- **PDF-Erzeugung:** Apps Script rendert HTML mit einem einfachen Konverter (keine eigenen Schriften, kein Flexbox, kein SVG). Die Vorlage `Vorlage.html` ist deshalb tabellenbasiert, mit Standardschrift (Arial) und einem PNG-QR-Code (derselbe Inhalt wie `gutschein/qr-calendly.svg`). Das Aussehen ist daher nicht identisch mit der Druckvorlage (Oswald/Inter). Seitengröße und Ränder bestimmt Google; wie das PDF wirklich aussieht, zeigt erst `testGutschein`.
- Erstattungen/Stornos in Stripe werden nicht erkannt. Ein erstatteter Kauf hat schon einen Gutschein bekommen.
- Wird ein Gutscheincode (Rabatt) benutzt, wird der Gutschein trotzdem erstellt; der abweichende Betrag steht im Log.
- Mail-Limit von Apps Script (ca. 100 Mails/Tag bei Gmail-Konten) reicht für den Verkauf.
- Wartezeit: bis zu 10 Minuten zwischen Kauf und Mail.

## Dateien

| Datei | Inhalt |
|---|---|
| `Config.js` | Einstellungen (Link-ID, Betrag, Nummernschema, Absender) |
| `Lib.js` | reine Hilfsfunktionen (Nummern, Log-Auswertung, Vorlage, Datum, Mailtexte), in Node getestet |
| `Basis.js` | Properties, Modus, Zufallsquelle, Log-Sheet |
| `Stripe.js` | Checkout Sessions lesen |
| `Gutschein.js` | Ablauf, PDF, Versand (`runGutscheine`) |
| `Setup.js` | `triggerEinrichten`, `triggerEntfernen`, `einrichtungPruefen`, `testGutschein` |
| `Vorlage.html` | Vorlage (Platzhalter `{{FUER}} {{VON}} {{NUMMER}} {{DATUM}} {{GUELTIG_BIS}}`) |
| `Qr.js` | QR-Code (PNG, base64), Inhalt unverändert: Calendly-Erstgespräch |
