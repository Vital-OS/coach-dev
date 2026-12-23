import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const appRoot = fileURLToPath(new URL('../../..', import.meta.url))
const server = await createServer({
  configFile: false,
  root: appRoot,
  plugins: [
    react(),
    {
      name: 'coach-frame-fixture',
      enforce: 'pre',
      resolveId(source, importer) {
        if (importer?.endsWith('/AssignPlan.jsx') && source.endsWith('/views/Plan/TrainingPlans.jsx'))
          return '\0rotation-plan-leaf'
        if (
          importer?.endsWith('/ClientsPanel.jsx') &&
          source.startsWith('./') &&
          !['./useCoachRoute.js', './clientSubTabs.js'].includes(source)
        )
          return `\0client-leaf:${source}`
      },
      load(id) {
        if (id === '\0rotation-plan-leaf')
          return `import {createElement} from 'react';export default function Plan({clientUid,workouts,onChanged}) {return createElement('section',{'data-plan-client':clientUid}, createElement('output',{'aria-label':'Trainingsdaten'},JSON.stringify(workouts)),createElement('button',{onClick:onChanged},'Trainingsdaten aktualisieren'));}`
        if (id.startsWith('\0client-leaf:')) return 'export default function ClientLeaf() {return null;}'
      },
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.split('?')[0] !== '/coach.html') return next()
          res.setHeader('Content-Type', 'text/html')
          res.end(
            '<!doctype html><html><body><h1>Embedded Coach fixture</h1><a href="#/clients/client-b/messages">Nachrichten B</a></body></html>',
          )
        })
      },
    },
  ],
  optimizeDeps: { entries: ['src/views/Coach/insights.browser.html'] },
  resolve: {
    alias: {
      '@db': resolve(appRoot, 'src/views/Coach/insights.browser-db.js'),
      '@plan': resolve(appRoot, '../modules/plan/src'),
    },
  },
  server: { host: '127.0.0.1', port: 15918, strictPort: true },
})
await server.listen()
console.log('Insights fixture: http://127.0.0.1:15918/src/views/Coach/insights.browser.html')
