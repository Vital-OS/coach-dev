import { copyFileSync } from 'node:fs'
// Die Coach-App ist ein eigener Build. Hub und Praxis (workspace-ui, Cloud-Build) kommen danach
// über scripts/add-workspace-to-coach-dist.mjs nach dist-coach/coach/ (selbes Hosting, andere Bundles).
copyFileSync('dist-coach/coach-shell.html', 'dist-coach/index.html')
