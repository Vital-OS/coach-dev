# Spec: Programmverwaltung at scale (Issue #203)

Stand 2026-12-12. PR-Draft-Regel (#188): reine Spezifikation, kein Feature-Code.
Benchmark-Referenz: Hevy Coach Workout Builder + Training Plan Builder (Epic #198)
— nur Feature-Referenz, Design bleibt VitalOS-Standard.

## 1. Ziel (Gap aus #203)

1. **Programm-Bibliothek**: eigene Workouts/Pläne einmal bauen, wiederverwenden,
   Vorlagen aus Sessions übernehmen (ELD-263 Punkt 4).
2. **Multi-Assign**: ein Plan an mehrere Klienten gleichzeitig, mit
   klientenspezifischen Anpassungen (Startwoche, ausgeschlossene Übungen).
3. **Wochenplanung V2**: sichtbare Beziehung Vorbereitung↔Hauptübung bleibt in
   der Wochenplanung erhalten (PLAN-TRAINING-CREATOR-UX V2, #189).

## 2. Ist-Stand

- Plan-Editor: gepinntes Submodul `modules/plan` (plan-dev bleibt Editor-Owner —
  kein zweiter Editor in coach-dev). `trainingProgramStore.js` re-exportiert
  `@plan/views/Plan/lib/programStore.js`.
- Zuweisung: `AssignPlan.jsx` (pro Klient, Detail-Tab `plan`),
  `assignedPlans.js`: `assignPlanToClient(coachUid, clientUid, plan)`,
  `getCoachAssignedPlans`, Plan-Zustellung #168.
- Wochenplan/Editor-UX: `modules/plan/docs/PLAN-TRAINING-CREATOR-UX.md` (+V2).

## 3. Soll-Design

### 3.1 Programm-Bibliothek (Coach-eigene Vorlagen)

- Neuer Bereich im Katalog-Tab oder eigener Sub-Tab „Bibliothek“: Liste aller
  coach-eigenen Programme mit Suche, Duplizieren, Bearbeiten (öffnet plan-Editor),
  Löschen.
- Datenhaltung: Firestore-Collection `coachTemplates` (coach-only write via
  Rules, Rollout über VitalOS #180) ODER bestehende Plan-Ablage — Entscheidung in
  der Implementierung, Spec bleibt neutral: Bibliothek = benannte, wiederverwendbare
  Plan-Dokumente des Coaches.
- Session → Vorlage: aus einer abgeschlossenen Session ein Template erzeugen
  (bestehende Slot-/Template-Mechanik aus fitness-dev wiederverwenden, kein neuer Editor).

### 3.2 Multi-Assign

- In der Bibliothek: „An Klienten zuweisen“ → Mehrfachauswahl (Checkbox-Liste
  aller Klienten mit Status „Klient“), optional pro Klient: Startwoche / Notiz.
- Umsetzung: für jeden ausgewählten Klienten `assignPlanToClient(coachUid, uid, plan)`
  mit individueller `assignedAt`/Override — kein gemeinsames Dokument, das geteilt wird.
- UI-Feedback: Zusammenfassung „Plan X an N Klienten zugewiesen“, Undo innerhalb
  von 10 s (löscht die neuen Zuweisungen wieder).

### 3.3 Wochenplanung V2

- Im plan-Editor (Owner plan-dev): Vorbereitung↔Hauptübung-Beziehung in der
  Wochenansicht sichtbar (bestehendes V2-Doc, #189). Coach konsumiert nur.
- Coach-seitig: Wochenübersicht im Klienten-Detail (trainingplan-Tab) zeigt die
  Wochenstruktur inkl. Beziehungs-Markierung.

## 4. Produktgrenzen (verbindlich, #186/#198)

- plan-dev bleibt Editor-Owner; Coach baut ein, editiert nicht.
- Keine Hevy-Integration; Session bleibt retrospektives Journal.
- Klientendaten bleiben privat (Rules/RLS, #180 via VitalOS).

## 5. Umsetzungsschritte (nach Freigabe)

1. Datenmodell Bibliothek klären (coachTemplates vs. bestehende Ablage) + Rules-Partrag
2. Bibliothek-UI (Liste/Suche/Duplizieren) im Coach-Portal
3. Multi-Assign-Dialog + Batch-Zuweisung + Undo
4. Session→Vorlage-Flow
5. Tests: Store-Funktionen als reine Funktionen (node --test), UI-Browser-Test

## 6. Akzeptanz (aus #203)

- Bibliothek mit wiederverwendbaren Programmen
- Multi-Assign an mehrere Klienten inkl. Individualisierung
- PR-Draft-Regel eingehalten; plan-dev-Ownership gewahrt

## Referenzen

- Issue #203, Epic #198, Benchmark #186 / ELD-263, Gap-Matrix Draft-PR #210
- modules/plan/docs/PLAN-TRAINING-CREATOR-UX.md (+V2), #188, #189, #168
- Code: AssignPlan.jsx, ClientTrainingPlans.jsx, trainingProgramStore.js,
  lib/db/firestore/assignedPlans.js

## 7. Umsetzung (coach-dev, #203)

Datenhaltung entschieden: bestehende Plan-Ablage — `fitness/<coachUid>/coachTrainingPrograms`
(plan-dev-Store, `programStore.js` im gepinnten Submodul). Coach baut keine zweite Ablage.

- Neuer Sub-Tab **„Bibliothek“** (`#/library`): Programm-Liste mit Suche, Duplizieren
  (Kopie als Entwurf, headVersion 0), Löschen (inkl. versions-Subcollection).
- **Multi-Assign**: Dialog mit Checkbox-Klientenliste (Status „Klient“), optional pro
  Klient Startwoche (Rückdatierung von `createdAt`) und Notiz (`assignNote`).
  Batch über `assignCoachProgram` je Klient, Undo innerhalb von 10 s entfernt die
  erzeugten Makrozyklen samt angelegter Klienten-Routinen.
- **Session → Vorlage**: Workout-Vorlagen-Sektion (Routines des Coaches) mit
  „Aus Session erstellen“ (letzte 30 Tage, Satzvorgaben aus den geloggten Sätzen).
- Reine Logik in `app/src/views/Coach/programLibrary.js` (node --test),
  Firestore-Compose in `app/src/lib/db/firestore/coachPrograms.js`.
- plan-dev bleibt Editor-Owner; Wochenplanung V2 (#189) wird nur konsumiert.
