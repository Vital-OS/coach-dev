/**
 * Einziger Weg nach draußen für Datenabfragen. Schlüssel stehen nur im Header
 * und werden nie in Fehlermeldungen geschrieben.
 */
function httpAntwort_(label, url, opts) {
  var o = { method: 'get', muteHttpExceptions: true, headers: {} };
  Object.keys(opts || {}).forEach(function (k) { o[k] = opts[k]; });
  var res = UrlFetchApp.fetch(url, o);
  var code = res.getResponseCode();
  if (code === 429 || code >= 500) {
    Utilities.sleep(1500);
    res = UrlFetchApp.fetch(url, o);
    code = res.getResponseCode();
  }
  var text = res.getContentText() || '';
  if (code < 200 || code >= 300) {
    throw new Error(label + ': HTTP ' + code + ' ' + kuerzen_(maskieren_(text), 140));
  }
  return text;
}

function httpJson_(label, url, opts) {
  var text = httpAntwort_(label, url, opts);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(label + ': Antwort ist kein gültiges JSON');
  }
}

function queryString_(params) {
  return Object.keys(params).map(function (k) {
    return k + '=' + encodeURIComponent(params[k]);
  }).join('&');
}
