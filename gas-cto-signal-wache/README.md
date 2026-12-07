# CTO-Signal-Wache (Google Apps Script)

Verarbeitet die `[CTO-SIGNAL]`-Mails des Zapier-Wächters (CI-Sweep stündlich, Dependabot-Digest dienstags) zu einer arbeitbaren Queue: **pro Repo + Kategorie genau ein offenes GitHub-Issue**, Wiederholungen werden als Kommentar angehängt. Der CTO arbeitet die Issues ab, statt Mails zu lesen.

- **Dedupe**: offenes Issue mit Label `cto-signal` und passendem Titel → Kommentar statt Neuanlage. Geschlossen + erneut rot = neues Issue.
- **PR-Meldungen erzeugen keine Issues** (PRs sind selbst bereits GitHub-Objekte), sie werden nur vermerkt.
- **Telegram nur bei Owner-Gate**: CI rot auf `master`/`main` (= Produktion). Routine-CI-Rot bleibt Issue-Sache.
- **`DRY_RUN` ist standardmäßig an**: Testlauf schreibt nichts, meldet per Mail an `DANIEL_EMAIL`, was passiert wäre.
- Mails bekommen nach Verarbeitung das Label `cto/signal-verarbeitet`; die Such-Query übersieht nichts, Wiederholungen sind harmlos.

> **Live seit 2026-12-07** (Account nimmsel23@gmail.com): https://script.google.com/d/1ay9iyfAoBT0jvk0oK8d-pMgT0J1eYQVSzhPT0QH7SuX8jBje9nWwugx9/edit — Script-ID `1ay9iyfAoBT0jvk0oK8d-pMgT0J1eYQVSzhPT0QH7SuX8jBje9nWwugx9`

## Routinen

| Ablauf | Wann | Funktion |
|---|---|---|
| Signal-Verarbeitung | alle 10 Minuten (Zeit-Trigger) | `runSignalWache` |

## Einrichten (ca. 10 Minuten)

1. `npx @google/clasp login`, dann im Ordner: `npx @google/clasp create --type standalone --title "CTO-Signal-Wache" --rootDir .`, `.clasp.json.example` als Vorlage, `npx @google/clasp push` (Manifest nicht überschreiben lassen).
2. Script Properties (Projekteinstellungen):

   | Property | Pflicht | Wert |
   |---|---|---|
   | `DANIEL_EMAIL` | ja | Daniels Adresse (Testlauf-Berichte) |
   | `GITHUB_TOKEN` | ja | GitHub-PAT mit `repo`-Scope (Issues in den Vital-OS-Repos anlegen) |
   | `TELEGRAM_BOT_TOKEN` | nein | für Produktions-Alarme (Fire Map Bot) |
   | `TELEGRAM_CHAT_ID` | nein | Daniels Telegram-Chat |
   | `DRY_RUN` | nein | Standard = Testlauf; erst `false` schaltet scharf |

3. `einrichtungPruefen` ausführen (Consent einmalig bestätigen, Bericht kommt per Mail).
4. Testlauf mit `runSignalWache` ansehen (Mail an Daniel). Passt alles: `DRY_RUN` auf `false`, dann `triggerEinrichten`.

## Tests

`node --test tests/` — Parser-Tests mit echten Mail-Formaten des Zapier-Wächters.

## Dateien

- `SignalWache.js` – Hauptablauf (Mails → Issues/Kommentare, Telegram-Gate)
- `Parser.js` – Mail-Zerlegung (rein, testbar)
- `Github.js` – REST: Issues anlegen/kommentieren, Label sicherstellen, 404/403-Fallback auf `nimmsel23/vos`
- `Notify.js`, `Setup.js`, `Triggers.js`, `Config.js`, `Basis.js`
