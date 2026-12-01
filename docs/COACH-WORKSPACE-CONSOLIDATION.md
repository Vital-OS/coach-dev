# Coach-Workspace: gemeinsame Quellen, getrennte Veröffentlichungen

Stand 2026-12-01. Owner-Klärung dieser Session: `coach-dev` ist Daniels
Entwicklungsworkspace als Coach für Coaching-Apps, gemeinsame Backends und
Arbeitswerkzeuge am Computer. Fitness, Fuel, Relax, 6Pack und Core Skills
gehören fachlich darunter. AlphaOS bleibt ein unabhängiges Projekt.

## Drei getrennte Ebenen

1. **Workspace/Verantwortung:** Coach umfasst Apps, Backend, Katalogwerkzeuge,
   Planung und Coaching-Arbeit. Fitness ist ein Teil dieses Workspace.
2. **Git-Quellen:** Heute mehrere Repos; Ziel sind weniger Quellen und keine
   Kopien gemeinsamer Fachlogik. Ein Ordner oder Deployment braucht kein Repo.
3. **Veröffentlichung:** Coach, Fitness, 6Pack, Core Skills, Fuel und Relax
   behalten eigene Einstiegspunkte, Hosting-Ziele, Builds und Freigaben.
   Gemeinsamer Quellcode erfordert keinen gemeinsamen Release-Zeitpunkt.

## Geprüfter Quellstand

| Bereich | Tatsächlicher Stand | Restarbeit |
| --- | --- | --- |
| Skills-Produktcode | `6pack-dev/skills/`; Root `CoreSkills.jsx` exportiert ihn. `skills-dev/CoreSkills.jsx` ist ein Kompatibilitätsexport. | Deploy-Zuständigkeit und alte Verbraucher abbauen. |
| Standalone-Builds | `6pack-dev`: `build` → `dist`, `build:skills` → `dist-skills`, `build:video-control` → `dist-video-control`. | Skills-Deploy fehlt noch als eigenständiger Workflow in diesem Repo. |
| Fitness-Integration | `fitness-dev/vite-miniapp-submodules.mjs` nimmt 6Pack und dessen `skills/` aus demselben Nachbar-Checkout. | Der Quellstand wird noch über ein zweites Repo bezogen. |
| Shell-Integration | `vitalos/prod/src/shell/CoreSkillsApp.jsx` importiert bereits beide Bereiche aus `6pack-app`. | Alte Skills-Gitlinks, Layout-Prüfungen und Seed-Pfade sind noch vorhanden. |
| Fitness-/Fuel-Python | `coach-dev/backend/fitness`, `coach-dev/backend/fuel`; `fitness` ist ein Symlink auf `backend/fitness`. | Keine Rückverlagerung nach `dev/backend` oder in App-Repos. |
| Node/Functions | Bereits unter `coach-dev/backend/node` und `backend/functions` eingecheckt. | Restrepo `dev/backend` fachlich abgleichen; kein pauschales Löschen. |
| Coach-API | `server.py` mountet Fitness und Fuel in-process; `coach-backends.json` ist leer. | Laufende Unit/Ports vor dem Cutover am Host verifizieren. |
| Relax | `src/relax_api.py` lädt die App im Coach-Prozess, aber noch aus `~/dev/relax-dev/server.py`. | Ausführung zusammengeführt, physischer Source-Umzug noch offen. |

Die GitHub-API bestätigt `fitness-dev`, `fuel-dev`, `relax-dev`, `6pack-dev`
und `skills-dev` bereits in **Vital-OS**. `nimmsel23/coach-dev` ist weiterhin
persönlich/public, `nimmsel23/backend` persönlich/private. Ein alter Remote-Name
oder eine GitHub-Weiterleitung ist kein Beleg für einen vollzogenen Transfer.

Beleg-Revisionen dieser Prüfung: Coach `5232abc9`, Skills `244558d3`,
Fitness vor Host-Anpassung `a3fd3560`, Shell-Pins: 6Pack `2c0d652a`,
Fitness `a3fd3560`, Skills `244558d3`.
Die Videokorrekturen entstanden anschließend auf 6Pack `252238ae`/`06915b97`
und Fitness `e818b0af`. Sie sind lokal committed, nicht veröffentlicht.

## Gemeinsame Medientechnik — erster Schritt umgesetzt

`6pack-dev` besitzt jetzt den gemeinsamen Datei-Cache, den React-Cache-Hook,
die Offline-Worker-Erweiterung und den Schnitt-Worker. Skills Classic/A/B/C
nutzen denselben Skills-Player. Video-Control nutzt denselben exakten Schnitt
für neue Uploads und nachträgliche Bearbeitung. Fitness emittiert den Worker
direkt aus dieser Quelle. Details: `6pack-dev/docs/VIDEO-OFFLINE.md`.

Ein späteres `packages/exercise-media` soll diese vorhandene Implementierung
aufnehmen, keine zweite entwickeln. Katalog-Zuordnung, Clip-Auswahl und
Autoplay/Opt-in bleiben Aufgaben der jeweiligen App. Eine gemeinsame
Player-Komponente kann diese Optionen erhalten. Skills-eigene Uploads setzen
weiterhin stabile Übungs-/Stufen-IDs voraus; ähnliche Namen sind keine Zuordnung.

Wichtig: Cache Storage und IndexedDB gehören einer Browser-Origin. Getrennte
Hosting-Domains teilen keine lokalen Bytes, auch wenn sie dieselbe Quelle bauen.
YouTube/Vimeo bleiben Online-Embeds. Firebase-Login, UID-Grenzen, Firestore-Pfade
und vorhandene IndexedDB-Namen bleiben beim Repo-Umzug erhalten.

## Umzugsreihenfolge — ein Paket nach dem anderen

### 1. Skills-Repo vollständig in 6Pack aufgehen lassen

Der Produktcode ist schon dort. Als Nächstes wird **der Release-Besitz** umgestellt:

- Separater Skills-Workflow im 6Pack-Repo: eigener Build, eigenes Hosting-Target
  `skills` → `vos-skills`, eigene Preview-Channels und eigene Live-Freigabe.
  6Pack behält `sixpack` → `vos-6pack`. Kein gemeinsamer `hosting`-Deploy ohne Target.
- `.firebaserc` um das Skills-Target ergänzen; vorhandenes
  `skills/firebase.json` auf seine relative Output-Auflösung prüfen.
- In VitalOS Katalog-Seeding von `skills-app/scripts/seed-skills-catalog.mjs`
  und `skills-app/public/skills-catalog.v1.json` auf `6pack-app/skills/...` ändern.
- `vos-release`, Workspace-Liste, `.gitmodules`, CI-Checkout/Layout-Checks,
  Hosting-Registry und alte Auth-Tests auf dieselbe Quelle umstellen.
- Erst nach grünem neuen Preview und Vergleich der ausgelieferten App den alten
  Skills-Deployment-Workflow deaktivieren. Pro Hosting-Ziel genau ein Writer.
- Erst danach `skills-app`-Gitlink entfernen. Altes Repo/Checkout erst nach
  Prüfung von Dirt, Branches, unpublizierten Commits und verbleibenden Verbrauchern
  stilllegen. Der lokale Portal-Edit bleibt erhalten.

Abnahme: Standalone Skills, 6Pack in Skills, Skills/6Pack in Fitness und Shell,
UID-Callbacks, Offline-Restart, Verlauf und jeweilige Preview/Live-URLs.

### 2. Gemeinsame Trainingsquelle in Fitness aufnehmen

Nach Schritt 1 den **einen** 6Pack/Skills-Quellbaum in Fitness importieren,
z. B. als `training/6pack/` mit Skills darunter. Historie gezielt übernehmen,
keinen zweiten gepflegten Source-Spiegel behalten. Aliase, Generatoren,
Tailwind-Scanning und Worker-Pfade gemeinsam auf lokale Imports umstellen.

Drei Builds und drei Release-Jobs bleiben erhalten: Fitness, 6Pack, Skills.
CI muss die Builds aus einem sauberen Checkout ohne Nachbar-Repos ausführen.
Erst danach den bisherigen 6Pack-Nachbar-Checkout aus den Verbrauchern lösen.
Damit entfallen zwei aktive Trainings-Dev-Repos gegenüber dem Ausgangspunkt.

### 3. Fitness unter den Coach-Workspace bringen

Coach ist bereits der fachliche Workspace. Für eine tatsächliche Reduktion der
Git-Repos wird der fertig konsolidierte Fitness-Quellbaum anschließend als
`apps/fitness/` in Coach aufgenommen. Bestehende Coach-Oberfläche und
`backend/` müssen dafür nicht gleichzeitig umbenannt werden.

```text
coach-dev/
  src/                         bestehende Coach-Oberfläche und Tools
  backend/{fitness,fuel,node,functions}/
  apps/fitness/
    training/6pack/             enthält auch Core Skills
  packages/exercise-media/      spätere Extraktion der vorhandenen Medienquelle
```

Das ist das Ziel für den Trainingsbereich; Fuel/Relax-Frontend-Umzüge sind
separate nachfolgende Pakete. Kein großes gleichzeitiges Verschieben aller Apps.
`npm` im Coach-Root und die App-Lockfiles zunächst erhalten; ein Paketmanager-
Wechsel ist keine Voraussetzung dieser Quellmigration.

### 4. Org-Zuordnung und Backend-Restbestände abschließen

Das kanonische `coach-dev` nach `Vital-OS/coach-dev` transferieren und danach
Remotes, Workflow-Checkouts, Submodule, App-/OIDC-Berechtigungen, Secrets und
Branch-Schutz prüfen. Bestehende Sichtbarkeit nicht nebenbei ändern.

Das alte private `backend` nicht allein wegen seines Namens als zweite aktive
Backend-SOT in die Org transferieren. Zuerst Reststände abgleichen. Eine
pfadnormalisierte Byte-Prüfung dieser Session ergab **143 gleiche, 39 abweichende
und 9 nicht unter dem erwarteten Coach-Pfad gefundene Dateien** aus 191
untersuchten Einträgen. Das ist kein semantischer Verlustnachweis: Fuel wurde
abgeflacht und Coach besitzt eigene Weiterentwicklungen. Insbesondere fehlen
unter der einfachen Zuordnung noch `functions/journal/voice-agent.js`,
`voice-gpt.md`, ein Fuel-Importhelfer sowie mehrere Prüfskripte/Tests.
Diese Unterschiede vor jeder Stilllegung fachlich auflösen. Das private
Restrepo nicht ungeprüft in das derzeit öffentliche Coach-Repo importieren.

Die KB `nimmsel23/fitness` ist ein Daten-Repo, kein zweiter Fitness-App-Code.
Ihre Org-Zuordnung kann separat folgen. Nutzerdaten und private Klientenablagen
bleiben außerhalb der App-Quellmigration.

## Unabhängige Deployments aus einem Repo

| Veröffentlichung | Build-Verzeichnis | Eigener Freigabeweg |
| --- | --- | --- |
| Coach | `dist-coach` | Coach-Hosting |
| Fitness | Fitness-Output | `hosting:client` |
| 6Pack | 6Pack-Output | `hosting:sixpack` |
| Core Skills | Skills-Output | `hosting:skills` |
| Domain-Functions | jeweilige Codebase | explizit gewählte Codebase |

Jeder Job hat sein eigenes Ziel, seine eigene Concurrency-Gruppe und einen
separaten Live-Schalter. App-Pfade lösen ihren Build aus; gemeinsame Medien-
und Vertragsänderungen prüfen alle betroffenen Apps. Ein immer laufender
abschließender Check aggregiert die Ergebnisse, damit Path-Filter keine
Required-Checks auslassen. Preview zuerst; Production-Freigaben werden nicht
umgangen. Ein Code-Commit kann alle Tests ausführen, ohne alle Sites zu deployen.

## Grenzen und nächste konkrete Arbeit

- Diese Session hat Mediencode und Fitness-Worker-Integration abgeschlossen;
  die großen Repo-Umzüge und Org-Transfers sind vorbereitet, nicht ausgeführt.
- Nächstes Paket ist Schritt 1: Skills-Deployment vollständig nach 6Pack.
- Kein Host-Service wurde neu gestartet. Der user-systemd-Bus war in dieser
  Sitzung nicht erreichbar; aktuelle Listener/Runtime-Pfade sind hier nicht
  als live verifiziert ausgewiesen.
- Bestehende Vendor-Parität in 6Pack ist separat rot (`sw-template.js`);
  vor einem Release beheben, ohne fremde Vendor-Änderungen zu überschreiben.
