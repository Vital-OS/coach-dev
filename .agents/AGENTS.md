# Coach agent rules

The repository instructions are in `../AGENTS.md`; architecture and release commands are in `../docs/COACH-ARCHITECTURE.md`.

- Work in this Coach checkout or an explicitly created Coach worktree. Never switch to a Fitness worktree to edit Coach.
- Coach uses `master`; its app repos are direct Gitlinks listed in the root pnpm workspace. Do not add VitalOS as a meta-submodule or restore the former Coach release checkout inside VitalOS.
- Use pnpm 11.3.0 from the Coach root (`pnpm-workspace.yaml`, `pnpm-lock.yaml`). The `fitness-app` Gitlink is `fitness-dev`; the separate Fitness catalog Gitlink remains under `backend/fitness/catalog/kb`. Do not restore obsolete `pwa/` sync or Fitness service deployment workflows.
- Commit completed scoped changes. Push only when the user requests it.
- Deploy only Coach Hosting from this repo. Firestore rules are owned by VitalOS.
