# Hevy Coach Gap-Matrix: Referenz-Features vs. coach-dev Ist-Stand

Stand 2026-12-12. Spezifikation für Epic #198 (coach-dev als Open-Source
Hevy-Coach-Ersatz). PR-Draft-Regel (#188): Dieses Dokument ist reine
Spezifikation/Doku — kein Feature-Code. Umsetzung folgt in eigenen PRs.

Benchmark-Rahmen verbindlich aus Epic #186 / Linear ELD-263: **Hevy Coach
dient ausschließlich als Referenz** für Klientenübersicht, Programmverwaltung,
Fortschritt und Kommunikation. Keine Hevy-Nutzung, keine Datenmigration,
keine Hevy-Integration.

## 1. Referenz-Features (hevycoach.com, Stand Dez 2026)

| # | Hevy-Coach-Feature | Kurzbeschreibung |
|---|--------------------|------------------|
| H1 | Dashboard | Coach-Übersicht: alle Klienten, neueste Aktivitäten auf einen Blick |
| H2 | Client Management | Klientenliste mit Aktivität, Programm-Zuweisung, Fortschritts-Monitoring |
| H3 | Workout Builder | Routine-Builder: Sätze, Satztypen, Wdh./Last/RPE/Pausen, Notizen, Drag-and-drop-Reihenfolge |
| H4 | Training Plan Builder | Wochenpläne (bis 52 Wochen), Programm-Bibliothek, at scale an Klienten zuweisen |
| H5 | Progress Tracking | Exercise-Performance, Adhärenz, Body Metrics, Rekorde, Kalender, Analytics |
| H6 | Client Chat | Alle Chats an einem Ort, Instant Notifications, Chat on the go |
| H7 | Exercise Library | 400+ Übungen mit Demo-Videos, Suche/Filter, eigene Custom Exercises |
| H8 | Coaching Teams | Mehrere Coaches, Rollen, geteilte Exercise-/Programm-Library |
| H9 | Grow | Customizable Contact Form + Invite-Link (Klient wirbt Klient, Erstgespräch-Buchung) |
| H10 | Client App | Klient empfängt Programm, loggt Workouts, chattet, sieht Fortschritt |
| H11 | Coach App | Coach loggt Klienten-Workouts in Live-Sessions, Chat mobil |

## 2. Gap-Matrix

Status: **gedeckt** / **teilweise** / **fehlt**

| Hevy | Feature | coach-dev Ist-Stand | Status | Gap | Arbeitspaket |
|-------|---------|--------------------|--------|-----|--------------|
| H1+H2 | Dashboard & Klientenübersicht | ClientsPanel (Liste + Unread-Badges), useClientActivity, useCoachUnreadCounts, ClientConsole + clientConsoleStats, AssignPlan | teilweise | Aktivitäts-Feed über alle Klienten; Klienten-Detail als Gesamtübersicht (Profil, Programm, letzte Session, Adhärenz, Nachrichten); Schnellaktionen | #202 |
| H3+H4 | Workout/Plan Builder at scale | Plan-Editor über gepinntes Submodul `modules/plan` (plan-dev bleibt Editor-Owner); AssignPlan, ClientTrainingPlans, trainingProgramStore, Plan-Zustellung #168 | teilweise | Programm-Bibliothek (wiederverwendbare Workouts/Pläne, Vorlage aus Session); Multi-Assign an mehrere Klienten; Wochenplanung mit Vorbereitung↔Hauptübung (UX-V2, #189) | #203 |
| H5 | Fortschritt & Analytics | ClientWorkoutResults, ClientWorkoutsFeed, ClientInsights, clientConsoleStats, clientActivity; fitness-seitig Logbuch-Linsen (ExerciseCodex, RecordChronicle, WeekChronik — fitness-dev#157) | teilweise | Eine Fortschrittsansicht pro Klient: Plan/Ist, Adhärenz %, Volumen, e1RM (als Schätzung erklärt), Rekorde; Body Metrics durch Coach erfassbar; Kalender/Heatmap | #204 |
| H6 | Chat & Benachrichtigungen | ClientMessages + `coachConversations` (Firestore), conversationDrafts, unreadWiring; #110 (Chat→Nachrichten via lokale API), #111 (Agenten-Runde) | teilweise | Chat-Verlauf/Anhänge/Vorlagen pro Klient; Push/eMail bei neuer Klienten-Nachricht (#181 deckt nur Anfragen) | #206 |
| H7 | Übungsbibliothek | Übungskatalog (fitness.api catalog + Katalog-UI), exercises_inbox, video_api.py, exercise-store | teilweise | Demo-Medien pro Übung in Coach-Ansicht; Katalog-Suche im Klientenkontext; Custom-Exercise-Flow (Inbox→freigeben→Katalog) | #208 |
| H8 | Coaching Teams | Coach-Rolle existiert (#50); Supabase-Profile; Firestore coach-only | fehlt | Team-Modell (mehrere Coaches, Rollen coach/admin), Team-RLS/Regeln, Shared Library; Andocken an VIT-46 (#196) | #209 |
| H9 | Grow/Onboarding | InquiriesPanel + Firestore `inquiries`, Buchungs-API (slots/book), Signup-Webhook #185; offen: #179 Website-Form, #181 Push, #182 Buchungsseite, #183 Status-Flow, #184 Slot-Pflege | teilweise | Invite-Link (persönlicher Link → Lead in inquiries); öffentliche Landing (Buchung + Kontakt); Onboarding nach Annahme (Signup→Freischaltung) | #207 (+ Epic #178) |
| H10 | Client App | vitalos Fitness-App (Client-Seite), 6pack, coachConversations, Plan-Zustellung #168 | teilweise | Klarer Client-Flow (Programm→Loggen→Fortschritt→Chat); Rollenmodell Klient (RLS/Regeln, #180 via VitalOS); Self-Hosting-Doku | #205 |
| H11 | Coach App (mobil/Live) | Coach-Portal mobil nutzbar; Live-Session-Logging nicht vorhanden | fehlt | Workout für Klienten in Live-Session loggen; mobiler Chat | Teil von #202/#206, eigenes Paket nach #199 |

## 3. OSS-spezifische Arbeitspakete (nicht Hevy-Features)

| Paket | Inhalt | Issue |
|-------|--------|-------|
| OSS-Grundlagen | LICENSE (Vorschlag MIT), Produkt-README, CONTRIBUTING, SECURITY.md, Repo-Description/Topics, Issue-Templates | #201 |
| Security-Audit & Self-Hosting | Secrets-Scan, keine Klientendaten öffentlich, Demo-Seed, docs/SELF-HOSTING.md (eigenes Firebase/Supabase, Env-Liste) | #200 |
| Gap-Matrix (dieses Doku) | Spezifikation als PR-Draft | #199 |

## 4. Produktgrenzen (unverändert gültig, aus #186 / ELD-263)

- Session bleibt **retrospektives Journal**. Keine Live-Satzpflicht, keine
  Resttimer-Pflicht, keine Leaderboards, kein Social-Feed aus dem Benchmark.
- plan-dev bleibt Plan-Owner — Coach baut den Editor ein, besitzt ihn nicht,
  kein zweiter Editor in coach-dev.
- vitalos bleibt Regeln-/Shell-Owner; Firestore-Rules-Rollout über VitalOS (#180).
- OSS heißt **nicht** Klientendaten öffentlich: Firestore-Regeln und
  Supabase-RLS bleiben coach-only / owner-only.
- Hevy Coach bleibt reine Referenz — keine Integration, keine Migration.
- **Frontend/Design:** Der Hevy-Vergleich gilt ausschließlich für Features
  (was geht), nicht für die Ausführung (wie es aussieht/fühlt). Das bestehende
  VitalOS-Design (ui-design/impeccable-Standard) ist der Maßstab — die App darf
  durch den Hevy-Vergleich nicht schlechter werden. Owner-Festlegung 2026-12-12.

## 5. Umsetzungsreihenfolge (Vorschlag)

1. #199 dieses Doku (PR-Draft) → Review durch Owner
2. #200 Security-Audit + #201 OSS-Grundlagen (unabhängig, parallel)
3. #202 Dashboard/Klientenübersicht (zentrale Coach-Fläche)
4. #203 Programmverwaltung, #204 Fortschritt, #206 Chat (Kern-Features)
5. #207 Grow/Onboarding (Epic #178 abschließen), #205 Client-App, #208 Exercise Library, #209 Teams

## Referenzen

- Epic #198 (Open-Source Hevy-Coach-Ersatz), Epic #186 / Linear ELD-263 (Benchmark-Rahmen)
- hevycoach.com (Produkt-Features, Dez 2026); help.hevycoach.com Art. 8480529 (Getting Started)
- fitness-dev#157 (kanonischer Fitness-Benchmark), fitness-dev Draft-PR #173
- modules/plan/docs/PLAN-TRAINING-CREATOR-UX.md (+V2), #188, #189
