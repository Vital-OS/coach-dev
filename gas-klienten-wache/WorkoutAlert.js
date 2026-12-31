/**
 * WORKOUT-ALERT — stündlich.
 *
 * Löst den Zapier-Workflow "Coach Alert: New Client Workout Logs" ab.
 * Liest fitness/{uid}/sessions (Firestore, fitness-aos), nimmt alle Sessions,
 * deren updateTime nach dem letzten erfolgreichen Lauf liegt, und schickt
 * eine Sammelmail an Daniel. Der Zeitpunkt wird erst nach erfolgreichem
 * Versand fortgeschrieben: ein fehlgeschlagener Lauf holt beim nächsten Mal
 * nach, nichts geht verloren und nichts kommt doppelt.
 *
 * Stille-Regel: keine neuen Sessions = keine Mail.
 * Script Properties: FIRESTORE_PROJECT (Default fitness-aos),
 *                    WORKOUT_ALERT_LAST (intern, ISO-Zeit des letzten Laufs).
 */

const WA_PROP_LAST_ = 'WORKOUT_ALERT_LAST';
const WA_ERSTLAUF_MIN_ = 62;
const WA_MAX_KLIENTEN_ = 200;
const WA_SESSIONS_JE_KLIENT_ = 5;
const WA_SCHMERZ_ = /schmerz|pain|weh|verletz|stechen|ziehen|injur/i;

function runWorkoutAlert() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { console.warn('Workout-Alert übersprungen: Lock belegt'); return; }
  try { workoutAlert_(); } finally { lock.releaseLock(); }
}

function workoutAlert_() {
  danielEmail_(); // bricht ab, wenn DANIEL_EMAIL fehlt
  const props = PropertiesService.getScriptProperties();
  const jetzt = Date.now();
  let start = Date.parse(props.getProperty(WA_PROP_LAST_) || '');
  if (isNaN(start)) start = jetzt - WA_ERSTLAUF_MIN_ * 60000;

  const uids = waKlientenIds_();
  const resps = UrlFetchApp.fetchAll(uids.map(uid => waReq_(
    waBase_() + '/fitness/' + encodeURIComponent(uid) + '/sessions?pageSize=' + WA_SESSIONS_JE_KLIENT_ +
    '&orderBy=' + encodeURIComponent('saved_at desc'))));

  const neu = [];
  let fehler = 0;
  resps.forEach((r, i) => {
    if (r.getResponseCode() >= 400) { fehler++; console.error(uids[i] + ': HTTP ' + r.getResponseCode()); return; }
    (JSON.parse(r.getContentText()).documents || []).forEach(d => {
      const upd = Date.parse(d.updateTime || '');
      if (isNaN(upd) || upd <= start || upd > jetzt) return;
      const f = waFelder_(d.fields);
      neu.push({
        uid: uids[i], date: f.date || waLetztes_(d.name), block: f.block, duration: f.duration,
        location: f.location, effort: f.effort, mood: f.mood, notes: f.notes,
        exercises: (f.exercises || []).map(x => {
          x = x || {};
          return { name: x.name || x.id || '?', done: !!x.done, sets: x.sets, reps: x.reps,
                   weight: x.weight, isHIT: !!x.isHIT, note: x.note };
        })
      });
    });
  });

  // Alles fehlgeschlagen = Zugriffsproblem: laut scheitern, Zeitpunkt nicht fortschreiben.
  if (uids.length && fehler === uids.length) {
    throw new Error('Firestore-Abfrage für alle ' + uids.length + ' Klienten fehlgeschlagen');
  }

  if (neu.length) {
    const uidsNeu = neu.map(e => e.uid).filter((x, i, a) => a.indexOf(x) === i);
    const namen = waNamen_(uidsNeu);
    neu.forEach(e => { e.label = namen[e.uid] || ('Client ' + e.uid.slice(0, 6)); });
    const n = neu.length, c = uidsNeu.length;
    anDaniel_('Workout-Log: ' + n + ' neue/aktualisierte Einheit' + (n === 1 ? '' : 'en') +
      ' (' + c + ' Client' + (c === 1 ? '' : 's') + ')', waText_(neu));
  }
  props.setProperty(WA_PROP_LAST_, new Date(jetzt).toISOString());
  console.log('Klienten: ' + uids.length + ', neue Sessions: ' + neu.length + ', Fehler: ' + fehler);
}

/** Probelauf: setzt das Fenster auf die letzten 24 h zurück und führt den Alert aus. */
function testWorkoutAlert24h() {
  PropertiesService.getScriptProperties().setProperty(WA_PROP_LAST_, new Date(Date.now() - 86400000).toISOString());
  runWorkoutAlert();
}

function waBase_() {
  return 'https://firestore.googleapis.com/v1/projects/' + fsProjekt_() + '/databases/(default)/documents';
}

function waReq_(url) {
  return {
    url: url, method: 'get', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': fsProjekt_() }
  };
}

function waKlientenIds_() {
  const ids = [];
  let token = '';
  for (let seite = 0; seite < 10; seite++) {
    const url = waBase_() + '/fitness?pageSize=100&showMissing=true&mask.fieldPaths=__name__' +
      (token ? '&pageToken=' + encodeURIComponent(token) : '');
    const r = UrlFetchApp.fetch(url, waReq_(url));
    if (r.getResponseCode() >= 400) {
      throw new Error('Klientenliste HTTP ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
    }
    const b = JSON.parse(r.getContentText());
    (b.documents || []).forEach(d => ids.push(waLetztes_(d.name)));
    token = b.nextPageToken;
    if (!token || ids.length >= WA_MAX_KLIENTEN_) break;
  }
  return ids.slice(0, WA_MAX_KLIENTEN_);
}

function waNamen_(uids) {
  const out = {};
  UrlFetchApp.fetchAll(uids.map(uid => waReq_(
    waBase_() + '/fitness/' + encodeURIComponent(uid) + '/profile?pageSize=3'))).forEach((r, i) => {
    if (r.getResponseCode() >= 400) return;
    (JSON.parse(r.getContentText()).documents || []).some(d => {
      const f = waFelder_(d.fields);
      const name = f.name || f.displayName || f.fullName || f.vorname || f.firstName;
      if (typeof name === 'string' && name.trim()) { out[uids[i]] = name.trim(); return true; }
      return false;
    });
  });
  return out;
}

function waWert_(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(waWert_);
  if ('mapValue' in v) return waFelder_(v.mapValue.fields);
  return null;
}

function waFelder_(fields) {
  const o = {};
  Object.keys(fields || {}).forEach(k => { o[k] = waWert_(fields[k]); });
  return o;
}

function waLetztes_(name) {
  const p = String(name).split('/');
  return p[p.length - 1] || '';
}

function waUebung_(ex) {
  const bits = [];
  if (ex.sets) bits.push(ex.sets + ' Sätze');
  if (ex.reps) bits.push(ex.reps + ' Wdh');
  if (ex.weight) bits.push(ex.weight + ' kg');
  return '  ' + (ex.done ? '[x]' : '[ ]') + ' ' + ex.name +
    (bits.length ? ' (' + bits.join(', ') + ')' : ' (keine Zahlen geloggt)') +
    (ex.isHIT ? ' HIT' : '') + (ex.note ? ' - ' + ex.note : '');
}

function waText_(eintraege) {
  const out = [];
  const auffaellig = eintraege.filter(e =>
    WA_SCHMERZ_.test((e.notes || '') + ' ' + e.exercises.map(x => x.note || '').join(' ')));
  if (auffaellig.length) {
    out.push('ACHTUNG - Schmerz/Beschwerden in den Notizen:');
    auffaellig.forEach(f => out.push('  - ' + f.label + ' (' + f.date + ')'));
    out.push('');
  }
  eintraege.forEach(e => {
    out.push(e.label + ' - ' + e.date + ' - ' + (e.block || 'Training'));
    const meta = [];
    if (e.duration) meta.push(e.duration + ' min');
    if (e.location) meta.push(String(e.location));
    if (e.effort != null) meta.push('Effort ' + e.effort);
    if (e.mood) meta.push('Stimmung ' + e.mood);
    if (meta.length) out.push('  ' + meta.join(' | '));
    if (e.notes) out.push('  Notiz: ' + e.notes);
    out.push('  Übungen: ' + e.exercises.filter(x => x.done).length + '/' + e.exercises.length + ' erledigt');
    e.exercises.forEach(x => out.push(waUebung_(x)));
    out.push('');
  });
  return out.join('\n').trim();
}
