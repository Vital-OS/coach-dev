// Isolated visual/interaction acceptance: real Coach shell + ClientsPanel, synthetic data.
import assert from 'node:assert/strict'
import process from 'node:process'
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const coachHtml = await readFile('dist-coach/coach.html', 'utf8')
const stylesheets = [...coachHtml.matchAll(/href="([^"]+\.css)"/g)].map((match) => match[1])
assert.ok(stylesheets.length, 'Build Coach before running browser acceptance')
const builtCss = (await Promise.all(stylesheets.map((name) => readFile(join('dist-coach', name), 'utf8')))).join('\n')
const artifacts = await mkdtemp(join(tmpdir(), 'coach-dashboard-'))
const profiles = {
  alice: { displayName: 'Anna Beispiel', clientStatus: 'client' },
  bob: { displayName: 'Ben Muster', clientStatus: 'client' },
  clara: { displayName: 'Clara Test', clientStatus: 'friend' },
}
const workspaces = [
  {
    id: 'anna',
    name: 'Anna Beispiel',
    uids: ['alice'],
    plans: [{ id: 'p', name: 'Ganzkörper · Aufbau', status: 'ready', version: 2, deliveredVersion: 1 }],
    taskwarriorConfigured: true,
  },
  { id: 'local-only', name: 'Lokale Betreuung Beispiel', uids: [], plans: [], taskwarriorConfigured: false },
]
const mocks = {
  '../../lib/nutrition/catalog.js': `export async function backupRecipe(){return {id:'fixture-catalog-id',created:true}}`,
  '../../contexts/UserContext.jsx': `export const useUser = () => ({user:{uid:'coach'},authLoading:false});`,
  './useNutritionPreferences.js': `export const useNutritionPreferences=()=>({status:'ready',source:'FUEL.md',rules:['kein Tofu'],excludedFoods:['tofu'],retry:()=>{}});`,
  '../../lib/nutrition/ideas.js': `export async function generateNutritionIdeas(input,targets,options={}){window.__nutritionCalls=(window.__nutritionCalls||0)+1;await new Promise(r=>setTimeout(r,100));if(window.__failDay2&&options.day===2){window.__failDay2=false;throw new Error('Testfehler für Mittwoch');}return {rationale:'Praktisch verteilt.',review:['Nährwerte im Fuel-Katalog prüfen.'],recipes:[{name:'Rezeptidee '+(options.day===null?'1':options.day+1),ingredients:['Erdäpfel 300 g roh'],steps:['Waschen.','Garen.','Anrichten.'],minutes:25,estimates:targets.mealTargets[options.mealIndex]}],model:'fixture'};}`,

  './useWorkspaceCloudPlans.js': `export const useWorkspaceCloudPlans = (uid) => ({status:'ready',plans:uid==='alice'?[{id:'local-p',name:'Cloud Aufbau',source:'coach-local-plan',sourceLocalVersion:1,version:3,status:'published'},{id:'cloud-only',name:'Nur in der Cloud',version:1,status:'published'}]:[],retry:()=>{}});`,
  '@db': `export const getGlobalInbox = async () => []; export const watchCoachInbox = () => () => {}; export const getAllUserProfiles = async () => (${JSON.stringify(profiles)}); export const updateUserProfile = async () => true;`,
  '../contexts/UserContext.jsx': `export const useUser = () => ({user:{uid:'coach',email:'coach@example.test'},authLoading:false});`,
  '../store/index.js': `export const useSettingsStore = () => ({sidebarPinned:true,setSidebarPinned:()=>{}});`,
  '../hooks/useCoachAccess.js': `export const useCoachAccess = () => true;`,
  '../lib/kb/muscles.js': `export const getStaticMuscleTaxonomy = () => [];`,
  '../views/Coach/useCoachUnreadCounts.js': `export const useCoachUnreadCounts = () => ({byClient:{alice:3},total:3,unreadClients:[],error:false});`,
  '../Inbox/useInbox': `export const useInbox = () => ({exercises:[],mergeCandidates:{},loading:false});`,
  './useClientActivity.js': `export const useClientActivity = () => ({alice:{status:'active',label:'Aktiv · zuletzt heute'},bob:{status:'inactive',label:'Inaktiv · zuletzt vor 18 Tagen'},clara:{status:'unknown',label:'Aktivität unbekannt'}});`,
  './useWorkspaceSummary.js': `import {useState} from 'react'; export function useWorkspaceSummary(){const [offline,setOffline]=useState(false);return {status:offline?'offline':'ready',workspaces:offline?[]:${JSON.stringify(workspaces)},checkedAt:'2026-11-24T12:00:00Z',error:offline?'Lokaler Workspace nicht erreichbar. Laptop und Tailscale müssen verbunden sein.':'',retry:()=>setOffline(v=>!v)}}`,
}
const nullViews = new Set([
  '../components/ExerciseInsightModal.jsx',
  '../components/AuthGateModal.jsx',
  './ThemeSheet.jsx',
  './WorkerChip.jsx',
  './CatalogBrowser',
  './TractionPanel.jsx',
])
const subviews = new Set([
  './ClientMessages',
  './ClientWorkoutsFeed',
  './ClientConsole',
  './AssignPlan',
  './ClientTrainingPlans',
  './ClientHabitCycle',
  './ClientInsights',
  './ClientSixPack',
])
let browser, socket, server
const errors = []
try {
  server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL('../..', import.meta.url)),
    css: { postcss: { plugins: [] } },
    server: {
      host: '127.0.0.1',
      port: 15916,
      strictPort: true,
      watch: { ignored: ['**/vitalos/**', '**/dist*/**', '**/klienten-python/**', '**/workspaces/**'] },
    },
    optimizeDeps: { noDiscovery: true, entries: [], include: ['react', 'react-dom/client', 'lucide-react'] },
    plugins: [
      {
        name: 'dashboard-fixture',
        enforce: 'pre',
        configureServer(vite) {
          vite.middlewares.use((req, res, next) => {
            if (req.url === '/__styles.css') {
              res.setHeader('content-type', 'text/css')
              res.end(builtCss)
              return
            }
            if (req.url !== '/__dashboard.html') return next()
            res.setHeader('content-type', 'text/html')
            res.end(
              '<html data-theme="vital"><head><link rel="stylesheet" href="/__styles.css" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head><body><div id="root"></div><script type="module" src="/__dashboard.jsx"></script></body></html>',
            )
          })
        },
        resolveId(source) {
          if (source === '/__dashboard.jsx') return '\0dashboard-entry'
          if (source in mocks || nullViews.has(source) || subviews.has(source))
            return `\0dashboard-mock:${Buffer.from(source).toString('base64url')}`
        },
        load(id) {
          if (id === '\0dashboard-entry')
            return `import React from 'react';import{createRoot}from'react-dom/client';import Shell from '/src/shell/CoachShell.jsx';createRoot(document.getElementById('root')).render(React.createElement(Shell));`
          if (!id.startsWith('\0dashboard-mock:')) return
          const source = Buffer.from(id.slice('\0dashboard-mock:'.length), 'base64url').toString()
          if (source in mocks) return mocks[source]
          if (subviews.has(source))
            return `import React from 'react';export default function View({clientUid}){return React.createElement('section',{style:{padding:'24px 0',minHeight:180}},React.createElement('h2',null,${JSON.stringify(source.slice(2))}),React.createElement('p',null,clientUid||'Letzte Trainings deiner Klienten'));}`
          return 'export default function View(){return null;}'
        },
      },
    ],
  })
  await server.listen()
  console.log('Fixture listening')
  browser = spawn(
    'chromium',
    [
      '--headless',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-extensions',
      '--remote-debugging-port=0',
      `--user-data-dir=${artifacts}/profile`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  let pages
  let debugPort
  for (let n = 0; n < 60; n++) {
    try {
      debugPort = (await readFile(`${artifacts}/profile/DevToolsActivePort`, 'utf8')).split('\n')[0]
      pages = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json()
      if (pages.some((p) => p.type === 'page')) break
    } catch {}
    await new Promise((r) => setTimeout(r, 200))
  }
  socket = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl)
  await new Promise((r) => socket.addEventListener('open', r, { once: true }))
  console.log('Browser connected')
  let seq = 0
  const pending = new Map()
  socket.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id) {
      const item = pending.get(msg.id)
      if (item) {
        pending.delete(msg.id)
        clearTimeout(item.timer)
        msg.error ? item.reject(new Error(JSON.stringify(msg.error))) : item.resolve(msg.result)
      }
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      console.error('Browser log:', msg.params.entry.text)
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const error = msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text
      errors.push(error)
      console.error(error)
    }
  })
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++seq
      const timer = setTimeout(() => reject(new Error(method + ' timed out')), 15000)
      pending.set(id, { resolve, reject, timer })
      socket.send(JSON.stringify({ id, method, params }))
    })
  }
  async function evaluate(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description)
    return r.result.value
  }
  async function waitFor(expression) {
    for (let n = 0; n < 100; n++) {
      if (errors.length) throw new Error(errors.join('\n'))
      if (await evaluate(expression)) return
      await new Promise((r) => setTimeout(r, 150))
    }
    throw new Error('Not rendered: ' + expression + '\n' + (await evaluate('document.body.innerText')))
  }
  async function screenshot(name) {
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    await writeFile(join(artifacts, name + '.png'), Buffer.from(data, 'base64'))
  }
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Log.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: 'http://127.0.0.1:15916/__dashboard.html' })
  console.log('Navigated')
  await waitFor(
    `document.body.innerText.includes('Anna Beispiel') && Boolean(document.querySelector('.coach-client-grid'))`,
  )
  assert.equal(await evaluate('document.querySelectorAll(".coach-client-item").length'), 3)
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
  await waitFor(`document.body.innerText.includes('Lokale Betreuung Beispiel')`)
  assert.equal(
    await evaluate(`new URL(document.querySelector('.coach-workspace-list a').href).searchParams.get('client')`),
    'anna',
  )
  await evaluate(
    `document.querySelector('[aria-label="Workspaces filtern"]').value='unlinked';document.querySelector('[aria-label="Workspaces filtern"]').dispatchEvent(new Event('change',{bubbles:true}))`,
  )
  await waitFor(`document.querySelectorAll('.coach-workspace-list > li').length===1`)
  assert.equal(
    await evaluate(`document.querySelector('.coach-workspace-list').innerText.includes('Lokale Betreuung Beispiel')`),
    true,
  )
  await evaluate(
    `document.querySelector('[aria-label="Workspaces filtern"]').value='all';document.querySelector('[aria-label="Workspaces filtern"]').dispatchEvent(new Event('change',{bubbles:true}))`,
  )
  await screenshot('desktop-overview')
  await evaluate(`document.querySelector('.coach-client-item .vos-btn.primary').click()`)
  await waitFor(`document.body.innerText.includes('Ganzkörper · Aufbau')`)
  assert.equal(await evaluate(`document.querySelectorAll('.coach-client-nav button').length`), 8)
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
  await waitFor(
    `document.body.innerText.includes('abweichender Versionsstand') && document.body.innerText.includes('Nur in der Cloud')`,
  )
  await screenshot('desktop-client')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
  await evaluate(`document.querySelector('.coach-workspace').scrollIntoView({block:'start'})`)
  await screenshot('mobile-client-plans')
  await evaluate(
    `Array.from(document.querySelectorAll('.coach-workspace button')).find(b=>b.textContent==='Cloud Aufbau').click()`,
  )
  await waitFor(`window.location.hash.includes('plan=local-p')`)
  await evaluate(
    `Array.from(document.querySelectorAll('.coach-client-nav button')).find(b=>b.textContent.includes('Nachrichten')).click()`,
  )
  await waitFor(`document.body.innerText.includes('ClientMessages')`)
  await evaluate(
    `document.querySelector('[aria-label="Klient wechseln"]').value='bob';document.querySelector('[aria-label="Klient wechseln"]').dispatchEvent(new Event('change',{bubbles:true}))`,
  )
  await waitFor(`document.body.innerText.includes('Diesem Konto ist noch kein lokaler Workspace zugeordnet.')`)
  await evaluate(`document.querySelector('.coach-workspace button').click()`)
  await waitFor(`document.body.innerText.includes('Lokaler Workspace nicht erreichbar.')`)
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await evaluate('window.scrollTo(0,0)')
  await screenshot('mobile-client-offline')
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
  await evaluate(`window.location.hash='#/clients'`)
  await waitFor(`Boolean(document.querySelector('.coach-client-grid'))`)
  await screenshot('mobile-overview')
  await evaluate(
    `document.getElementById('activity-filter').value='inactive';document.getElementById('activity-filter').dispatchEvent(new Event('change',{bubbles:true}))`,
  )
  await waitFor(`document.querySelectorAll('.coach-client-item').length===1`)
  assert.equal(await evaluate(`document.querySelector('.coach-client-item').innerText.includes('Ben Muster')`), true)
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
  await evaluate(`window.location.hash='#/clients/alice/nutrition'`)
  await waitFor(`Boolean(document.querySelector('[aria-label="Ernährungsplanung"]'))`)
  async function setField(name, value, tag = 'input') {
    await evaluate(
      `(()=>{const el=document.querySelector('[name="${name}"]');Object.getOwnPropertyDescriptor(${tag === 'textarea' ? 'HTMLTextAreaElement' : tag === 'select' ? 'HTMLSelectElement' : 'HTMLInputElement'}.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('${tag === 'select' ? 'change' : 'input'}',{bubbles:true}));})()`,
    )
  }
  await setField('scope', 'general', 'select')
  await setField('age', '35')
  await setField('weight', '80')
  await setField('method', 'manual', 'select')
  await setField('maintenance', '2400')
  await setField('style', 'mediterran, österreichisch', 'textarea')
  await waitFor(`document.querySelector('[aria-label="Berechnete Tagesziele"]')?.innerText.includes('2400')`)
  await evaluate(
    `Array.from(document.querySelectorAll('.coach-nutrition button')).find(b=>b.textContent.includes('Ein Gericht erstellen')).click()`,
  )
  await waitFor(`document.body.innerText.includes('Rezeptidee 1')`)
  assert.equal(await evaluate(`document.querySelectorAll('.coach-nutrition-recipes article').length`), 1)
  await evaluate(
    `Array.from(document.querySelectorAll('.coach-nutrition button')).find(b=>b.textContent.includes('Entwurf speichern')).click()`,
  )
  await waitFor(`document.body.innerText.includes('Gespeichert')`)
  await evaluate(`document.querySelector('.coach-nutrition').scrollIntoView({block:'start'})`)
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true)
  await evaluate(
    `document.querySelector('.coach-nutrition-result').scrollIntoView({block:'start'});window.scrollBy(0,-64)`,
  )
  await screenshot('mobile-nutrition')
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1100, deviceScaleFactor: 1, mobile: false })
  await evaluate(`document.querySelector('.coach-nutrition').scrollIntoView({block:'start'});window.scrollBy(0,-64)`)
  await screenshot('desktop-nutrition')
  await evaluate(
    `document.querySelector('.coach-nutrition-recipes').scrollIntoView({block:'start'});window.scrollBy(0,-64)`,
  )
  await screenshot('desktop-nutrition-recipes')
  await send('Page.reload')
  await waitFor(`document.body.innerText.includes('Rezeptidee 1')`)
  assert.equal(await evaluate(`document.querySelector('[name="maintenance"]').value`), '2400')
  await evaluate(
    `window.__failDay2=true;Array.from(document.querySelectorAll('.coach-nutrition button')).find(b=>b.textContent.includes('Woche · 7')).click()`,
  )
  await waitFor(`document.body.innerText.includes('7/7 Plätze bearbeitet')`)
  assert.equal(await evaluate('window.__nutritionCalls'), 7) // reload reset counter; exactly seven calls
  assert.equal(await evaluate(`document.querySelectorAll('.coach-nutrition-recipes article').length`), 8)
  assert.equal(await evaluate(`document.body.innerText.includes('Testfehler für Mittwoch')`), true)
  await evaluate(
    `Array.from(document.querySelectorAll('.coach-nutrition-recipes article')).find(a=>a.textContent.includes('Testfehler für Mittwoch')).querySelector('button').click()`,
  )
  await waitFor(`!document.body.innerText.includes('Testfehler für Mittwoch')`)
  assert.equal(await evaluate('window.__nutritionCalls'), 8)
  await screenshot('nutrition-week')
  await evaluate(`window.location.hash='#/clients/bob/nutrition'`)
  await waitFor(`document.querySelector('[name="weight"]')?.value===''`)
  assert.equal(await evaluate(`document.querySelectorAll('.coach-nutrition-recipes article').length`), 0)
  await setField('scope', 'clinical', 'select')
  await setField('age', '35')
  assert.equal(
    await evaluate(
      `Array.from(document.querySelectorAll('.coach-nutrition button')).find(b=>b.textContent.includes('Ein Gericht erstellen')).disabled`,
    ),
    true,
  )
  assert.deepEqual(errors, [])
  console.log(`Dashboard browser checks passed. Screenshots: ${artifacts}`)
} catch (error) {
  console.error('Browser acceptance failed:', error, errors)
  throw error
} finally {
  socket?.close()
  browser?.kill()
  server?.httpServer?.closeAllConnections()
  await server?.close()
}
