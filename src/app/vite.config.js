import { sharedPlanRoot } from '../../scripts/shared-plan.mjs'
import { sharedFitnessRoot } from '../../scripts/shared-fitness-root.mjs'
import { kbDir } from '../../scripts/kb-dir.mjs'
import { existsSync, realpathSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync } from 'fs'
import { dirname, resolve } from 'path'

const BACKEND = 'http://localhost:9150'
// Vite-Root ist app/; Repo-Root bleibt darüber (website/, fitness/, modules/, dist-coach/).
const repoRoot = resolve(__dirname, '..', '..')

// Rolldown uniquifiziert Preload-Marker als __VITE_PRELOAD__<32hex>. Vite 8.3.x
// ersetzt nur "__VITE_PRELOAD__" und lässt den Hash als Syntaxfehler stehen.
function fixVitePreloadMarkers() {
  // Rolldown: __VITE_PRELOAD__<32hex>. Vite ersetzt nur den Prefix → SyntaxError.
  // Vor vite:build-import-analysis den Hash abschneiden (Safety-Net: scripts/fix-vite-preload-markers.mjs).
  const HASHED_MARKER = /__VITE_PRELOAD__[0-9a-f]{32}/g
  return {
    name: 'fix-vite-preload-markers',
    generateBundle: {
      order: 'pre',
      handler(_opts, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk' || !chunk.code.includes('__VITE_PRELOAD__')) continue
          chunk.code = chunk.code.replace(HASHED_MARKER, '__VITE_PRELOAD__')
        }
      },
    },
  }
}

// plan-dev stammt aus einem Fitness-Tab und importiert noch Dateien, die nur Fitness hält.
// Coach trägt diesen Code selbst (app/src): fehlt ein relativer Import in src/modules/plan/src, gilt dieselbe Datei aus app/src.
function planFallbackToCoach() {
  const planSrc = realpathSync(resolve(sharedPlanRoot(), 'src'))
  return {
    name: 'plan-fallback-to-coach',
    enforce: 'pre',
    async resolveId(source, importer, opts) {
      if (!importer || !source.startsWith('.') || !importer.startsWith(planSrc)) return null
      const hit = await this.resolve(source, importer, { ...opts, skipSelf: true })
      if (hit) return null
      const rel = resolve(dirname(importer), source).slice(planSrc.length)
      const alt = resolve(__dirname, 'src') + rel
      const found = await this.resolve(alt, undefined, { ...opts, skipSelf: true })
      return found || null
    },
  }
}

// 6Pack: lokal relativ als Nachbar-Repo (../6pack-dev), in der CI als Gitlink src/modules/6pack.
function sixpackRoot() {
  const c = [resolve(__dirname, '../../../6pack-dev'), resolve(__dirname, '../modules/6pack')]
  return c.find((d) => existsSync(resolve(d, 'sixpack.css'))) || c[1]
}

export default defineConfig(async ({ mode }) => {
  const isFirebase = mode === 'firebase' || mode === 'coach'
  const isCoach = mode === 'coach'

  return {
    root: __dirname,
    envDir: repoRoot,
    publicDir: resolve(__dirname, 'public'),
    // Relativ statt absolut — sonst lösen Assets unter einem Funnel-Pfad-
    // Präfix (z.B. /coach-dev/) fälschlich zur Domain-Wurzel auf (404 →
    // Whitescreen). Core4/Door/Game/Fuel haben denselben Fix schon.
    base: './',
    plugins: [
      planFallbackToCoach(),
      react(),
      fixVitePreloadMarkers(),
      // crm.html liegt im Repo-Root; als Build-Input darf es nicht außerhalb des
      // Vite-Roots liegen (Rolldown: emitted fileName "../crm.html" ist unzulässig).
      // Kopie innerhalb von app/ stellen — Ausgabe bleibt dist-coach/crm.html.
      {
        name: 'copy-crm-html-into-root',
        buildStart() {
          copyFileSync(resolve(repoRoot, 'crm.html'), resolve(__dirname, 'crm.html'))
        },
      },
    ],
    resolve: {
      // Resolve pnpm packages from their real directory so transitive Vue imports work.
      preserveSymlinks: false,
      alias: {
        '@plan': resolve(sharedPlanRoot(), 'src'),
        '@6pack': sixpackRoot(),
        '@src': resolve(__dirname, './src'),
        '@db': resolve(__dirname, './src/lib/db/index.firestore.app.js'),
        '@fitness-db': resolve(__dirname, './src/lib/db'),
        '@utils': resolve(__dirname, './src/lib/utils.js'),
        '@cloud/firebase.js': resolve(__dirname, './src/firebase.js'),
        '@firebase-config': resolve(__dirname, './firebase.config.js'),
        // Plan-Submodul (ab 1b4ddc93) importiert @kb/* statt Relativpfade — Alias wie in plan-dev.
        '@kb': kbDir(),
        '@fitness/components': resolve(__dirname, './src/components'),
        '@fitness/constants': resolve(__dirname, './src/constants'),
        '@fitness': resolve(__dirname, './src'),
        '@components': resolve(__dirname, './src/components'),
      },
      // Singleton-Dedup: sibling apps bringen eigene node_modules mit — Vite
      // muss React/Firebase trotzdem als Einzelinstanz auflösen.
      dedupe: [
        'react',
        'react-dom',
        '@tanstack/react-query',
        'firebase',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
      ],
    },
    server: {
      port: 5902,
      fs: { allow: [repoRoot, __dirname, sharedFitnessRoot(), sharedPlanRoot()] },
      watch: {
        ignored: [
          '**/dist/**',
          '**/dist-*/**',
          '**/.firebase/**',
          '**/node_modules/**',
          '**/cloud_chamber/vitalos/**',
          '**/cloud_chamber/fitness-dev/**',
          // Python-/Build-/Nested-App-Bäume — kein Frontend-Code, aber viele
          // Dateien (u.a. .venv: 3300+, katalog-ui: 145M node_modules) die
          // chokidar sonst mitüberwacht und den Vite-Dev-Server irgendwann
          // (OOM/EMFILE) abschmieren lassen (beobachtet 2026-09-02).
          '**/.venv/**',
          '**/.worktrees/**',
          '**/klienten-dev/**',
          '**/workspace/**',
          '**/__pycache__/**',
          '**/.pytest_cache/**',
          '**/catalog-ui/**',
          '**/functions/**',
          '**/fitness_agent.egg-info/**',
          '**/.git/**',
        ],
      },
      proxy: {
        '/api': BACKEND,
        '/fuel-api': BACKEND,
        '/relax-api': BACKEND,
        '/exercises': BACKEND,
        '/session': BACKEND,
        '/journal': BACKEND,
        '/coverage': BACKEND,
        '/plan': BACKEND,
        '/blocks': BACKEND,
        '/theme': BACKEND,
        '/health': BACKEND,
        '/export': BACKEND,
        '/fitness': BACKEND,
        '/firestore': BACKEND,
        '/workouts': BACKEND,
        '/routines': BACKEND,
      },
    },
    build: {
      // Absolut, außerhalb des Vite-Roots: Hosting bleibt dist-coach im Repo-Root.
      // emptyOutDir muss explizit true sein, sobald outDir nicht unter root liegt.
      outDir: isCoach ? resolve(repoRoot, 'dist-coach') : resolve(repoRoot, 'dist'),
      emptyOutDir: true,
      // Vite 8 (Rolldown) kennt 'modules' nicht mehr ([BUNDLER_INITIALIZE_ERROR]). Browserliste = altes modules-Kuerzel.
      target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
      rollupOptions: {
        input: isCoach
          ? {
              athlete: resolve(__dirname, 'athlet.html'),
              shell: resolve(__dirname, 'coach-shell.html'),
              index: resolve(__dirname, 'index.html'),
              coach: resolve(__dirname, 'coach.html'),
              crm: resolve(__dirname, 'crm.html'),
            }
          : undefined,
        output: {
          // Vite 8/Rolldown: manualChunks must be a function (object form throws).
          manualChunks(id) {
            const m = id.match(
              /[\\/]node_modules[\\/](?:\.pnpm[\\/][^\\/]+[\\/]node_modules[\\/])?((?:@[^\\/]+[\\/])?[^\\/]+)/,
            )
            if (!m) return undefined
            const pkg = m[1].split('\\').join('/')
            if (pkg === 'react' || pkg === 'react-dom' || pkg === 'scheduler') return 'react'
            if (pkg === 'lucide-react') return 'icons'
            if (pkg === 'react-body-highlighter') return 'bodymap'
            if (pkg === 'recharts' || pkg.startsWith('d3-') || pkg === 'victory-vendor') return 'charts'
            return undefined
          },
        },
      },
    },
  }
})
