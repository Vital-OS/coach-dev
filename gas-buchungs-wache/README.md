# Buchungs-Wache (Google Apps Script)

Eigenes Skript neben [`gas-klienten-wache`](../gas-klienten-wache/README.md).
Es merkt neue Buchungen von **THE FIRE 4x4** im Linear-Team ELD und schickt
Daniel eine kurze Mail. Es ersetzt die Grok-Bot-Routine, die bei jedem neuen
Linear-Issue angelaufen ist.

Läuft in Daniels Google-Konto, ohne Grok, ohne Laptop, ohne Coach-Server.
Linear wird nur gelesen. Nichts wird nach Linear oder in ein Repo geschrieben.

**Noch nicht live.** Dieses Verzeichnis ist nur der Quelltext. Anlegen, pushen
und den Trigger setzt Daniel selbst, nach dem Review.

> **Live seit 2026-12-07** (Account nimmsel23@gmail.com): https://script.google.com/d/1NlqKzgeTq3o0I7MmFDZ4pjKE4WsM8OcNjOPqoD4lgbHzBdjPP9XE0zxA/edit — Script-ID `1NlqKzgeTq3o0I7MmFDZ4pjKE4WsM8OcNjOPqoD4lgbHzBdjPP9XE0zxA`

## Harte Regeln

- Einziger Empfänger ist Daniel (`DANIEL_EMAIL`). Dieselbe Adresse wie bei der Klienten-Wache.
- Kein Treffer, keine Mail.
- Keine Klientendaten im Repo und keine in den Script Properties. Gespeichert wird
  nur der Zeitstempel des letzten Laufs (`BUCHUNG_CURSOR`). Titel und Link stehen
  ausschließlich in der Mail.
- `LINEAR_API_KEY` nur in den Script Properties, nie im Code.
- Die meisten ELD-Issues sind Technik (CTO/CFO/COO). Die Heuristik ist eng,
  damit die nicht gemeldet werden.

## Heuristik

Steht oben in `Config.js` im Block `BUCHUNG` und lässt sich dort anpassen.

Ein Issue ist eine Buchung, wenn **eines** gilt:

- der Titel oder die Beschreibung enthält ein **starkes** Stichwort als ganzes Wort
  oder ganze Wortgruppe: `the fire`, `4x4`, `buchung`, `gebucht`, `neuer klient`,
  `neue klientin`, `neuen klienten`, `neuem klienten`, `neue klienten`
  (Groß/Klein und Umlaute egal), oder
- **zwei schwache** Begriffe zusammen vorkommen: `fire` und `start`
  (gemeint ist ein THE-FIRE-Start, der nicht „THE FIRE“ ausgeschrieben ist), oder
- ein Label heißt `Buchung` (Name in `BUCHUNG.label`, leer = aus).

Bewusst **kein** Treffer:

- `fire` allein, also auch Firebase, Firestore, Firefox. „the Firestore“ ist nicht „the fire“
- `buchung` in „Abbuchung“, `neuer klient` in „neuer Klientenordner“
- `start` allein, also „Start des Deploys“, „restart“
- Erzeuger ist egal. Mara Holm und Ilse Kern legen Buchungen typischerweise an,
  filtern aber nicht — sonst ginge eine Buchung von jemand anderem verloren.

Startdatum in der Mail nur, wenn eine Datumsangabe neben `Start`, `Beginn`,
`Startdatum` oder `ab` steht. Andere Daten im Text werden ignoriert.

## Was läuft

| Funktion | Trigger | Quelle | Ausgang |
|---|---|---|---|
| `runBuchungsWache` | stündlich | Linear GraphQL, Team ELD, Issues mit `createdAt` nach `BUCHUNG_CURSOR` | eine Mail je Treffer, sonst nichts |
| `testBuchungsWache` | von Hand | dieselben Regeln, lokal und (mit Key) live | nur das Ausführungsprotokoll, keine Mail, Cursor bleibt |
| `testMailAnDaniel` | von Hand | — | eine Testmail, Linear unberührt |

Der erste Lauf ohne Cursor setzt `BUCHUNG_CURSOR` auf jetzt und meldet nichts
Altes nach (`BUCHUNG.erstlaufStunden`, Default 0). Fällt Linear oder der Versand
aus, bleibt der Cursor vor dem offenen Issue stehen; der nächste Lauf holt es nach.
Linear liefert die neuesten Issues zuerst. Der Lauf liest alle Seiten, bevor er
mailt und den Cursor auf das neueste gesehene Issue setzt. Wird `maxSeiten`
(Default 40, also 2000 Issues) überschritten, bricht er ab: Cursor bleibt,
keine Mail.

## Einrichten (einmalig, nach Daniels Ja)

Nichts davon ist ausgeführt. Im Google-Konto, das die Klienten-Wache schon nutzt
(nimmsel23@gmail.com):

```bash
cd gas-buchungs-wache
npx @google/clasp login
npx @google/clasp create --type standalone --title "Buchungs-Wache"
# legt .clasp.json mit der scriptId an (die Datei ist gitignored)
git checkout appsscript.json   # falls clasp create das Manifest überschrieben hat
npx @google/clasp push
```

Script Properties (Apps Script → Projekteinstellungen → Script Properties):

| Property | Pflicht | Wert |
|---|---|---|
| `DANIEL_EMAIL` | ja | dieselbe Adresse wie in der Klienten-Wache, einziger Empfänger |
| `LINEAR_API_KEY` | ja | persönlicher Linear-Key (linear.app → Settings → API). Das Skript liest nur |
| `LINEAR_TEAM_ID` | nein | Default in `BUCHUNG.teamId` (`e933732a-1dd9-4dba-a8e3-e927bda16365`, Team ELD, Workspace Eldanioo) |
| `BUCHUNG_CURSOR` | nein | ISO-Zeitstempel, setzt der erste Lauf. Zum Nachziehen früherer Issues von Hand auf einen älteren Zeitpunkt setzen, dann `testBuchungsWache` (ohne Mail) oder `runBuchungsWache` (mit Mail) |

Reihenfolge im Editor:

1. `testBuchungsWache` — Beispiele und, sobald der Key steht, die Issues seit dem Cursor. Keine Mail.
2. `testMailAnDaniel` — Berechtigungen bestätigen, eine Mail kommt an.
3. `installTriggers` — stündlich `runBuchungsWache`. Abschalten: `removeTriggers`.

Der erste echte Lauf legt nur den Cursor. Wer die letzten Stunden sehen will,
setzt `BUCHUNG_CURSOR` vorher zurück oder stellt `erstlaufStunden` in `Config.js`
auf einen Wert größer 0 und pusht erneut, bevor der Trigger läuft.

## Tests lokal

```bash
node --test 'gas-buchungs-wache/tests/*.test.mjs'
```

Prüft die Heuristik und das Startdatum ohne Google und ohne Linear.
