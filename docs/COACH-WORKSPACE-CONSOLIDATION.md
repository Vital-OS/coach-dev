# Coach-Workspace: gemeinsame Quellen, getrennte Veröffentlichungen

Stand 2026-12-01. Coach ist Daniels Entwicklungsworkspace als Coach für Apps,
gemeinsame Backends und Arbeitswerkzeuge. AlphaOS bleibt unabhängig.

## Erreicht und veröffentlicht

- `Vital-OS/coach-dev` ist übertragen; lokaler Origin zeigt auf die Organisation.
  Coach behält `dev`; aktive App-Checkouts verwenden `master`.
- 6Pack und Core Skills sind mit vollständiger Git-Historie als normale Dateien
  unter `fitness-dev/training/6pack/` zusammengeführt. Skills liegt darin unter `skills/`.
- Fitness, 6Pack und Core Skills bauen aus dieser Quelle und veröffentlichen
  unabhängig auf ihren bisherigen Firebase-Sites. Erfolgreiche Actions:
  Fitness 46656177985, 6Pack 46656177988, Skills 46656178014.
  Der korrigierte Fitness-Check 46658617040 ist grün.
- Die alten Skills- und 6Pack-Hosting-Workflows sind deaktiviert. Alte Checkouts
  bleiben zur Sicherung von Entwürfen erhalten; sie sind keine zweite gepflegte Quelle.
- Gemeinsamer Video-Cache und exakter physischer Schnitt sind veröffentlicht.
  Chromium prüft Cache-Wiedergabe offline sowie tatsächliche Entfernung der Frames.
  Reales iPhone und angemeldete Cloud-Ersetzung bleiben praktisch abzunehmen.
- `coach workspace` zeigt die tatsächlichen Quellen, Branches und Remotes.

## Workspace und Git-Repo

Fitness ist fachlich Teil des Coach-Workspace. Die konkrete Repo-Zusammenführung
umfasst bisher Skills und 6Pack in Fitness. Fitness wurde nicht zusätzlich als
weiterer Subtree in Coach kopiert: dadurch entstünde ohne weiteren Cutover erneut
mehrere gepflegte Quellen. `coach-workspace.json` benennt die vorhandenen Owner.
Eigenständige Deployments benötigen kein eigenes Git-Repo.

## Backend: was noch offen ist

Fitness/Fuel-Python, Node und Functions liegen bereits unter `coach-dev/backend/`.
`server.py` mountet Fitness und Fuel in-process; `coach-backends.json` ist leer.
Relax läuft ebenfalls im Prozess, sein Loader liest aber noch `relax-dev/server.py`.
Das private Alt-Repo `nimmsel23/backend` enthält abweichende Dateien. Es darf erst
nach fachlichem Abgleich und Prüfung privater Inhalte stillgelegt werden.
Kein ungeprüfter Import privater Dateien in das öffentliche Coach-Repo.
Keine Dienste wurden für diese Arbeiten neu gestartet.

## Verbleibende Schritte

1. Shell-Cutover ist live: `Vital-OS/vitalos` Commit `7eb8115`, erfolgreicher
   Deploy 46663693689. Alte Gitlinks erst nach vollständiger Verbraucherprüfung entfernen.
2. Erhaltene Kalender-/Video-Control-Entwürfe aus dem alten 6Pack-Checkout gezielt
   in die neue Quelle übernehmen und separat prüfen.
3. Vercel-Previews mit bewusst gewählter Datenumgebung einrichten. Firebase bleibt
   Stable-Prod. Hosting allein trennt keine Daten und Browser-Origins teilen keinen Cache.
4. Relax-Quellbesitz und privates Backend-Restrepo separat abschließen.

Siehe [Plattform-Rollen](PLATFORM-ROLES.md) und
[Fitness-Zusammenführung](../../fitness-dev/docs/CORE-APPS-CONSOLIDATION.md).
