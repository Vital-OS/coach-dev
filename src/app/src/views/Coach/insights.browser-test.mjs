import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { Buffer } from 'node:buffer'

const pages = await (await fetch('http://127.0.0.1:19238/json')).json()
const ws = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl)
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }))
let seq = 0
const pending = new Map()
const errors = []
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq
    const timer = setTimeout(() => reject(new Error(`CDP timeout: ${method}`)), 10000)
    pending.set(id, {
      resolve: (result) => {
        clearTimeout(timer)
        resolve(result)
      },
      reject: (error) => {
        clearTimeout(timer)
        reject(error)
      },
    })
    ws.send(JSON.stringify({ id, method, params }))
  })
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data)
  if (!msg.id) {
    if (msg.method === 'Page.javascriptDialogOpening')
      send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {})
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push(msg.params.exceptionDetails.text + ': ' + (msg.params.exceptionDetails.exception?.description || ''))
    }
    return
  }
  const waiter = pending.get(msg.id)
  if (!waiter) return
  pending.delete(msg.id)
  msg.error ? waiter.reject(new Error(JSON.stringify(msg.error))) : waiter.resolve(msg.result)
})
await send('Runtime.enable')
await send('Page.enable')

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
  }
  return result.result.value
}
async function wait(expression, label = expression) {
  for (let attempt = 0; attempt < 450; attempt += 1) {
    if (await evaluate(expression)) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`Timed out: ${label}\n${await evaluate('document.body?.innerText')}`)
}
const has = (text) => `document.body?.innerText?.includes(${JSON.stringify(text)})`
async function click(text) {
  const expr = `[...document.querySelectorAll('button')].find((button) => !button.disabled && button.textContent.trim() === ${JSON.stringify(text)})`
  await wait(`!!(${expr})`, `button ${text}`)
  await evaluate(`(${expr}).click()`)
}
async function checkViewport(width, height, mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
  await new Promise((resolve) => setTimeout(resolve, 150))
  assert.equal(
    await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'),
    true,
    `overflow at ${width}px`,
  )
}

try {
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Page.navigate', { url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html' })
  await wait(has('Entwurfsdienst nicht erreichbar'))
  assert.equal(await evaluate(has('Keine offenen Drafts')), false)
  await click('Erneut versuchen')
  await wait(has('Entwurf für Klient A'))
  assert.equal(
    await evaluate(`[...document.querySelectorAll('button')].every((b) => b.getBoundingClientRect().height >= 44)`),
    true,
    'touch targets are at least 44px',
  )
  await click('Freigeben')
  await wait(has('Fehler beim Speichern'))
  assert.equal(await evaluate(has('Bereits entschieden')), false)
  assert.equal(await evaluate(has('Offene Drafts (1)')), true)
  await click('Freigeben')
  await wait(has('Draft freigegeben ✓'))
  await wait(has('Bereits entschieden (1)'))
  await click('Check starten')
  await wait(has('Prüfdienst nicht erreichbar'))
  assert.equal(await evaluate(has('Keine ungeklärte Trainingslücke gefunden')), false)
  await click('Klient B wählen')
  await wait(has('Entwurf für Klient B'))
  assert.equal(await evaluate(has('Entwurf für Klient A')), false)
  assert.equal(await evaluate(has('Bereits entschieden')), false)
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [768, 1024],
    [1024, 768],
  ]) {
    await checkViewport(width, height, true)
  }
  await send('Page.navigate', { url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html?habits' })
  await wait(has('Zyklus konnte nicht geladen werden.'))
  assert.equal(await evaluate(has('Zyklus-Tags')), false)
  await click('Erneut versuchen')
  await wait(has('Zyklus-Tags'))
  await evaluate(`(() => {
    const input = document.querySelector('input[aria-label="Neuer Zyklus-Tag"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Pull');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`)
  await evaluate(`document.querySelector('button[aria-label="Tag hinzufügen"]').click()`)
  await wait(has('Ungespeicherte Änderungen'))
  assert.equal(await evaluate(`window.insightsFixture.calls.filter((c) => c[0] === 'habit-save').length`), 0)
  await click('Änderungen speichern')
  await wait(has('Änderungen konnten nicht gespeichert werden.'))
  assert.equal(await evaluate(has('Ungespeicherte Änderungen')), true)
  await click('Änderungen speichern')
  await wait(has('Keine offenen Änderungen'))
  assert.equal(await evaluate(`window.insightsFixture.calls.filter((c) => c[0] === 'habit-save').length`), 2)
  await evaluate(`document.querySelector('button[aria-label="Pull entfernen"]').click()`)
  await wait(has('Ungespeicherte Änderungen'))
  await click('Verwerfen')
  await wait(has('Keine offenen Änderungen'))
  assert.equal(await evaluate(`!!document.querySelector('button[aria-label="Pull entfernen"]')`), true)
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [768, 1024],
    [1024, 768],
  ])
    await checkViewport(width, height, true)
  assert.deepEqual(
    await evaluate(`(async () => {
    const { snapSet, snapGet, snapDelete, cachedQuery } = await import('/src/lib/db/firestore/clientDataIdb.js');
    const key = 'browser:test:invalidate';
    await snapSet(key, { value: 'cached' });
    let release, started;
    const oldRead = new Promise((resolve) => { release = resolve; });
    const readStarted = new Promise((resolve) => { started = resolve; });
    const published = [];
    let fresh;
    const refreshed = new Promise((resolve) => { fresh = resolve; });
    const listener = (event) => {
      if (event.detail.key !== key) return;
      published.push(event.detail.data.value);
      if (event.detail.data.value === 'fresh') fresh();
    };
    window.addEventListener('vos-coach-cache', listener);
    let reads = 0;
    try {
      const hit = await cachedQuery(key, () => {
        if (++reads === 1) { started(); return oldRead; }
        return { value: 'fresh' };
      });
      await readStarted;
      await snapDelete(key);
      release({ value: 'stale-network' });
      await refreshed;
      return { hit: hit.value, stored: (await snapGet(key)).value, published, reads };
    } finally {
      window.removeEventListener('vos-coach-cache', listener);
      await snapDelete(key);
    }
  })()`),
    { hit: 'cached', stored: 'fresh', published: ['fresh'], reads: 2 },
  )
  await evaluate(`(() => {
    const input = document.querySelector('input[aria-label="Neuer Zyklus-Tag"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Legs');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`)
  await wait(has('Ungespeicherte Änderungen'))
  await send('Page.reload')
  await wait(has('Zyklus konnte nicht geladen werden.'))
  await click('Erneut versuchen')
  await wait(has('Entwurf wiederhergestellt. Die gespeicherte Konfiguration hat sich inzwischen geändert.'))
  assert.equal(await evaluate(`document.querySelector('input[aria-label="Neuer Zyklus-Tag"]').value`), 'Legs')
  assert.equal(await evaluate(`!!document.querySelector('button[aria-label="Pull entfernen"]')`), true)
  await send('Page.reload')
  await wait(has('Zyklus konnte nicht geladen werden.'))
  await click('Erneut versuchen')
  await wait(has('Entwurf wiederhergestellt. Die gespeicherte Konfiguration hat sich inzwischen geändert.'))
  await click('Verwerfen')
  await wait(has('Keine offenen Änderungen'))
  assert.equal(await evaluate(`document.querySelector('input[aria-label="Neuer Zyklus-Tag"]').value`), '')
  assert.equal(await evaluate(`!!document.querySelector('button[aria-label="Pull entfernen"]')`), false)
  assert.equal(await evaluate(`Object.keys(sessionStorage).some((k) => k.startsWith('coach:habit-draft:'))`), false)
  await send('Page.navigate', { url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html?feed' })
  await wait("document.querySelectorAll('textarea').length === 3")
  assert.deepEqual(await evaluate("[...document.querySelectorAll('textarea')].map((n) => n.value)"), [
    'Feedback A',
    'Feedback B',
    'Journal A',
  ])
  await evaluate(`(() => {
    const input = document.querySelector('textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'Neuer Text A');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`)
  await wait("document.querySelector('textarea').value === 'Neuer Text A'")
  assert.deepEqual(await evaluate("[...document.querySelectorAll('textarea')].map((n) => n.value)"), [
    'Neuer Text A',
    'Feedback B',
    'Journal A',
  ])
  await evaluate(`document.querySelectorAll('[data-entry-key]')[0].querySelector('button:last-child').click()`)
  await evaluate(`document.querySelectorAll('[data-entry-key]')[1].querySelector('button:last-child').click()`)
  await wait("document.querySelectorAll('[data-entry-key] button:disabled').length === 2")
  assert.deepEqual(await evaluate("window.insightsFixture.calls.filter((c) => c[0] === 'feedback')"), [
    ['feedback', 'a', 'same-day', 'workout', 'Neuer Text A'],
    ['feedback', 'b', 'same-day', 'workout', 'Feedback B'],
  ])
  await evaluate('window.insightsFixture.feedbackPending.a({ok:true})')
  await wait("document.querySelectorAll('[data-entry-key] button:disabled').length === 1")
  assert.equal(
    await evaluate("document.querySelectorAll('[data-entry-key]')[1].querySelector('button:last-child').disabled"),
    true,
  )
  await evaluate('window.insightsFixture.feedbackPending.b({ok:false})')
  await wait(has('Fehler beim Speichern des Kommentars'))
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [768, 1024],
    [1024, 768],
  ])
    await checkViewport(width, height, true)
  await send('Page.navigate', { url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html?auth' })
  await wait(has('Ungelesen: 0'))
  assert.equal(await evaluate('window.insightsFixture.calls.length'), 0)
  await click('Coach freigeben')
  await wait(has('Ungelesen: 4'))
  assert.equal(await evaluate("window.insightsFixture.calls.filter(c => c[0] === 'watch-unread').length"), 2)
  await click('Abmelden')
  await wait(has('Ungelesen: 0'))
  assert.equal(await evaluate("window.insightsFixture.calls.filter(c => c[0] === 'stop-unread').length"), 2)
  await send('Page.navigate', { url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html?login' })
  await wait(has('Login öffnen'))
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Login öffnen').focus()`)
  await click('Login öffnen')
  await wait(has('ANMELDUNG ERFORDERLICH'))
  assert.equal(await evaluate(has('Demo-Modus')), false)
  assert.equal(await evaluate("document.activeElement?.getAttribute('aria-label')"), 'E-Mail')
  assert.equal(await evaluate("getComputedStyle(document.querySelector('input[type=email]')).fontSize"), '16px')
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [768, 1024],
    [1024, 768],
  ]) {
    await checkViewport(width, height, true)
    assert.equal(
      await evaluate(
        `(() => {const r=document.querySelector('[role=dialog]').getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight;})()`,
      ),
      true,
    )
  }
  await evaluate("[...document.querySelectorAll('[role=dialog] button')].at(-1).focus()")
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  assert.equal(await evaluate("document.activeElement?.getAttribute('aria-label')"), 'Login-Overlay schließen')
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Tab',
    code: 'Tab',
    windowsVirtualKeyCode: 9,
    modifiers: 8,
  })
  assert.equal(
    await evaluate("document.activeElement === [...document.querySelectorAll('[role=dialog] button')].at(-1)"),
    true,
  )
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await wait("!document.querySelector('[role=dialog]')")
  assert.equal(await evaluate('document.activeElement.textContent'), 'Login öffnen')
  await send('Page.navigate', { url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html?inspector' })
  await wait('!!window.selectInspectorExercise')
  await evaluate("window.selectInspectorExercise({id:'exercise-a',name:'Exercise A'})")
  await wait('!!window.insightsFixture.anatomyPending?.["exercise-a"]')
  await evaluate("window.selectInspectorExercise({id:'exercise-b',name:'Exercise B'})")
  await wait('!!window.insightsFixture.anatomyPending?.["exercise-b"]')
  await evaluate("window.insightsFixture.anatomyPending['exercise-a'].resolve({summary:'Lesson A'})")
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(await evaluate('window.inspectorExercise.id'), 'exercise-b')
  assert.equal(await evaluate('!!window.inspectorExercise.lesson'), false)
  await evaluate("window.insightsFixture.anatomyPending['exercise-b'].resolve({summary:'Lesson B'})")
  await wait("window.inspectorExercise.lesson?.summary === 'Lesson B'")
  assert.equal(await evaluate("window.insightsFixture.calls.filter(c=>c[0]==='anatomy').length"), 2)
  await evaluate("window.selectInspectorExercise({id:'exercise-c',name:'Exercise C'})")
  await wait('!!window.insightsFixture.anatomyPending?.["exercise-c"]')
  await evaluate('window.selectInspectorExercise(null)')
  await evaluate("window.insightsFixture.anatomyPending['exercise-c'].resolve({summary:'Lesson C'})")
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(await evaluate('window.inspectorExercise'), null)
  // Saving A must not replace B, including the same catalog ID in another inbox.
  const inspectorItem = (file) => ({
    id: 'shared-exercise',
    name: `Inbox ${file}`,
    file_id: file,
    userId: 'coach-fixture',
    notes: `Notes ${file}`,
    lesson: { summary: `Lesson ${file}` },
  })
  await evaluate(`window.selectInspectorExercise(${JSON.stringify(inspectorItem('a'))})`)
  await wait(has('Inbox a'))
  await evaluate("[...document.querySelectorAll('aside button')].find(b=>b.textContent.trim()==='save').click()")
  await wait("!!window.insightsFixture.inspectorWrites?.['save-exercise']")
  await evaluate(`window.selectInspectorExercise(${JSON.stringify(inspectorItem('b'))})`)
  await wait(has('Inbox b'))
  assert.equal(
    await evaluate(
      "[...document.querySelectorAll('textarea')].find(t=>t.placeholder.startsWith('Eigene Coach')).value",
    ),
    'Notes b',
  )
  await evaluate("window.insightsFixture.inspectorWrites['save-exercise'].resolve({ok:true})")
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(await evaluate('window.inspectorExercise.file_id'), 'b')
  assert.equal(await evaluate(has('Exercise gespeichert')), false)
  // Adapter failures remain errors and leave the selected record unchanged.
  await evaluate(
    `(() => {const t=[...document.querySelectorAll('textarea')].find(t=>t.placeholder.startsWith('Eigene Coach'));Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,'Edited notes B');t.dispatchEvent(new Event('input',{bubbles:true}));})()`,
  )
  await evaluate("[...document.querySelectorAll('aside button')].find(b=>b.textContent.trim()==='save').click()")
  await wait("window.insightsFixture.calls.filter(c=>c[0]==='save-exercise').length===2")
  await evaluate("window.insightsFixture.inspectorWrites['save-exercise'].resolve({ok:false})")
  await wait(has('Exercise Save fehlgeschlagen'))
  assert.equal(
    await evaluate(
      "[...document.querySelectorAll('textarea')].find(t=>t.placeholder.startsWith('Eigene Coach')).value",
    ),
    'Edited notes B',
  )
  assert.equal(await evaluate('window.inspectorExercise.notes'), 'Notes b')
  await evaluate('document.querySelector(\'[aria-label="Coach-Notizen speichern"]\').click()')
  await wait("window.insightsFixture.calls.filter(c=>c[0]==='save-exercise').length===3")
  await evaluate("window.insightsFixture.inspectorWrites['save-exercise'].resolve({ok:true})")
  await wait("window.inspectorExercise.notes==='Edited notes B'")
  await click('Freigeben')
  await wait('!!window.insightsFixture.inspectorWrites.approve')
  await evaluate('window.insightsFixture.inspectorWrites.approve.resolve({ok:false})')
  await wait(has('Freigabe fehlgeschlagen'))
  assert.equal(await evaluate('window.inspectorExercise.status'), undefined)
  await click('Verwerfen')
  await wait('!!window.insightsFixture.inspectorWrites.delete')
  await evaluate('window.insightsFixture.inspectorWrites.delete.resolve({ok:false})')
  await wait(has('Verwerfen fehlgeschlagen'))
  assert.equal(await evaluate('window.inspectorExercise.status'), undefined)
  await evaluate('document.querySelector(\'[aria-label="Coach Sheet speichern"]\').click()')
  await wait("!!window.insightsFixture.inspectorWrites['save-anatomy']")
  await evaluate("window.insightsFixture.inspectorWrites['save-anatomy'].resolve({ok:false})")
  await wait(has('Coach Sheet Save fehlgeschlagen'))
  assert.equal(await evaluate('window.inspectorExercise.lesson.summary'), 'Lesson b')
  await evaluate('document.querySelector(\'[aria-label="Coach Sheet speichern"]\').click()')
  await wait("window.insightsFixture.calls.filter(c=>c[0]==='save-anatomy').length===2")
  await evaluate(
    "window.insightsFixture.inspectorWrites['save-anatomy'].resolve({ok:true,lesson:{summary:'Saved lesson B'}})",
  )
  await wait("window.inspectorExercise.lesson.summary==='Saved lesson B'")
  await wait(has('Coach Sheet gespeichert'))
  await evaluate('document.querySelector(\'[aria-label="Coach-Notizen speichern"]\').click()')
  await wait("window.insightsFixture.calls.filter(c=>c[0]==='save-exercise').length===4")
  await evaluate('window.selectInspectorExercise(null)')
  await evaluate("window.insightsFixture.inspectorWrites['save-exercise'].resolve({ok:true})")
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(await evaluate('window.inspectorExercise'), null)
  await send('Page.navigate', { url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html?clients' })
  await wait(has('Klienten konnten nicht geladen werden.'))
  assert.equal(await evaluate(has('Keine Nutzer')), false)
  await evaluate('window.insightsFixture.profilesFail=false')
  await click('Erneut versuchen')
  await wait(has('Anna'))
  assert.equal(await evaluate(has('Klienten konnten nicht geladen werden.')), false)
  await evaluate(
    "window.dispatchEvent(new CustomEvent('vos-coach-cache-error',{detail:{key:'profiles:all',message:'offline'}}))",
  )
  await wait(has('Gespeicherter Stand wird angezeigt.'))
  assert.equal(await evaluate(has('Anna')), true)
  await evaluate('window.insightsFixture.profilesDeferred=true')
  await click('Erneut versuchen')
  await wait('!!window.insightsFixture.resolveProfiles')
  assert.equal(await evaluate(has('Anna')), true, 'retains the client panel during refresh')
  await evaluate(
    "window.insightsFixture.profilesDeferred=false;window.insightsFixture.resolveProfiles({a:{displayName:'Anna'}})",
  )
  // Complete cache refresh clears the background failure while preserving the list.
  await evaluate(
    "window.dispatchEvent(new CustomEvent('vos-coach-cache',{detail:{key:'profiles:all',data:{a:{displayName:'Anna'}}}}))",
  )
  await wait("!document.body.innerText.includes('Gespeicherter Stand wird angezeigt.')")
  assert.equal(await evaluate(has('Anna')), true)
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [768, 1024],
    [1024, 768],
  ])
    await checkViewport(width, height, true)
  assert.deepEqual(
    await evaluate(`(async()=>{
    const {snapSet,snapGet,snapDelete,cachedQuery}=await import('/src/lib/db/firestore/clientDataIdb.js');
    const key='browser:profiles:refresh-error';
    await snapSet(key,{a:{displayName:'Anna'}});
    let fail;
    const failed=new Promise(resolve=>{fail=resolve;});
    const listener=(e)=>{if(e.detail.key===key)fail(e.detail.message);};
    window.addEventListener('vos-coach-cache-error',listener);
    try {
      const hit=await cachedQuery(key,async()=>{throw new Error('discovery offline');});
      const error=await failed;
      return {hit,stored:await snapGet(key),error};
    } finally {window.removeEventListener('vos-coach-cache-error',listener);await snapDelete(key);}
  })()`),
    { hit: { a: { displayName: 'Anna' } }, stored: { a: { displayName: 'Anna' } }, error: 'discovery offline' },
  )
  await send('Page.navigate', { url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html?clients&status' })
  await wait(has('Klienten konnten nicht geladen werden.'))
  await evaluate('window.insightsFixture.profilesFail=false')
  await click('Erneut versuchen')
  await wait(has('Anna'))
  await click('Verwalten')
  const statusButton = (name) =>
    `[...document.querySelectorAll('li')].find(li=>li.innerText.includes(${JSON.stringify(name)}))?.querySelectorAll('button')`
  const setClientStatus = async (name, label) =>
    evaluate(`[...(${statusButton(name)})].find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`)
  await setClientStatus('Anna', 'Klient')
  await setClientStatus('Ben', 'Klient')
  await wait('!!window.insightsFixture.profileWrites?.a && !!window.insightsFixture.profileWrites?.b')
  assert.equal(await evaluate("document.querySelectorAll('li button:disabled').length"), 6)
  await evaluate(
    "window.dispatchEvent(new CustomEvent('vos-coach-cache',{detail:{key:'profiles:all',data:{a:{displayName:'Anna'},b:{displayName:'Ben'}}}}))",
  )
  assert.equal(
    await evaluate("[...document.querySelectorAll('li button[aria-pressed=true]')].every(b=>b.textContent==='Klient')"),
    true,
  )
  await evaluate('window.insightsFixture.profileWrites.a.resolve(true)')
  await wait("document.querySelectorAll('li button:disabled').length===3")
  await setClientStatus('Anna', 'Freund/Test')
  await evaluate('window.insightsFixture.profileWrites.a.resolve(false)')
  await wait(has('Anna: Auswahl konnte nicht gespeichert werden.'))
  assert.equal(await evaluate("document.querySelectorAll('li button:disabled').length"), 3)
  assert.equal(
    await evaluate(
      "[...document.querySelectorAll('li')].find(li=>li.innerText.includes('Anna')).querySelector('[aria-pressed=true]').textContent",
    ),
    'Klient',
  )
  await evaluate('window.insightsFixture.profileWrites.b.resolve(true)')
  await wait("document.querySelectorAll('li button:disabled').length===0")
  // Start hiding the selected client, then select someone else before save resolves.
  await evaluate(
    "[...document.querySelectorAll('li')].find(li=>li.innerText.includes('Ben')).querySelector('button').click()",
  )
  await wait("location.hash.includes('/b')")
  await setClientStatus('Ben', 'Ausgeblendet')
  await evaluate(
    "[...document.querySelectorAll('li')].find(li=>li.innerText.includes('Anna')).querySelector('button').click()",
  )
  await wait("location.hash.includes('/a')")
  await evaluate('window.insightsFixture.profileWrites.b.resolve(true)')
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(await evaluate("location.hash.includes('/a')"), true)
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [768, 1024],
    [1024, 768],
  ])
    await checkViewport(width, height, true)
  await send('Page.navigate', { url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html?rotation' })
  await wait("!!window.insightsFixture?.rotationPending?.['Klient A']")
  await click('Klient B wählen')
  await wait("!!window.insightsFixture?.rotationPending?.['Klient B']")
  await evaluate("window.insightsFixture.rotationPending['Klient B'].resolve({workouts:[{id:'b-workout'}]})")
  await wait(has('b-workout'))
  await evaluate("window.insightsFixture.rotationPending['Klient A'].resolve({workouts:[{id:'a-workout'}]})")
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(
    await evaluate("document.querySelector('[aria-label=Trainingsdaten]').textContent"),
    '[{"id":"b-workout"}]',
  )
  await click('Trainingsdaten aktualisieren')
  await evaluate(
    "window.insightsFixture.rotationPending['Klient B'].reject(new Error('Trainingsdaten nicht erreichbar'))",
  )
  await wait(has('Trainingsdaten nicht erreichbar'))
  assert.equal(await evaluate(has('b-workout')), true)
  await click('Erneut versuchen')
  await evaluate("window.insightsFixture.rotationPending['Klient B'].resolve({workouts:[{id:'b-retry'}]})")
  await wait(has('b-retry'))
  assert.equal(await evaluate(has('Trainingsdaten nicht erreichbar')), false)
  // Two same-client refreshes must keep the newest response.
  await click('Trainingsdaten aktualisieren')
  await evaluate("window.oldRotationRefresh=window.insightsFixture?.rotationPending?.['Klient B']")
  await click('Trainingsdaten aktualisieren')
  await evaluate("window.insightsFixture.rotationPending['Klient B'].resolve({workouts:[{id:'b-newest'}]})")
  await wait(has('b-newest'))
  await evaluate("window.oldRotationRefresh.resolve({workouts:[{id:'b-outdated'}]})")
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(await evaluate(has('b-outdated')), false)
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [768, 1024],
    [1024, 768],
  ])
    await checkViewport(width, height, true)
  await send('Page.navigate', { url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html?feed&feedFailure' })
  await wait(has('Verlauf konnte nicht geladen werden.'))
  assert.equal(await evaluate(has('Keine Workouts')), false)
  await evaluate('window.insightsFixture.feedFail=false')
  await click('Erneut versuchen')
  await wait("document.querySelectorAll('[data-entry-key]').length===3")
  await evaluate("window.dispatchEvent(new CustomEvent('vos-coach-cache-error',{detail:{key:'feed:global:50'}}))")
  await wait(has('Verlauf konnte nicht aktualisiert werden.'))
  assert.equal(await evaluate("document.querySelectorAll('[data-entry-key]').length"), 3)
  await evaluate(
    "window.dispatchEvent(new CustomEvent('vos-coach-cache',{detail:{key:'profiles:all',data:{a:{displayName:'Anna'},b:{displayName:'Ben'}}}}))",
  )
  assert.equal(
    await evaluate(has('Verlauf konnte nicht aktualisiert werden.')),
    true,
    'profile success must not clear a feed failure',
  )
  await evaluate(
    "window.dispatchEvent(new CustomEvent('vos-coach-cache',{detail:{key:'feed:client:other:100',data:[]}}))",
  )
  assert.equal(
    await evaluate("document.querySelectorAll('[data-entry-key]').length"),
    3,
    'unrelated feed event ignored',
  )
  await click('Erneut versuchen')
  await wait("!document.body.innerText.includes('Verlauf konnte nicht aktualisiert werden.')")
  assert.equal(await evaluate("document.querySelectorAll('[data-entry-key]').length"), 3)
  await send('Page.navigate', { url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html?feed&slowProfiles' })
  await wait('!!window.insightsFixture?.resolveProfiles')
  await evaluate("window.dispatchEvent(new CustomEvent('vos-coach-cache-error',{detail:{key:'feed:global:50'}}))")
  await evaluate("window.insightsFixture.resolveProfiles({a:{displayName:'Anna'}})")
  await wait(has('Verlauf konnte nicht aktualisiert werden.'))
  assert.equal(
    await evaluate("document.querySelectorAll('[data-entry-key]').length"),
    3,
    'slower profile read must not clear an earlier refresh failure',
  )
  await send('Page.navigate', {
    url: 'http://127.0.0.1:15918/src/views/Coach/insights.browser.html?feed&slowProfiles&fresh',
  })
  await wait('!!window.insightsFixture?.resolveProfiles')
  await evaluate(
    "window.dispatchEvent(new CustomEvent('vos-coach-cache',{detail:{key:'feed:global:50',data:[{id:'fresh-session',userId:'a',type:'workout',date:'2026-11-14',coachFeedback:'Fresh feedback'}]}}))",
  )
  await wait("document.querySelector('textarea')?.value==='Fresh feedback'")
  await evaluate("window.insightsFixture.resolveProfiles({a:{displayName:'Anna'}})")
  await new Promise((resolve) => setTimeout(resolve, 100))
  assert.equal(
    await evaluate("document.querySelectorAll('[data-entry-key]').length"),
    1,
    'late initial cache result must not replace a fresh feed event',
  )
  assert.equal(await evaluate("document.querySelector('textarea')?.value"), 'Fresh feedback')
  const deepLink = '#/clients/client-a/trainingplan?plan=plan-a&date=2026-11-12'
  await send('Page.navigate', { url: `http://coach.localhost:15918/coach-shell.html${deepLink}` })
  await wait("!!document.querySelector('iframe')?.contentDocument?.querySelector('h1')")
  assert.equal(await evaluate("document.querySelector('iframe').contentWindow.location.hash"), deepLink)
  assert.equal(await evaluate('document.querySelector(\'a[target="_blank"]\').hash'), deepLink)
  await evaluate("document.querySelector('iframe').contentDocument.querySelector('a').click()")
  await wait("location.hash === '#/clients/client-b/messages'")
  assert.equal(await evaluate('document.querySelector(\'a[target="_blank"]\').hash'), '#/clients/client-b/messages')
  await evaluate("location.hash = '#/catalog'")
  await wait("document.querySelector('iframe').contentWindow.location.hash === '#/catalog'")
  await evaluate('history.back()')
  await wait(
    "location.hash === '#/clients/client-b/messages' && document.querySelector('iframe').contentWindow.location.hash === '#/clients/client-b/messages'",
  )
  await evaluate('history.forward()')
  await wait(
    "location.hash === '#/catalog' && document.querySelector('iframe').contentWindow.location.hash === '#/catalog'",
  )
  await send('Page.reload')
  await wait("document.querySelector('iframe')?.contentWindow.location.hash === '#/catalog'")
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  await writeFile('/tmp/coach-insights-browser.png', Buffer.from(shot.data, 'base64'))
  assert.deepEqual(errors, [])
  console.log(
    'PASS: concurrent client status saves and late-hide navigation isolated; profiles cold failure/retry and cached refresh preserve clients; inspector read/write responses isolated on switch and close; failed notes/lesson/approve/reject results remain errors; successful lesson save; habit draft reload, conflict notice and discard; real Vue shell deep links, iframe navigation, direct-open URL and reload; duplicate feed IDs isolated across clients and collections; concurrent feedback saves and failures; habit load retry, explicit save, failed save, successful save and discard;  retry, failed and successful review, failed gap check, client switch; no overflow at 390/844/768/1024px; no runtime exceptions.',
  )
} finally {
  ws.close()
}
