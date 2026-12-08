# Coach Git hooks

Activate with `git config core.hooksPath .githooks`.

- `pre-commit`: view documentation reminder, Biome 2.6.6 `format --write --staged` on staged JS/TS (then re-staged), plus a blocking build for Coach source, HTML/assets, build configuration, generators, KB or the VitalOS pin.
- `pre-push`: on `dev`, still runs local `clasp push` + `clasp deploy` for `gas-coach-summary/` with the laptop `~/.clasprc.json`. Pushes to `master` go through [the Clasp Action](../docs/clasp-auto-push.md) (code push only, all `gas-*` folders).
- Hosting builds and deploys belong to Coach CI or `bin/coach-release`.
- `post-checkout`, `post-merge`, `post-commit`: no-op; Coach has no VitalOS parent dependency installation.

See [Coach architecture and releases](../docs/COACH-ARCHITECTURE.md).
