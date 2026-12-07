import { copyFileSync } from 'node:fs'
// Firebase ships the Coach app only. Workspace dashboards have their own build.
copyFileSync('dist-coach/coach-shell.html', 'dist-coach/index.html')
