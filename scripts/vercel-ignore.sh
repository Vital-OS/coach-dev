#!/bin/sh
# Ignored Build Step für die Root-vercel.json (Projekte vos-coach und coach-dev).
# Exit 0 überspringt den Build, Exit 1 baut. Jeder andere Status bricht das
# Deployment ab, deshalb endet dieses Skript nur mit 0 oder 1.
# Fehlt der vorherige Commit im flachen Clone, wird gebaut.
set -u

prev="${VERCEL_GIT_PREVIOUS_SHA:-}"

if ! git cat-file -e "$prev" >/dev/null 2>&1; then
  exit 1
fi

git diff --quiet "$prev" HEAD -- \
  workspace-ui \
  pnpm-workspace.yaml \
  vercel.json \
  scripts/prepare-workspace-cloud.mjs \
  scripts/vercel-ignore.sh
status=$?

if [ "$status" -eq 0 ]; then
  exit 0
fi
exit 1
