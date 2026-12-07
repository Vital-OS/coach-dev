/**
 * Eigenschaften, Testlauf, Mail nur an Daniel, Tages- und Fehlersperre, Gemini.
 */

function istTestlauf_() {
  var v = PropertiesService.getScriptProperties().getProperty('DRY_RUN');
  return v === null || String(v).toLowerCase() !== 'false';
}

function prop_(name) {
  var v = PropertiesService.getScriptProperties().getProperty(name);
  return v === null || v === undefined ? '' : String(v);
}

function danielEmail_() {
  var mail = prop_('DANIEL_EMAIL').trim().toLowerCase();
  if (!mail || mail.indexOf('@') === -1) return '';
  return mail;
}

function wienDatum_(datum) {
  return Utilities.formatDate(datum || new Date(), 'Europe/Vienna', 'yyyy-MM-dd');
}

function teamKey_() { return prop_('LINEAR_TEAM') || PRW.LINEAR_TEAM; }
function projektName_() { return prop_('LINEAR_PROJEKT') || PRW.LINEAR_PROJEKT; }
function statusName_() { return prop_('LINEAR_STATUS') || PRW.LINEAR_STATUS; }
function githubRepo_() { return prop_('GITHUB_REPO') || PRW.GITHUB_REPO; }
function geminiModell_() { return prop_('GEMINI_MODEL') || PRW.GEMINI_MODELL; }

function extraNamen_() {
  return prop_('ZUSAETZLICHE_NAMEN').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}

/**
 * Scharfer Lauf höchstens einmal pro Kalendertag.
 * Im Testlauf (DRY_RUN nicht „false“) und bei testlaufAlle wird kein Stempel gesetzt,
 * damit ein späterer scharfer Lauf am selben Tag nicht ausfällt.
 */
function tagesSperre_(name, datum, manuell) {
  if (manuell) return false;
  var heute = wienDatum_(datum);
  var key = 'LAUF_' + name;
  if (prop_(key) === heute) return true;
  if (istTestlauf_()) return false;
  PropertiesService.getScriptProperties().setProperty(key, heute);
  return false;
}

function mailAnDaniel_(betreff, text, testlauf) {
  var an = danielEmail_();
  var body = text + '\n\n—\nAutomatisch aus gas-pr-wache (coach-dev). Nur an Daniel. Nichts wurde veröffentlicht.';
  if (!an) {
    console.log('DANIEL_EMAIL fehlt');
    return false;
  }
  if (testlauf) {
    console.log('[Testlauf] keine Mail an ' + an + ': ' + betreff + '\n' + body);
    return false;
  }
  MailApp.sendEmail({
    to: an,
    subject: '[PR-Wache] ' + betreff,
    body: body,
    name: 'PR-Wache',
  });
  return true;
}

function fehlerMelden_(name, err, testlauf) {
  var msg = name + ': ' + (err && err.message ? err.message : err);
  console.error(msg);
  if (testlauf) return;
  var key = 'FEHLERMAIL_' + name;
  var jetzt = Date.now();
  var letzter = Number(prop_(key) || 0);
  if (!fehlerMailFaellig_(letzter, jetzt, PRW.FEHLER_TAGE)) {
    console.log('Fehlermail unterdrückt (3 Tage): ' + name);
    return;
  }
  if (!mailAnDaniel_('Fehler ' + name, msg, false)) return;
  PropertiesService.getScriptProperties().setProperty(key, String(jetzt));
}

function befundStore_() {
  try {
    var raw = prop_('BEFUNDE_JSON');
    var obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  } catch (e) {
    return {};
  }
}

function befundStoreSchreiben_(store) {
  PropertiesService.getScriptProperties().setProperty('BEFUNDE_JSON', JSON.stringify(storeKuerzen_(store)));
}

function abgelehntAusSheet_() {
  var ids = {};
  var sid = prop_('BEFUNDE_SHEET_ID');
  if (!sid) return ids;
  try {
    var rows = SpreadsheetApp.openById(sid).getSheets()[0].getDataRange().getValues();
    rows.forEach(function (r) {
      if (String(r[4] || '').toLowerCase() === 'abgelehnt' && r[0]) ids[String(r[0])] = true;
    });
  } catch (e) {
    console.log('Befund-Tabelle nicht lesbar: ' + e.message);
  }
  return ids;
}

function befundZeilenSchreiben_(liste, heute) {
  var sid = prop_('BEFUNDE_SHEET_ID');
  if (!sid) return;
  try {
    var sh = SpreadsheetApp.openById(sid).getSheets()[0];
    liste.forEach(function (b) {
      sh.appendRow([b.id, b.regel, b.quelle, b.auszug, 'gemeldet', heute]);
    });
  } catch (e) {
    console.log('Befund-Tabelle nicht geschrieben: ' + e.message);
  }
}

function befundGemeldetMerken_(liste, heute) {
  var store = befundStore_();
  liste.forEach(function (b) {
    if (store[b.id] && store[b.id].status === 'abgelehnt') return;
    store[b.id] = { status: 'gemeldet', gemeldetAm: heute };
  });
  befundStoreSchreiben_(store);
  befundZeilenSchreiben_(liste, heute);
}

/** Im Editor: befundAbgelehnt('b_…') – der Befund kommt nicht wieder. */
function befundAbgelehnt(id) {
  if (!id) throw new Error('Befund-Id fehlt');
  var store = befundStore_();
  var alt = store[id] || {};
  store[id] = { status: 'abgelehnt', gemeldetAm: alt.gemeldetAm || wienDatum_(new Date()) };
  befundStoreSchreiben_(store);
  var sid = prop_('BEFUNDE_SHEET_ID');
  if (sid) {
    try {
      var sh = SpreadsheetApp.openById(sid).getSheets()[0];
      var rows = sh.getDataRange().getValues();
      var gefunden = false;
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i][0]) === String(id)) {
          sh.getRange(i + 1, 5).setValue('abgelehnt');
          gefunden = true;
          break;
        }
      }
      if (!gefunden) sh.appendRow([id, '', '', '', 'abgelehnt', wienDatum_(new Date())]);
    } catch (e) {
      console.log('Befund-Tabelle nicht aktualisiert: ' + e.message);
    }
  }
  console.log('abgelehnt: ' + id);
}

function http_(url, extra) {
  var opt = { muteHttpExceptions: true, followRedirects: true };
  if (extra) Object.keys(extra).forEach(function (k) { opt[k] = extra[k]; });
  var res = UrlFetchApp.fetch(url, opt);
  return { code: res.getResponseCode(), text: res.getContentText() || '' };
}

/**
 * Gemini Free Tier über UrlFetch. Ohne GEMINI_API_KEY: null.
 * Die URL (sie enthält den Schlüssel) wird nicht geloggt.
 */
function gemini_(prompt) {
  var key = prop_('GEMINI_API_KEY');
  if (!key) return null;
  var modell = geminiModell_();
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modell) + ':generateContent?key=' + encodeURIComponent(key);
  var res = http_(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 8192 },
    }),
  });
  if (res.code < 200 || res.code >= 300) {
    throw new Error('Gemini HTTP ' + res.code);
  }
  var json = JSON.parse(res.text);
  var parts = (((json.candidates || [])[0] || {}).content || {}).parts || [];
  var text = parts.filter(function (p) { return !p.thought; }).map(function (p) { return p.text || ''; }).join('').trim();
  if (!text) throw new Error('Gemini ohne Text');
  return text;
}
