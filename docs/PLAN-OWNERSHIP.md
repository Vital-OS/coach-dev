# Plan-Quelle und Coach-Einbindung

Stand: 2026-12-02.

- `~/plan-dev` besitzt Trainingsplan-/Programmeditor, Planlogik und die
  Produkt-Training-Apps unter `training/6pack/` (6Pack + Skills). Änderungen
  daran werden dort implementiert; Fitness pflegt keinen zweiten Editor und
  keine Training-Kopie.
- Coach nutzt diesen Code über sein gepinntes Submodul `modules/plan` (inkl.
  `training/` nach Pin-Bump). Geprüfte Plan-Commits bewusst übernehmen; Rollen
  und Klientenwahl bleiben Coach-Aufgaben. 6Pack/Skills-UI in Coach ist ein
  Folgeschritt — der Pin liefert zunächst nur den Tree.
- Fitness ist ein separater Verbraucher. `vite-miniapp-submodules.mjs` sucht
  benachbarte `plan-app`-/`plan-dev`-Checkouts und löst Training über
  `plan-*/training/6pack` auf. Kein Fitness-Gitlink für Plan.
- Ein Coach-Pointer-Bump aktualisiert Fitness, die eigenständige Plan-Website
  und den VitalOS-Shell-Pointer nicht. Für Builds/Übernahmen immer den tatsächlich
  aufgelösten Plan-Checkout und dessen Commit prüfen.
- Klientenpläne bleiben unter `fitness/{uid}/macrocycles`, Workout-Vorlagen unter
  `routines` mit Übungs-Subcollections, Trainingslogs unter `workouts`. Entwurf,
  veröffentlichter Snapshot und absolvierte Trainings bleiben getrennt.

Details: `plan-dev/docs/PLAN-COACH-INTEGRATION.md` und
`coach-dev/docs/COACH-PLAN-WORKFLOW.md`. Dieser Dokumentationsstand ändert keine
Fitness-Integration, Daten, Gitlinks oder Deployments.

## Planbezogenes Feedback (2026-11-01)

Die über den Mini-App-Resolver eingebundene PlanCard zeigt in Cloud-Modi den gemeinsamen PlanFeedback-Bereich aus Plan. Klient bestätigt explizit den Empfang und gibt Rückmeldung zur angezeigten freigegebenen Version; Coach antwortet am selben Plan. Es entsteht keine zusätzliche Fitness-Kopie. `planResponses/{uid}/plans/{id}/versions/vN` ist unabhängig von Katalog-Inbox und freiem Chat; die neuen zentralen Regeln müssen vor Veröffentlichung freigegeben sein. Bedienung, Daten und aktuelle Grenzen: `../plan-dev/docs/PLAN-FEEDBACK.md`. Noch kein Deployment.
