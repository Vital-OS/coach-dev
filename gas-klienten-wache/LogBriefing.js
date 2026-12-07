/**
 * LOG-BRIEFING — täglich ~07:00.
 *
 * Übernimmt die Substanz des alten Coach-Summary-Bots: was haben die
 * Klienten gestern in den Apps geleistet. Faktisch, ohne Gemini — die
 * Textregeln aus Texte.js gelten, Zahlen kommen aus Firestore
 * (fitness-aos), Namen aus der profile-Collection.
 *
 * Aktive Basis: jede UID mit mindestens einer Session in den letzten
 * 7 Tagen. Kein Fund = keine Mail (Stille-Regel der Wache).
 *
 * Script Properties: FIRESTORE_PROJECT (Default fitness-aos).
 */

function runLogBriefing() {
  danielEmail_(); // bricht ab, wenn DANIEL_EMAIL fehlt
  const token = ScriptApp.getOAuthToken();
  const gestern = fsDatum_(-1);
  const vor7Tagen = fsDatum_(-7);

  const sessionenGestern = fsBereich_(token, 'sessions', gestern, gestern);
  const sessionenWoche = fsBereich_(token, 'sessions', vor7Tagen, gestern);
  const namen = fsNamen_(token);

  // Je Klient: gestern geleistet + zuletzt aktiv
  const heute = {};
  for (const s of sessionenGestern) {
    const u = s._userId;
    if (!heute[u]) heute[u] = { sessions: 0, moods: [] };
    heute[u].sessions += 1;
    const mood = parseInt(s.mood, 10);
    if (!isNaN(mood)) heute[u].moods.push(mood);
  }
  const zuletzt = {};
  for (const s of sessionenWoche) {
    const u = s._userId;
    if (!zuletzt[u] || s.date > zuletzt[u]) zuletzt[u] = s.date;
  }

  const name_ = u => namen[u] || u;
  const trainiert = Object.keys(heute).map(u => {
    const e = heute[u];
    const mood = e.moods.length
      ? ', Mood ' + e.moods.join(' und ') + (e.moods.every(m => m < 6) ? ' (auffällig niedrig)' : '')
      : '';
    return '• ' + name_(u) + ': ' + e.sessions + (e.sessions === 1 ? ' Session' : ' Sessionen') + mood;
  });
  const pausiert = Object.keys(zuletzt)
    .filter(u => !heute[u])
    .map(u => {
      const tage = tageZwischen_(new Date(zuletzt[u] + 'T12:00:00+01:00'), new Date(gestern + 'T12:00:00+01:00'));
      return '• ' + name_(u) + ': zuletzt ' + zuletzt[u] + ' (' + tage + ' Tage)';
    });

  if (trainiert.length === 0 && pausiert.length === 0) return; // Stille-Regel

  const zeilen = ['Log-Briefing für ' + fmtDatum_(new Date(gestern + 'T12:00:00+01:00')) + ' (gestern)', ''];
  if (trainiert.length) {
    zeilen.push('Trainiert (' + trainiert.length + '):');
    trainiert.forEach(z => zeilen.push(z));
    zeilen.push('');
  }
  if (pausiert.length) {
    zeilen.push('Ohne Session gestern (' + pausiert.length + '):');
    pausiert.forEach(z => zeilen.push(z));
    zeilen.push('');
  }
  anDaniel_('Log-Briefing ' + gestern, zeilen.join('\n').trim());
}

/* ---------- Firestore REST (Muster aus dem Coach-Summary-Bot) ---------- */

function fsProjekt_() {
  return cfg_('FIRESTORE_PROJECT', 'fitness-aos');
}

function fsDatum_(offsetTage) {
  const d = new Date();
  d.setDate(d.getDate() + offsetTage);
  return Utilities.formatDate(d, 'Europe/Vienna', 'yyyy-MM-dd');
}

function fsQuery_(token, payload) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + fsProjekt_() +
    '/databases/(default)/documents:runQuery';
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'Authorization': 'Bearer ' + token },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    console.error('Firestore Fehler: ' + res.getContentText());
    return [];
  }
  const text = res.getContentText().trim();
  if (!text || text === '[]') return [];
  try {
    return JSON.parse(text)
      .filter(r => r.document)
      .map(r => {
        const doc = r.document;
        const pfad = doc.name.split('/');
        const i = pfad.indexOf('documents') + 1;
        const parsed = { _userId: pfad[i + 1], _source: pfad[i] };
        const fields = doc.fields || {};
        for (const [key, val] of Object.entries(fields)) {
          parsed[key] = val.stringValue ?? val.integerValue ?? val.doubleValue ??
            val.booleanValue ?? val.timestampValue ?? JSON.stringify(val);
        }
        return parsed;
      });
  } catch (e) {
    console.error('Firestore-Antwort unlesbar: ' + e.message);
    return [];
  }
}

function fsBereich_(token, collectionId, startStr, endStr) {
  return fsQuery_(token, {
    structuredQuery: {
      from: [{ collectionId: collectionId, allDescendants: true }],
      where: {
        compositeFilter: {
          op: 'AND',
          filters: [
            { fieldFilter: { field: { fieldPath: 'date' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: startStr } } },
            { fieldFilter: { field: { fieldPath: 'date' }, op: 'LESS_THAN_OR_EQUAL', value: { stringValue: endStr } } }
          ]
        }
      },
      limit: 300
    }
  });
}

function fsNamen_(token) {
  const docs = fsQuery_(token, {
    structuredQuery: { from: [{ collectionId: 'profile', allDescendants: true }], limit: 500 }
  });
  const map = {};
  docs.forEach(d => {
    const name = d.displayName || d.name;
    if (name && d._userId) map[d._userId] = name;
  });
  return map;
}
