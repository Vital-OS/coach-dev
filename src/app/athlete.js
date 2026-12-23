/* global document, FormData, location, localStorage, structuredClone, confirm, scrollTo */
import { watchDay, openTasks } from './athleteData.js'
import { updateDoc, deleteDoc } from 'firebase/firestore'
let daily = {},
  cloud = [],
  sync = false,
  cloudState = 'Konto wird geladen …',
  localOnly
const records = () => collection(db, 'journal', uid, 'portalEntries')
function mergeEntries() {
  const habits = cloud.filter((x) => x.kind === 'habit')
  local = {
    ...localOnly,
    logs: [...cloud.filter((x) => x.kind === 'log'), ...localOnly.logs].sort((a, b) => b.day.localeCompare(a.day)),
    hab: [...localOnly.hab, ...habits.map((h) => h.text)],
    ticks: structuredClone(localOnly.ticks),
  }
  habits.forEach((h, i) => {
    for (const [d, checked] of Object.entries(h.days || {}))
      if (checked) (local.ticks[d] ??= []).push(localOnly.hab.length + i)
  })
  render()
}
function cloudWrite(promise) {
  cloudState = 'Synchronisierung läuft …'
  render()
  promise.then(
    () => {
      cloudState = ''
      render()
    },
    () => {
      cloudState = 'Speichern fehlgeschlagen. Bitte erneut versuchen.'
      render()
    },
  )
}
import { initializeApp } from 'firebase/app'
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  browserSessionPersistence,
  setPersistence,
} from 'firebase/auth'
import {
  getFirestore,
  collection,
  doc,
  query,
  orderBy,
  limit,
  onSnapshot,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore'
import { config } from './firebase.config.js'
const app = initializeApp(config, 'athlete'),
  auth = getAuth(app),
  db = getFirestore(app)
const $ = (q) => document.querySelector(q),
  dlg = $('dialog'),
  form = $('dialog form')
const esc = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const iso = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Vienna' })
const date = (d) => new Date(d + 'T12:00Z'),
  plus = (d, n) => new Date(+date(d) + 86400000 * n).toISOString().slice(0, 10)
const fmt = (d) => date(d).toLocaleDateString('de-AT', { day: 'numeric', month: 'long', year: 'numeric' })
const monday = (d) => plus(d, -((date(d).getUTCDay() + 6) % 7))
const tabs = ['Übersicht', 'Trainingsplan', 'Journal', 'Fortschritt', 'Betreuung'],
  cats = ['Fitness', 'Ernährung', 'Meditation', 'Memoirs', 'Regeneration', 'Gewohnheiten']
let uid,
  key,
  user,
  local,
  plans = [],
  selected = '',
  messages = [],
  completed = [],
  page = 0,
  day = iso(),
  filter = '',
  stop = [],
  stopDone,
  planState = 'Freigaben werden geladen …',
  msgState = 'Nachrichten werden geladen …',
  doneState = '',
  busy = false
const current = () => plans.find((p) => p.id === selected)
const showError = (text) => ($('#status').textContent = text)
async function login(fn) {
  try {
    showError('Anmeldung läuft …')
    await fn()
  } catch (e) {
    showError(
      e.code === 'auth/unauthorized-domain'
        ? 'Diese Adresse ist für Google noch nicht freigegeben.'
        : e.code === 'auth/network-request-failed'
          ? 'Verbindung fehlgeschlagen. Bitte erneut versuchen.'
          : 'Anmeldung fehlgeschlagen. Prüfe Konto und Anmeldemethode.',
    )
  }
}
async function start() {
  await setPersistence(auth, browserSessionPersistence)
  $('#signin').onsubmit = (e) => {
    e.preventDefault()
    const f = new FormData(e.target)
    login(() => signInWithEmailAndPassword(auth, f.get('email'), f.get('password')))
  }
  $('#google').onclick = () => login(() => signInWithPopup(auth, new GoogleAuthProvider()))
  $('#logout').onclick = async () => {
    await signOut(auth)
    location.reload()
  }
  onAuthStateChanged(auth, (u) => {
    if (uid && u?.uid !== uid) {
      stop.forEach((f) => f())
      stopDone?.()
      dlg.close()
      $('main').replaceChildren()
      location.reload()
      return
    }
    if (!u) {
      showError('Nur für bestehende Konten. Die Anmeldung gilt für diese Sitzung.')
      $('#google').disabled = $('#signin button').disabled = false
      return
    }
    if (uid) return
    user = u
    uid = u.uid
    key = 'athlete.v1.' + uid
    localOnly = JSON.parse(localStorage.getItem(key) || 'null') || {
      logs: [],
      hab: [],
      ticks: {},
      next: '',
      questions: [],
    }
    sync = localStorage.getItem(key + '.sync') === 'yes'
    mergeEntries()
    stop.push(
      watchDay(db, uid, iso(), (name, status) => {
        daily[name] = status
        render()
      }),
    )
    stop.push(
      onSnapshot(
        records(),
        { includeMetadataChanges: true },
        (snap) => {
          cloud = snap.docs
            .map((d) => ({ ...d.data(), id: d.id }))
            .filter(
              (x) =>
                typeof x.text === 'string' &&
                (x.kind === 'habit' || (x.kind === 'log' && /^\d{4}-\d{2}-\d{2}$/.test(x.day))),
            )
          cloudState = snap.metadata.hasPendingWrites
            ? 'Speicherung ausstehend'
            : snap.metadata.fromCache
              ? 'Lokaler Kontostand'
              : ''
          mergeEntries()
        },
        () => {
          cloud = []
          cloudState = 'Kontodaten nicht verfügbar'
          mergeEntries()
        },
      ),
    )
    $('header').hidden = false
    render()
    stop.push(
      onSnapshot(
        collection(db, 'fitness', uid, 'macrocycles'),
        (snap) => {
          plans = snap.docs
            .map((d) => {
              const x = d.data()
              return { id: d.id, version: x.headVersion, start: x.createdAt, at: x.publishedAt, data: x.published }
            })
            .filter((p) => p.data && Array.isArray(p.data.routines) && p.version > 0)
            .sort((a, b) => String(b.at).localeCompare(String(a.at)))
          planState = plans.length
            ? ''
            : 'Noch kein Plan freigegeben. Dein Coach kann dir einen Plan über das verbundene Konto bereitstellen.'
          choose(current()?.id || plans[0]?.id || '')
        },
        () => {
          plans = []
          planState = 'Plan konnte nicht geladen werden. Bitte Zugriffsrechte prüfen.'
          choose('')
        },
      ),
    )
    stop.push(
      onSnapshot(
        query(collection(db, 'coachConversations', uid, 'messages'), orderBy('createdAt', 'desc'), limit(100)),
        { includeMetadataChanges: true },
        (snap) => {
          messages = snap.docs.map((d) => ({ ...d.data(), id: d.id, pending: d.metadata.hasPendingWrites }))
          msgState = snap.metadata.fromCache ? 'Verbindung wird abgeglichen …' : ''
          render()
        },
        () => {
          messages = []
          msgState = 'Gespräch nicht verfügbar. Freigabe prüfen.'
          render()
        },
      ),
    )
  })
}
function choose(id) {
  if (selected !== id) {
    stopDone?.()
    selected = id
    completed = []
    doneState = ''
    if (id) {
      doneState = 'Abschlüsse werden geladen …'
      stopDone = onSnapshot(
        collection(db, 'fitness', uid, 'macrocycles', id, 'completions'),
        (snap) => {
          if (id !== selected) return
          completed = snap.docs
            .map((d) => d.data())
            .filter((x) => Number.isFinite(Date.parse(x.completedAt)))
            .sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt))
          doneState = ''
          render()
        },
        () => {
          doneState = 'Abschlüsse nicht verfügbar.'
          render()
        },
      )
    }
  }
  render()
}
function persist() {
  localStorage.setItem(key, JSON.stringify(localOnly))
  mergeEntries()
}
const btn = (a, t, c = 'outline') => `<button class="${c}" data-action="${a}">${esc(t)}</button>`
const card = (html) => '<section class="card pad stack">' + html + '</section>'
function schedule(p) {
  const now = iso(),
    start = Number.isFinite(Date.parse(p.start)) ? iso(new Date(p.start)) : null
  const week = start ? Math.floor((date(now) - date(start)) / 604800000) + 1 : null
  let n = 0
  const phase = week && p.data.microcycles?.find((c) => (n += Number(c.weeks)) >= week)
  const routines = p.data.routines,
    last = completed.at(-1),
    rest = routines.find((r) => r.id === last?.routineId)?.restHoursAfter || 0
  const until = last ? Date.parse(last.completedAt) + rest * 3600000 : 0
  return { week, phase, until, next: routines.length ? completed.length % routines.length : -1 }
}
function planView(p) {
  if (!p) return card('<h2>Dein Trainingsplan</h2><p>' + planState + '</p>' + btn('question', 'Coach fragen'))
  const { week, phase, next, until } = schedule(p),
    data = p.data,
    ended = week > data.totalWeeks
  const label = ended
    ? 'Planzeitraum beendet'
    : week > 0
      ? 'Woche ' + week + ' von ' + data.totalWeeks
      : 'Planübersicht'
  const select =
    plans.length > 1
      ? '<label>Freigegebener Plan<select id=plans>' +
        plans
          .map((v, i) => `<option value="${i}" ${v.id === selected ? 'selected' : ''}>${esc(v.data.name)}</option>`)
          .join('') +
        '</select></label>'
      : ''
  return `<section class=card><div class=hero><span class=pill>${esc(label)} · Version ${esc(p.version)}</span><h2>${esc(data.name)}</h2>${esc(phase?.name || phase?.label || '')}</div><div class="pad stack">${select}<p class=entry>${esc(data.description)}</p><h2>${ended ? 'Einheiten' : 'Trainingsfolge'}</h2>${doneState ? '<small>' + doneState + '</small>' : ''}${until > Date.now() ? '<p class=notice>Regeneration bis ' + new Date(until).toLocaleString('de-AT') + '</p>' : ''}${data.routines.map((r, j) => `<details class=bubble ${j === next && !ended && !doneState ? 'open' : ''}><summary><b>${esc(r.label || 'Einheit ' + (j + 1))}</b> ${j === next && !ended && !doneState ? '<span class=counter>Als Nächstes</span>' : ''}</summary>${(r.exercises || []).map((e) => '<p>' + esc(e.name || e.exerciseName || e.label || e.exerciseId || e.id || 'Übung') + ' · ' + esc(Array.isArray(e.sets) ? e.sets.length + ' Sätze' : e.sets ? e.sets + ' Sätze' : '') + ' ' + esc(e.reps || e.targetReps || '') + '</p>').join('')}${btn('complete' + j, 'Training abschließen')}</details>`).join('') || 'Keine Einheiten in dieser Version.'}</div></section>`
}
function render() {
  if (!uid) return
  $('nav').innerHTML = tabs
    .map((t, i) => `<button class="${page === i ? 'active' : ''}" data-go="${i}">${t}</button>`)
    .join('')
  const p = current(),
    last = messages.find((m) => m.senderRole === 'coach'),
    ticks = local.ticks[day] || [],
    open = local.questions.filter((q) => !q.done)
  const tasks = openTasks(messages)
  const assignments = card(
    '<h2>Aufgaben vom Coach</h2>' +
      tasks.map((m) => '<p>' + esc(m.body.slice(10)) + '</p>' + btn('task' + m.id, 'Erledigt melden')).join('') +
      '<small>' +
      esc(msgState || 'Aus den letzten 100 Nachrichten') +
      '</small>',
  )
  const overview = card(
    '<h2>Heute in VitalOS</h2>' +
      ['Fitness', 'Fuel', 'Relax', 'Memoirs']
        .map((n) => '<p>' + n + ' · ' + esc(daily[n] || 'Lädt …') + '</p>')
        .join(''),
  )
  const privacy = card(
    '<h2>Speicherort für neue Einträge</h2>' +
      btn('sync', sync ? 'VitalOS-Konto · lokal speichern' : 'Dieser Browser · Konto aktivieren') +
      '<p>Bestehende Einträge bleiben am bisherigen Speicherort. ' +
      esc(cloudState) +
      '</p>',
  )
  const coach = card(
    '<h2>Deine Betreuung</h2><div class=soft><small>Nächster Check-in · persönliche Erinnerung</small><h3>' +
      (local.next ? fmt(local.next) : 'Termin vereinbaren') +
      '</h3>' +
      btn('check', 'Check-in schreiben', 'primary') +
      '</div>' +
      btn('next', 'Termin eintragen') +
      '<h3>Letzte Coach-Nachricht</h3><p class=entry>' +
      esc(last?.body || msgState || 'Noch keine Nachricht.') +
      '</p>' +
      btn('care', 'Rückfragen · ' + open.length + ' offen'),
  )
  const days = Array.from({ length: 7 }, (_, i) => plus(monday(day), i))
  const habits = card(
    `<div class=row><h2>Gewohnheiten</h2>${btn('habit', 'Hinzufügen')}</div><label>Tag<input type=date id=day max="${iso()}" value="${day}"></label><div class=days>${days.map((d, i) => `<button data-day="${d}" class="${day === d ? 'sel' : ''}" ${d > iso() ? 'disabled' : ''}>${'Mo Di Mi Do Fr Sa So'.split(' ')[i]}<span>${date(d).getUTCDate()}</span></button>`).join('')}</div>${local.hab.map((h, i) => btn('tick' + i, (ticks.includes(i) ? '✓ ' : '○ ') + h + (i >= localOnly.hab.length ? ' · Konto' : ' · Lokal'), 'habit')).join('') || 'Lege deine erste Gewohnheit an.'}`,
  )
  const log = card(
    '<h2>Smart Logging</h2><small>Neue Einträge: ' +
      (sync ? 'VitalOS-Konto' : 'dieser Browser') +
      '. Nur selbst verfasste Nachrichten gehen an den Coach.</small><div class=items>' +
      cats.map((v, i) => btn('log' + i, v, '')).join('') +
      '</div>' +
      btn('log', 'Freitext erfassen'),
  )
  const journal = card(
    '<h2>Dein Journal</h2><div class=items>' +
      ['', ...cats].map((v, i) => btn('filter' + i, v || 'Alle', filter === v ? 'on' : '')).join('') +
      '</div>' +
      (local.logs
        .filter((l) => !filter || l.cat === filter)
        .map(
          (l) =>
            '<div class=entry><small>' +
            fmt(l.day) +
            (l.id ? ' · Konto · ' : ' · Lokal · ') +
            esc(l.cat) +
            '</small><p>' +
            esc(l.text) +
            '</p>' +
            btn('delete' + local.logs.indexOf(l), 'Löschen', 'link') +
            '</div>',
        )
        .join('') || 'Noch keine Einträge.'),
  )
  const progress =
    card(
      '<h2>Training · ' +
        esc(p?.data.name || '') +
        '</h2><p>' +
        esc(planState || doneState || completed.length + ' abgeschlossene Einheiten') +
        '</p>' +
        completed
          .slice(-20)
          .reverse()
          .map(
            (c) =>
              '<div>' +
              fmt(iso(new Date(c.completedAt))) +
              ' · ' +
              esc(p?.data.routines.find((r) => r.id === c.routineId)?.label || 'Einheit') +
              '</div>',
          )
          .join(''),
    ) +
    card(
      '<h2>Letzte 14 Tage</h2>' +
        cats
          .map(
            (c) =>
              '<p>' + c + ' · ' + local.logs.filter((l) => l.cat === c && l.day >= plus(iso(), -13)).length + '</p>',
          )
          .join('') +
        '<p>' +
        Object.entries(local.ticks)
          .filter(([d]) => d >= plus(iso(), -13))
          .reduce((n, [, t]) => n + t.length, 0) +
        ' Gewohnheiten erledigt</p>',
    )
  const conversation =
    card(
      '<h2>Gespräch mit deinem Coach</h2><div class=items>' +
        btn('question', 'Frage stellen') +
        btn('message', 'Nachricht schreiben') +
        '</div><small>' +
        esc(msgState || 'Letzte 100 Nachrichten') +
        '</small>' +
        messages
          .map(
            (m) =>
              `<div class="bubble entry ${m.senderRole === 'client' ? 'mine' : ''}"><small>${m.senderRole === 'client' ? 'Du' : 'Coach'} · ${m.pending ? 'Wird gesendet …' : esc(m.createdAt?.toDate?.().toLocaleString('de-AT'))} ${m.plan ? esc(m.plan.name) + ' · v' + esc(m.plan.version) : ''}</small><p>${esc(m.body)}</p></div>`,
          )
          .join(''),
    ) +
    '<div class=stack>' +
    coach +
    card(
      '<h2>Offene Fragen auf diesem Gerät</h2>' +
        (open
          .map(
            (q) =>
              '<p class=entry>' +
              esc(q.text) +
              '</p>' +
              btn('resolve' + local.questions.indexOf(q), 'Als geklärt markieren'),
          )
          .join('') || 'Keine offenen Fragen.'),
    ) +
    '</div>'
  $('main').innerHTML =
    `<div class="intro row"><div><small>${fmt(iso())} · ${esc(user.email || 'VitalOS')}</small><h1>${page ? tabs[page] : 'Hallo' + (user.displayName ? ', ' + esc(user.displayName.split(' ')[0]) : '') + '!'}</h1></div>${btn('log', '＋ Neuer Eintrag', 'primary')}</div><div class=grid>${[assignments + planView(p) + coach + overview + privacy + habits + log, planView(p) + coach, privacy + journal + log, progress, conversation][page]}</div><p class="sep muted">Plan und Nachrichten über VitalOS · Erinnerungen und offene Fragen nur in diesem Browser</p>`
}
function modal(title, html, fn, label = 'Speichern') {
  $('#title').textContent = title
  $('#err').textContent = ''
  form.innerHTML = html + '<button class=primary>' + label + '</button>'
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (busy) return
    busy = true
    e.submitter.disabled = true
    $('#err').textContent = 'Speicherung läuft …'
    try {
      if (auth.currentUser?.uid !== uid) throw Error()
      await fn(Object.fromEntries(new FormData(form)))
      dlg.close()
    } catch {
      $('#err').textContent = 'Speichern fehlgeschlagen. Verbindung und Freigabe prüfen.'
    } finally {
      busy = false
      e.submitter.disabled = false
    }
  }
  dlg.showModal()
}
const area = '<textarea name=text required maxlength=3900 placeholder="Deine Notiz"></textarea>'
function compose(type) {
  const p = current(),
    label = { check: 'Check-in', question: 'Rückfrage', message: 'Nachricht' }[type]
  modal(
    label,
    (type === 'check' ? '<p>Was hat sich seit der letzten Rückmeldung verändert? Was möchtest du anpassen?</p>' : '') +
      area +
      '<small>Nur dieser Text und der angezeigte Planbezug werden an deinen Coach gesendet. ' +
      esc(p ? p.data.name + ' · v' + p.version : 'Ohne Planbezug') +
      '</small>',
    async (a) => {
      const text = a.text.trim()
      if (!text) throw Error()
      const ref = doc(collection(db, 'coachConversations', uid, 'messages'))
      await setDoc(ref, {
        senderUid: uid,
        senderRole: 'client',
        body: label + ' · ' + text,
        createdAt: serverTimestamp(),
        plan: p ? { id: p.id, name: p.data.name || 'Plan', version: p.version } : null,
      })
      if (type === 'question') local.questions.unshift({ text, done: false })
      page = 4
      persist()
    },
    'An Coach senden',
  )
}
function act(a) {
  const i = Number(a.match(/\d+$/)?.[0]),
    p = current()
  if (a === 'sync') {
    if (
      !sync &&
      !confirm(
        'Neue Notizen und Gewohnheiten im persönlichen VitalOS-Konto speichern? Bisherige lokale Daten bleiben auf diesem Gerät.',
      )
    )
      return
    sync = !sync
    localStorage.setItem(key + '.sync', sync ? 'yes' : 'no')
    render()
  }
  if (a.startsWith('task')) {
    const m = openTasks(messages).find((x) => x.id === a.slice(4))
    if (!m) return
    modal(
      'Erledigt melden',
      '<p>' + esc(m.body.slice(10)) + '</p>',
      async () =>
        setDoc(doc(db, 'coachConversations', uid, 'messages', 'done_' + m.id), {
          body: 'Erledigt · ' + m.id + ' · ' + m.body.slice(10, 3700),
          senderUid: uid,
          senderRole: 'client',
          createdAt: serverTimestamp(),
          plan: m.plan || null,
        }),
      'An Coach senden',
    )
  }
  if (a === 'care') {
    page = 4
    render()
    scrollTo(0, 0)
  }
  if (['question', 'message', 'check'].includes(a)) compose(a)
  if (a === 'next')
    modal(
      'Nächster Check-in',
      '<input required name=d type=date min="' + iso() + '" value="' + local.next + '">',
      (v) => {
        localOnly.next = v.d
        persist()
      },
    )
  if (a === 'habit')
    modal(
      'Gewohnheit',
      '<input name=text required maxlength=80 placeholder="Zum Beispiel morgens meditieren">',
      (v) => {
        if (sync) return setDoc(doc(records()), { kind: 'habit', text: v.text, days: {} })
        localOnly.hab.push(v.text)
        persist()
      },
    )
  if (a.startsWith('tick')) {
    const h = cloud.filter((x) => x.kind === 'habit')[i - localOnly.hab.length]
    if (h) return cloudWrite(updateDoc(doc(records(), h.id), { ['days.' + day]: !h.days?.[day] }))
    let t = localOnly.ticks[day] || []
    localOnly.ticks[day] = t.includes(i) ? t.filter((j) => j !== i) : [...t, i]
    persist()
  }
  if (a.startsWith('resolve')) {
    local.questions[i].done = true
    persist()
  }
  if (a.startsWith('delete')) {
    const l = local.logs[i]
    if (l.id) {
      if (confirm('Eintrag im Konto für alle Geräte löschen?')) cloudWrite(deleteDoc(doc(records(), l.id)))
    } else if (confirm('Lokalen Eintrag löschen?')) {
      localOnly.logs.splice(localOnly.logs.indexOf(l), 1)
      persist()
    }
  }
  if (a.startsWith('filter')) {
    filter = cats[i - 1] || ''
    render()
  }
  if (a.startsWith('log'))
    modal(
      'Smart Logging',
      '<label>Datum<input name=d type=date required max="' +
        iso() +
        '" value="' +
        day +
        '"></label>' +
        area +
        '<select name=cat><option value="">Automatisch zuordnen</option>' +
        cats.map((c, j) => '<option ' + (i === j ? 'selected' : '') + '>' + c + '</option>').join('') +
        '</select><small>Speicherort: ' +
        (sync ? 'VitalOS-Konto' : 'dieser Browser') +
        '</small>',
      (v) => {
        const cat =
          v.cat ||
          cats[
            [
              /train|gym|kraft|sport|lauf|rudern/i,
              /essen|kost|mahlzeit|protein|frühstück|wasser|ernähr/i,
              /medit|atem/i,
              /memoir/i,
              /schlaf|ruhe|erhol|regener/i,
              /gewohn|habit/i,
            ].findIndex((r) => r.test(v.text))
          ] ||
          'Memoirs'
        if (sync)
          return setDoc(doc(records()), { kind: 'log', text: v.text, day: v.d, cat }).then(() => {
            filter = ''
            page = 2
            render()
          })
        localOnly.logs.unshift({ text: v.text, day: v.d, cat })
        filter = ''
        page = 2
        persist()
      },
    )
  if (a.startsWith('complete')) {
    const r = p.data.routines[i],
      ref = doc(collection(db, 'fitness', uid, 'macrocycles', p.id, 'completions'))
    modal(
      'Training abschließen',
      '<p>„' +
        esc(r.label) +
        '“ als absolviert an deinen Trainingsplan melden? Satzdaten aus der Fitness-App werden hier nicht erfasst. Bereits dort protokollierte Einheiten bitte nicht erneut melden.</p>',
      async () => {
        if (current()?.id !== p.id || current()?.version !== p.version) throw Error()
        await setDoc(ref, { routineId: r.id, completedAt: new Date().toISOString(), exercises: [] })
        page = 3
        render()
      },
      'Abschluss bestätigen',
    )
  }
}
$('#close').onclick = () => dlg.close()
document.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b || !uid) return
  if (b.dataset.go !== undefined) {
    page = Number(b.dataset.go)
    day = iso()
    render()
    scrollTo(0, 0)
  }
  if (b.dataset.day) {
    day = b.dataset.day
    render()
  }
  if (b.dataset.action) act(b.dataset.action)
})
document.addEventListener('change', (e) => {
  if (e.target.id === 'plans') choose(plans[e.target.value].id)
  if (e.target.id === 'day' && e.target.value && e.target.validity.valid) {
    day = e.target.value
    render()
  }
})
start().catch(() => showError('Sitzung konnte nicht gestartet werden. Bitte Browserspeicher zulassen.'))
