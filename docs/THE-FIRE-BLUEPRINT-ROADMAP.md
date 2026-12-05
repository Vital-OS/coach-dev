# THE FIRE Blueprint – Pilot roadmap

Status: proposal / owner review, 2026-12-04. Existing umbrella: #40, #38. No production changes.

## Product
THE FIRE is a four-week personally accompanied Vitaltrainer programme. Blueprint is the digital training plan and logging surface; the four-month 4×4 continuation and later standalone product reuse it. Four consecutive training days (chest/core, back/core, legs/core, shoulders/core), three recovery days, four weeks. Exact exercises and prescriptions require owner approval. Branding: mobile three lines, desktop two; small caps word beginnings; REAL · RAW · RELEVANT · RESULTS.

## Ownership
- Plan owns plan authoring, versions and assignment; consume pinned modules/plan per AGENTS.md. No second editor.
- Fitness owns existing user workout runtime/data where appropriate; assess reuse before adding storage.
- Coach owns selection, release and feedback; existing Coach API, not a second API.
- VOS-Zentrale provides identity integration; verify current bridge, issuer and account mapping before implementation. #51 remains a dependency to reassess, not an instruction to migrate immediately.
- Supabase is practice/operational data; existing Firebase user-app data may remain in Firestore. Establish one authoritative store per entity, no blind dual writes. VitalOS owns shared Firestore rules.
- Public marketing site is separate from authenticated portal. No client data, private plan content or credentials in Git/public bundles. No real client data in fixtures.

## Delivery sequence
1. #97: versioned plan and assignment.
2. #98: authenticated, explicit entitlement and isolation tests.
3. #99: mobile day view and set logging, durable save, retry.
4. #100: progress and owner-reviewed feedback.
5. #101: manual entitlement first; verified idempotent payment events later.
6. #102: synthetic acceptance, voluntary pilot, standalone decision.

## Proposed logical contract (not a migration)
PlanRelease {planId, version, assignmentId}; Entitlement {subjectId, assignmentId, state, startsAt, endsAt}; Session {assignmentId, planVersion, dayId, completedAt}; SetLog {sessionId, exerciseId, setIndex, reps, load, unit}. Map onto current schemas and stable exercise catalog IDs before coding; avoid duplicate client registry. Client sees own assigned plan/logs only. Coach access must be explicitly assigned; no direct CRM exposure. Preserve historical plan versions.

## Pilot acceptance
One synthetic user completes a day on mobile, reloads without loss, sees progress; coach can review; another synthetic user cannot read/write it. Revocation tested. Owner approves before live client access. No automatic outgoing communication, per AGENTS.md. No new prices or automatic purchase activation in pilot.

## Open decisions
Portal host/route, current plan/logging APIs, identity bridge status and canonical storage must be confirmed. Standalone pricing and access duration deferred. No deployment, migration, or code change in this draft.
