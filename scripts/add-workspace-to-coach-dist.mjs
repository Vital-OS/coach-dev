import { cpSync, existsSync, rmSync } from 'node:fs'

// Hub und Praxis (workspace-ui, Cloud-Build mit Supabase) werden zusammen mit der
// Coach-App von Firebase Hosting ausgeliefert: vos-coach.web.app/coach/practice.
// Zwei getrennte Bundles, ein Hosting, eine Origin. Nach dem SW-Stempel kopieren,
// damit der Coach-Service-Worker die Praxis-Dateien nicht vorab cached.
if (!existsSync('dist-workspace-cloud/practice.html')) {
  throw new Error('dist-workspace-cloud fehlt: erst npm run build:workspace:cloud')
}
rmSync('dist-coach/coach', { recursive: true, force: true })
cpSync('dist-workspace-cloud', 'dist-coach/coach', { recursive: true })
