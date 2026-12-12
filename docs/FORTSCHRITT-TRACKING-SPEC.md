# Spec: Fortschritts-Tracking im Coach (Issue #204)

Status: Draft (PR-Draft-Regel #188) · Epic #198 (OSS Hevy-Coach-Ersatz)

## Ziel
Der Coach sieht auf der Klientenübersicht (`#/clients/<uid>/overview`) auf einen
Blick, wie konsequent ein Klient trainiert — ohne den Verlauf-Tab zu öffnen.

## Datenquellen (lesend, keine neuen Collections)
| Quelle | Pfad | Inhalt |
|---|---|---|
| Sessions | `fitness/<uid>/sessions` | `date`, `exercises[]` (`done`, `setsArray`, `sets/reps/weight`), `sessionMode` |
| Pläne | `fitness/<uid>/macrocycles/<id>` | `routines[]` (`label`, `weekdays[]`, `exercises[]`), `totalWeeks`, `createdAt`, `status`, `published` |
| Plan-Completions | `fitness/<uid>/macrocycles/<id>/completions/*` | `routineId`, `completedAt` |
| Body-Metriken | `fitness/<uid>/body/<date>` | `weight_kg`, `bmi`, `body_fat_pct`, `resting_hr` |

## Bausteine
1. **Trainings-Heatmap** (12 Wochen, Mo–So-Spalten à la GitHub): pro Tag Anzahl
   Sessions mit Trainingssignal, Level 0–3.
2. **Wochen-Adhärenz**: letzte 4 ISO-Wochen — geplante Tage/Woche aus dem aktiven
   Macrocycle (`Σ weekdays` der Routines, Fallback `routineCount`) vs. tatsächliche
   Trainingstage → Prozent.
3. **Streak**: aufeinanderfolgende Trainingstage, endet heute oder gestern.
4. **Plan/Ist**: aktiver Macrocycle — Woche x/y, abgeschlossene Einheiten
   (Completions) vs. Routines, Fortschrittsbalken.
5. **Body-Metriken**: letzter Eintrag (Gewicht/BMI/Körperfett), Delta über das
   90-Tage-Fenster, Trend.

## Dateien
- `app/src/views/Coach/progressTracking.js` — reine Logik, keine Firebase-Imports
  (node --test-fähig wie `dashboardFeed.js`).
- `app/src/lib/db/firestore/progress.js` — client-scoped Reads
  (`getClientSessionsRange`, `getClientBodyEntries`), Export über `index.firestore.js`.
- `app/src/views/Coach/ClientProgress.jsx` — UI-Sektion, eingebettet in
  `ClientOverview.jsx`.
- `app/src/views/Coach/progressTracking.test.mjs` — Unit-Tests.

## Abgrenzung (Produktgrenzen #186)
Nur retrospektive Auswertung bestehender Logs. Kein Live-Set-Tracking, keine
Leaderboards, kein Social — Session bleibt Retrospektiv-Journal.
