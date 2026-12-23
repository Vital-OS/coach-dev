# Klientenkreislauf und Firebase-Datenfluss

Stand 2026-12-24. Kurzdoku zu den GitHub-Issues #40 (Klientenkreislauf), #43 (Flächen zu einem Arbeitsweg) und #42 (Firebase-Datenfluss). Sie beantwortet die Fragen der Issues nur mit dem, was im Code oder in der Umgebung belegt ist. Wo etwas nicht geprüft wurde, steht es dabei. Neue Flächen oder Parallelwelten entstehen hier nicht.

## Grundregel: CRM und Coach-API sind getrennt

Die Klienten-Stammdaten (CRM: `client.json`, Kontakt, Telefon, WhatsApp-JID, Firebase-UID, `KLIENT.md`) liegen im isolierten Klienten-Workspace `~/.local/Klienten/<slug>/`. Sie werden **nicht** über die coach-api ausgeliefert. Der Router `/api/stammdaten` ist entfernt (Commit `4bd5d37ac`, 2026-12-24). Verwaltet werden sie über `praxis` (`~/.dotfiles/bin/praxis`, Doku `~/.dotfiles/docs/PRAXIS.md`) und den MCP `klienten`. Beides arbeitet direkt auf dem Ordner.

## Wo steht was (Fragen aus #40 und #43)

| Frage | Fläche | Beleg |
| --- | --- | --- |
| Wo wähle und bearbeite ich den Klienten? | Klientenschmiede / ClientForge, Praxisansicht (#80) in der Coach-Oberfläche; lokal `praxis client …` | #43 listet die Flächen; die Oberflächen selbst nicht geprüft |
| Stammdaten, Kontakt | `~/.local/Klienten/<slug>/client.json`, Einstellungen in `client.env` | geprüft |
| Lage und Handlungsbedarf pro Klient | `praxis briefing <slug>`, `praxis overdue` (inkl. Aufgaben aus der Task-DB `tw-data/` pro Klient) | geprüft |
| Wo steht der verbindliche Plan? | lokale Planung in der coach-api (`coach_local_plans.py`) | nur aus dem Code gelesen, nicht im Betrieb geprüft |
| Wo ist die Durchführung sichtbar? | lokaler Fitness-Mirror (`~/.aos/users/<uid>/fitness`), daraus rechnet `coach_pulse.py` Rhythmus und Pause; im Workspace zusätzlich `sessions/` | Code gelesen |
| Wo entsteht der nächste Entwurf? | `coach_triggers.py`: Regeln erzeugen einen `draft_checkin_reminder` in der HITL-Queue (Arbeitsbereich `coo`) | laut #46 und Code, Timer-Aktivierung laut #46 Sache des Owners |
| Wo erfolgt die Freigabe? | HITL-Queue (`pending_approval`) im COO-Arbeitsplatz | laut Code von `coach_pulse` (Queue-Stand) |
| Wo liegt das dauerhafte Ergebnis? | **nicht belegt.** `ANTWORTEN.md` hält letzte Entscheide (liest `coach_pulse`), `KLIENT.md` die Notizen zum Klienten. Eine einzige Ablage dafür gibt es nicht | offen |

## Doppelter Zustand: der Klientenstatus

Derselbe Status steht an mehreren Stellen und kann auseinanderlaufen:

| Ort | Wer schreibt | Beleg |
| --- | --- | --- |
| `client.json` (`status`, `role`) | `praxis`, `clientctl` | geprüft |
| `clients.db` (SQLite, `~/.local/share/praxis/`) | `praxis client db-sync` | geprüft; am 2026-12-23 fehlten dort noch `felix-schmidt` und `jakob-stadler`, `db-sync` hat sie ergänzt |
| coach-api `/api/clients` (Kennung, Name, Status, Rolle) | liest die Ablage | geprüft (nur Schlüssel, ohne Kontaktdaten) |
| Firestore `fitness/{uid}/profile/metadata.clientStatus` | Coach-App | `coach_auth_role.py` nutzt es als Fallback, wenn keine lokale Ablage da ist (Cloud Run) |
| EspoCRM `cCStatus` | manuell | laut `~/espocrm-local/` und `CRM.md`; Anbindung offen, EspoCRM lief am 2026-12-24 nicht |

Führend ist `client.json`. `clients.db` ist ein Spiegel für `praxis`. Welche der anderen Stellen führend sein soll, ist nicht entschieden.

## Firebase-Datenfluss (Fragen aus #42)

- **Was wird gezogen:** Nutzerdaten Firestore ↔ `~/.aos/users/<uid>/fitness`, nur mit `FITNESS_SYNC_OWNER=1` (`server.py`, gesetzt in `systemd/coach-api.service`). Die coach-api ist der einzige Sync (siehe `docs/COACH-SERVER.md`).
- **Auslöser:** Server-Sync, `fitness sync` und `/firestore/pull-workout-logs`. Das genaue Intervall habe ich nicht geprüft.
- **Rechte:** Google-Anwendungsstandardanmeldung (ADC). Auf dem Laptop ist das Dienstkonto `firebase-adminsdk-fbsvc@daniel-vitaltrainer.iam.gserviceaccount.com` das aktive `gcloud`-Konto.
- **Nicht dupliziert:** `coach_pulse.py` liest nur den lokalen Mirror und holt nichts neu aus der App-Datenbank. Mit `--write` schreibt es den Stand nach Firestore (`dashboards`, `pulse/current`).
- **Fehler und Lücken sichtbar machen:** das ist die offene Lücke. `GET /health` zeigt `fitness_frontend_api` heute als `unavailable`, ohne dass ein Verbraucher davon erfährt. Am 2026-12-23 lieferte die Task-API für alle Klienten 503, weil das laufende coach-api eine veraltete Dateistruktur geladen hatte. Das fiel nur durch Nachfragen auf.
- **Cloud Run:** Im Projekt `fitness-aos` läuft eine `coach-api` (`europe-west4`, Zugriff `all`). Es fehlt dort der Klienten-Ordner, daher greift die Identity Bridge (`POST /api/auth/role`) auf den Fallback `clientStatus` zurück. Der Stand des Images entspricht `9dd2548da`, also vor den Commits vom 2026-12-23/24.

## Nicht belegt, offen

- Eine einzige Ablage für das dauerhafte Ergebnis eines Klienten.
- Welche Statusquelle führend ist (siehe oben).
- Sichtbare Fehler für fehlende oder veraltete Quellen im Pull (Ziel von #42).
- EspoCRM als Weg zu kalenda (`termin.vitalos.at`): EspoCRM läuft nicht, und ob die Produktion die Anbindung kennt, ist nicht geprüft.
- Was `#90` (Praxis, „nächster Betreuungsschritt") und der Pilot THE FIRE (PR #103, Tickets #97–#102) schon abdecken, ist hier nicht abgeglichen.
