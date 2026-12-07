# CTO-Wache (Google Apps Script)

Zwei Routinen, die Daniel technisch als Apps Script will, statt sie an einen Bot mit Guthaben zu hängen. Eigenes Projekt, gleiche Bauart wie [`gas-ceo-wache/`](../gas-ceo-wache/README.md) und [`gas-pr-wache/`](../gas-pr-wache/README.md): `clasp`, Script Properties, Zeit-Trigger, `DRY_RUN` standardmäßig an.

Kein LLM, kein Coding-Agent, kein Server. Free Tier von GitHub, Linear und Gmail. Schlüssel nur in den Script Properties.

| Ablauf | Wann (Europe/Vienna) | Funktion |
|---|---|---|
| Technik-Entscheidungen der Woche | Montag 16:00 | `wochenlisteTechnik` |
| Signal-Digest | Mo–Fr 08:30 | `tagesSignale` |

Google trifft `atHour` / `nearMinute` nur auf etwa ±15 Minuten. Samstag und Sonntag laufen die Signale nicht; was am Wochenende ankommt, steht im Montags-Digest.

## Konto

Das Skript muss im Postfach laufen, in dem die Signale ankommen. `GmailApp` liest nur das Konto, dem das Apps-Script-Projekt gehört.

`gas-klienten-wache`, `gas-buero`, `gas-ceo-wache` und `gas-cto-signal-wache` laufen auf **nimmsel23@gmail.com**. Die CEO-Mails gehen an `nimmsel23+ceo@gmail.com`, das ist dasselbe Postfach. GitHub-, Vercel- und Firebase-Benachrichtigungen an dieses Konto sieht das Skript nur dort.

`clasp-deploy.json` steht deshalb auf `account: nimmsel23`. Die Script-ID bleibt Platzhalter, bis das Projekt nach dem Merge angelegt ist. Solange die ID leer bzw. `HIER_DIE_SCRIPT_ID_EINTRAGEN` ist, schiebt der Clasp-Push nichts ([`docs/clasp-auto-push.md`](../docs/clasp-auto-push.md)).

## Harte Regeln

- Einziger Empfänger ist `DANIEL_EMAIL`. Keine Mail an sonst jemanden.
- Ohne Neuigkeiten keine Mail. Eine leere Woche und ein leerer Morgen bleiben stumm.
- Ausnahme: ein technischer Fehler (fehlender Schlüssel, API kaputt) schreibt höchstens alle 3 Tage eine kurze Fehlermail, ebenfalls nur an Daniel. Sonst sähe ein toter Token aus wie eine leere Woche.
- `DRY_RUN` ist der Standard. Solange der Wert nicht `false` ist, wird nichts verschickt und `SIGNALE_ZULETZT` nicht gesetzt. Der Text steht im Log.
- Labels bleiben. Nichts wird gelöscht, nichts beantwortet, nichts als gelesen markiert.
- Keine Issues, keine Kommentare, kein Push. Linear und GitHub werden nur gelesen.
- Jeder scharfe Lauf höchstens einmal je Kalendertag (Schutz vor doppelten Triggern).
- Im Code und im Repo stehen keine Schlüssel. Fehlermeldungen werden maskiert.

## Was hier läuft, was beim CTO-Bot bleibt

Hier, als Daily-Dispatch-Ersatz:

- **Montag 16:00:** welche Entscheidungs- und How-to-Dateien (`.md`) unter `org/DECISIONS/` und `cto/` in den letzten 7 Tagen neu oder geändert wurden, plus offene Linear-Issues mit Label `Owner-Entscheidung`, wenn ein Linear-Schlüssel gesetzt ist.
- **Werktags 08:30:** CEO-Dispatch-Mails an `nimmsel23+ceo@gmail.com` mit Betreff `[CEO]` oder `[CEO-DISPATCH]`, und echte Störungen seit dem letzten Lauf (CI rot auf `master`/`main`, Vercel-Produktion fehlgeschlagen, Firebase-/Google-Cloud-Alerts, GitHub-Security- und Dependabot-Alerts, Zahlungsfehler von GitHub, Vercel oder Firebase).

Bewusst nicht hier, weil Apps Script keinen Coding-Agenten starten kann:

- CI reparieren, Workflows anfassen, Pull Requests bauen.
- Wochenwartung (Aufräumen, Abhängigkeiten, größere Nacharbeiten).
- Coding-Agenten starten oder steuern.

[`gas-cto-signal-wache`](../gas-cto-signal-wache/README.md) bleibt ein anderes Skript: das macht aus `[CTO-SIGNAL]`-Mails GitHub-Issues und setzt Labels. Diese Wache tut das nicht. Sie schickt nur die kurze Liste an Daniel.

## Wochenliste

GitHub REST, Token aus `GITHUB_TOKEN`, Repo aus `DECISIONS_REPO` (Standard `nimmsel23/vos`), Branch aus `DECISIONS_BRANCH` (Standard `main`).

Commits ohne `.md` unter den beiden Ordnern verdrängen keine Entscheidungsdatei. Das Skript geht die Commits der Woche von neu nach alt durch und hört auf, sobald 15 verschiedene Markdown-Pfade da sind oder 80 Commit-Details gelesen wurden.

Je Pfad bleibt die neueste Fassung. Titel ist die erste Markdown-Überschrift, sonst der Dateiname. In der Mail stehen Titel, Pfad, kurzer Commit und Link. Entfernte Dateien, andere Endungen und Pfade außerhalb der beiden Ordner zählen nicht.

Linear (nur wenn `LINEAR_API_KEY` gesetzt ist): offene Issues im Team `ELD` mit Label `Owner-Entscheidung`. Fehlt der Schlüssel, entfällt der Block ohne Fehlermail. Ist der Schlüssel gesetzt und Linear antwortet nicht, wird das geloggt; gibt es zugleich Dateien, geht die Wochenliste trotzdem raus. Gibt es nichts zu melden, keine Mail.

Betreff: `[CTO] Technik-Entscheidungen der Woche`. Höchstens etwa 15 Punkte, Dateien zuerst.

## Tages-Signale

Suche über `GmailApp` im Postfach des Skripts. `SIGNAL_QUERY` ersetzt die vorgebaute Suche. Ohne `after:` oder `newer_than:` in der Property hängt das Skript `after:` an den Tag vor dem letzten Lauf. Danach zählt der genaue Zeitstempel der Mail.

Der letzte vollständig gelesene Zeitpunkt steht in `SIGNALE_ZULETZT`. Fehlt er, blickt der erste Lauf 36 Stunden zurück. Die Suche blättert und richtet sich nach der neuesten Mail eines Threads, nicht nach einer älteren Mail im selben Thread. Zieht die Seitengrenze vorher, merkt sich `SIGNALE_CURSOR`, wie weit der Lauf gekommen ist. Der nächste Lauf liest älter weiter und danach das, was seitdem neu war. `Run failed` ist in der Suche auf `main`/`master` eingegrenzt, Vercel auf Produktion ohne Preview.

Weg gefiltert: Erfolgsmails, Preview-Deployments, Pull-Request-Branches, CI auf anderen Branches als `master` oder `main`. Je Repo oder Projekt bleibt eine Zeile (die neueste). Security-Alerts ohne Branch im Betreff zählen, weil sie am Repo hängen und nicht an einem PR.

Betreff: `[CTO] Signale`. Jede Zeile hat einen Gmail-Link. Höchstens etwa 15 Punkte.

## Einrichten (einmalig, nach dem Merge)

Im Konto nimmsel23@gmail.com:

```bash
cd gas-cto-wache
npx @google/clasp login
npx @google/clasp create --type standalone --title "CTO-Wache" --rootDir .
git checkout -- appsscript.json
npx @google/clasp push
```

Die Script-ID aus `.clasp.json` danach per PR in `clasp-deploy.json` eintragen (Feld `scriptId`, Konto bleibt `nimmsel23`). Bis dahin pusht die Action nicht.

Script Properties, nur die Namen hier:

| Property | Pflicht | Inhalt |
|---|---|---|
| `DANIEL_EMAIL` | ja | einzige Empfängeradresse |
| `GITHUB_TOKEN` | ja für die Wochenliste | Fine-grained, nur lesen: Contents und Metadata auf `DECISIONS_REPO`. Für ein privates `nimmsel23/vos` ohne Token sieht das Skript nichts |
| `DRY_RUN` | nein | Standard ist der Testlauf. Erst `false` schaltet scharf |
| `DECISIONS_REPO` | nein | Standard `nimmsel23/vos` |
| `DECISIONS_BRANCH` | nein | Standard `main` |
| `LINEAR_API_KEY` | nein | persönlicher Key, nur lesen. Ohne ihn gibt es keinen Linear-Block |
| `LINEAR_TEAM_KEY` | nein | Standard `ELD` |
| `LINEAR_OWNER_LABEL` | nein | Standard `Owner-Entscheidung` |
| `SIGNAL_QUERY` | nein | ersetzt die Gmail-Suche. Leer = vorgebaute Suche |
| `CEO_POSTFACH` | nein | Standard `nimmsel23+ceo@gmail.com` |
| `SIGNALE_ZULETZT` | nein | setzt das Skript selbst: letzter vollständig gelesener Zeitpunkt |
| `SIGNALE_CURSOR`, `SIGNALE_ZIEL` | nein | setzt das Skript selbst, wenn ein Lauf das Fenster nicht zu Ende liest |

Ablauf:

1. `einrichtungPruefen` ausführen. Berechtigungen einmal bestätigen (Gmail lesen, Mail senden, externe Abfragen, Trigger). Das Log nennt fehlende Properties und ob GitHub, Linear und Gmail antworten. Es geht keine Mail raus.
2. `testlaufAlle` ausführen. Beide Läufe, Texte nur im Log.
3. `testMailAnDaniel`, wenn der Weg bis ins Postfach geprüft werden soll.
4. Passt das: `DRY_RUN` auf `false`, dann `triggerEinrichten`.

Abschalten: `triggerEntfernen`. Der entfernt nur die Handler dieses Projekts.

## Tests

```bash
node --test 'gas-cto-wache/tests/*.test.mjs'
```

Prüft Pfad- und Signalfilter, Dedupe, den 15er-Deckel, leere Läufe ohne Mail, Empfänger nur `DANIEL_EMAIL`, Trigger-Zeiten und dass Labels nicht angefasst werden.

## Dateien

| Datei | Inhalt |
|---|---|
| `Config.js` | Properties, Zeiten, Deckel |
| `Lib.js` | Filter, Dedupe, Mailtexte, in Node getestet |
| `Http.js` | Abfragen, Fehler ohne Schlüssel |
| `Notify.js` | Mail nur an Daniel, Fehlerpause, Tagesschutz |
| `Github.js` | Commits und Markdown, nur lesen |
| `Linear.js` | offene Owner-Entscheidungen, nur lesen |
| `Wochenliste.js` | Montag |
| `Signale.js` | Werktagsmorgen |
| `Setup.js` | `triggerEinrichten`, `einrichtungPruefen`, `testlaufAlle` |
