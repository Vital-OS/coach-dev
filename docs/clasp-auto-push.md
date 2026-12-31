# Automatischer Clasp-Push

Liegt Apps-Script-Code auf `master` (alles unter `gas-*`), schiebt die Action
[`.github/workflows/clasp-push.yml`](../.github/workflows/clasp-push.yml) nur den
geänderten Ordner mit `npx @google/clasp@latest push --force`.

Geschoben wird nur der Code. Die Action macht kein `clasp deploy`, legt keine
Script Properties an, richtet keine Trigger ein, ändert `DRY_RUN` und `MODE`
nicht und ruft kein `clasp create` auf. Fehlt die Script-ID oder das Secret,
steht in der Job-Zusammenfassung **nicht eingerichtet**. Der Lauf bleibt grün.

## Was schon da war

In `.github/workflows` gibt es keinen älteren Clasp-Lauf und kein Actions-Secret
dafür (gesucht in coach-dev und den anderen Vital-OS-Repos, die dieser Checkout
lesen kann). Automatisch lief bisher nur der lokale Git-Hook
[`.githooks/pre-push`](../.githooks/pre-push): beim Push auf `dev`, nur für
`gas-coach-summary`, mit dem `~/.clasprc.json` auf dem Laptop, und danach
`clasp deploy`. Daran hängt kein Secret-Name. Der Hook bleibt für alte
`dev`-Pushes. Trunk ist `master`; dort übernimmt diese Action, und sie deployed
nicht.

Deshalb zwei neue Secrets, eines pro Google-Konto:

| Konto | Ordner | Secret |
| --- | --- | --- |
| nimmsel23@gmail.com | `gas-buero`, `gas-klienten-wache`, `gas-coach-summary`, `gas-ceo-wache`, `gas-pr-wache`, `gas-cto-wache` | `CLASPRC_NIMMSEL23` |
| nimmdaniel@gmail.com | `gas-gutschein` | `CLASPRC_NIMMDANIEL` |

`gas-coach-summary` nennt im Repo kein Google-Konto. Der Hook hat das Konto
benutzt, mit dem auf dem Laptop zuletzt `clasp login` lief. Im Manifest steht
`nimmsel23`, weil das das Coach-Konto zum Firebase-Projekt fitness-aos ist.
Liegt das Skript unter nimmdaniel, in `gas-coach-summary/clasp-deploy.json` das
Feld `account` auf `nimmdaniel` stellen, bevor das Secret da ist. Sonst wird der
Push abgelehnt und der Lauf rot.

## Einmalig

### 1. Apps Script API

Für **jedes** der beiden Google-Konten:
[script.google.com/home/usersettings](https://script.google.com/home/usersettings)
öffnen und die Google Apps Script API einschalten. Ohne das lehnt clasp den
Push ab.

### 2. Secrets

Pro Konto, nacheinander (die Datei `~/.clasprc.json` enthält danach nur das
Konto, mit dem du dich zuletzt angemeldet hast):

```bash
npx @google/clasp login
```

Den **gesamten** Inhalt von `~/.clasprc.json` kopieren. Nicht ins Repo, nicht
in einen Chat, nicht in ein Issue.

GitHub → dieses Repo → Settings → Secrets and variables → Actions → New
repository secret:

1. Mit nimmsel23@gmail.com anmelden, Datei kopieren, Secret `CLASPRC_NIMMSEL23`.
2. Danach mit nimmdaniel@gmail.com anmelden, Datei kopieren, Secret `CLASPRC_NIMMDANIEL`.

Die Action schreibt das Secret in der Job-Umgebung nach `~/.clasprc.json` und
gibt es nicht aus.

### 3. Script-ID pro Ordner

Einmalig das Apps-Script-Projekt anlegen, falls es das noch nicht gibt
(im jeweiligen Ordner, mit dem passenden Konto aus `clasp login`):

```bash
npx @google/clasp create --type standalone --rootDir .
```

Oder die ID aus der Editor-URL
(`https://script.google.com/d/<SCRIPT_ID>/edit`) oder aus den
Projekteinstellungen nehmen. Die ID ist kein Geheimnis.

Eintragen in `gas-<name>/clasp-deploy.json` und per PR nach `master` mergen:

```json
{
  "account": "nimmsel23",
  "scriptId": "<SCRIPT_ID>"
}
```

`account` ist `nimmsel23` oder `nimmdaniel`. Solange `scriptId` leer ist, bleibt
der Ordner aus dem Push draußen.

Schon eingetragen, aus `.clasp.json` bzw. `.clasp.json.example`:

| Ordner | Konto | scriptId |
| --- | --- | --- |
| `gas-buero` | nimmsel23 | `1CCkg4JL-bTZzHSiryn8NqjHRcIgvW9x50jsNV4hHhIRNVC0tRBQvXN6S` |
| `gas-klienten-wache` | nimmsel23 | `1DnDGa8ABxMNd9TlAnC8iipt7GmTSON8guUfw-9e11zQ_66c14I8dUUVD` |
| `gas-coach-summary` | nimmsel23 (siehe oben) | `1gl4FJNlOQbfndUB2CaYr-96UbeJrMiJqZ8BrNIk2ZBytwKoe84aCNorG` |
| `gas-gutschein` | nimmdaniel | `1yNEq0V-07kYr34LhdekMY-nRtfVIjipKQ3S33dcso4gw2H8lIIxBDA5U` |
| `gas-ceo-wache` | nimmsel23 | `1X_7R3QNLTnsl-YwQt0HhHrD5HUBGvemwCVIkLj9yUPtTQilg_nFNu5Lk` |
| `gas-pr-wache` | nimmsel23 | `1yhK5O25QcuIvA5HsQmuHlyJaxiKE_kZvZfUhshAHqhz6fM3GdgULfYgm` |
| `gas-cto-wache` | nimmsel23 | Platzhalter `HIER_DIE_SCRIPT_ID_EINTRAGEN`, nach dem Anlegen des Projekts per PR eintragen |

Neue Ordner brauchen dieselbe Datei (`gas-cto-wache` hat sie schon, die Script-ID folgt in einem eigenen PR).
Ohne sie gilt der Ordner als nicht eingerichtet.

## Danach

Ein Merge auf `master`, der Dateien unter `gas-<name>/` ändert, pusht nur diese
Ordner. Von Hand: Actions → Clasp push → Run workflow → Ordnername oder `all`.

Die Job-Zusammenfassung ist eine Tabelle: Ordner, Konto, Ergebnis
(`gepusht`, `nicht eingerichtet` oder `fehlgeschlagen`). Pro Ordner läuft ein
eigener Job, damit sich zwei Pushes desselben Ordners nicht überholen.

Vor dem Push schreibt die Action eine `.clasp.json` mit `scriptId` und
`rootDir` `.`. Felder, die schon in `.clasp.json` oder `.clasp.json.example`
stehen (`filePushOrder`, Dateiendungen), bleiben erhalten.
`clasp-deploy.json` steht in `.claspignore` und geht nicht mit ins Projekt.

## GCP-Projekt je Skript (Stand 2026-12-31)

| Skript | GCP-Projekt | Projektnummer |
| --- | --- | --- |
| `gas-klienten-wache` | vitalos-prod | `149035799731` |
| `gas-coach-summary` | fitness-aos | `842575255284` |
| `gas-training-wache` | fitness-aos | `842575255284` |

## Repos (seit 2026-12-31)

Alle `gas-*` sind eigene Repos unter `nimmsel23` und hier als Submodule eingebunden.
Der Clasp-Push dieses Workflows greift für Submodule nicht (der Checkout zieht sie nicht).
Bis jedes Repo einen eigenen Push-Workflow hat: im Submodul `clasp push`.
