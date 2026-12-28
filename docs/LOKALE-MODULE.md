# Lokale Module: ein Checkout je Repo

Alle VitalOS-Repos liegen in `~/.local` auf einer Ebene (`coach-dev`, `plan-dev`, `fitness-dev`, `vitalos`, `backend`, `6pack-dev` …).
Es gibt je Repo genau einen Checkout. Die Apps liegen physisch in `vitalos/src/apps/*`, `~/.local/<name>-dev` sind Symlinks darauf.

Muster in `coach-dev`, `fitness-dev`, `plan-dev`, `backend` (und analog `vitalos`):
- Im Repo bleiben **Gitlink und `.gitmodules`**. Die CI und frische Klone checken so aus.
- Lokal ist jedes Modul ein **relativer Symlink** auf den einen Checkout daneben, keine zweite Kopie.
- `submodule.<name>.ignore = all` und `submodule.recurse = false` stehen nur in der lokalen `.git/config`. So meldet `git status` die Symlinks nicht und `git pull` versucht nicht, in die Submodule zu gehen.
- Gesetzt wird das mit `~/.local/bin/vos-link-modules [--apply] <repo> …`. Ohne `--apply` ist es ein Probelauf.
  Bestehende Klone werden nicht gelöscht, sondern samt Git-Verzeichnis nach `~/.local/_modul-backup/<repo>/` verschoben.
- Relative Pfade rechnet das Skript von der echten Lage aus (Vite und Node lösen Symlinks auf).

KB: `modules/kb` (Gitlink auf `Vital-OS/fitness`, lokal Link auf den zentralen Checkout, mit `vendor/free-exercise-db`). `scripts/kb-dir.mjs` nimmt `FITNESS_KB_DIR`, sonst diesen Pfad.
