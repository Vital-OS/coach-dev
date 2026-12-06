/**
 * Gemeinsame Bausteine: Properties, Modus, Zufall, Log-Sheet.
 */

function prop_(name) {
  return PropertiesService.getScriptProperties().getProperty(name) || '';
}

/** MODE: TEST (Standard) → Mails nur an Daniel. Nur „LIVE“ schickt an Käufer. */
function modus_() {
  return modus_Normalisieren_(prop_('MODE'));
}

function danielEmail_() {
  return prop_('DANIEL_EMAIL');
}

function eigeneEmail_() {
  return String(Session.getEffectiveUser().getEmail() || '');
}

/** Sichere Zufallsbytes: SHA-256 über eine UUID (Java SecureRandom) plus Zeit. */
function zufallsBytes_() {
  var salz = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now();
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salz, Utilities.Charset.UTF_8);
}

// ---------- Log-Sheet ----------

/** Öffnet das Log-Sheet (Property GUTSCHEIN_SHEET_ID); legt es beim ersten Lauf an, mit Kopfzeile. */
function logSheet_() {
  var id = prop_('GUTSCHEIN_SHEET_ID');
  var ss;
  if (id) {
    ss = SpreadsheetApp.openById(id);
  } else {
    ss = SpreadsheetApp.create(GUTSCHEIN.LOG_SHEET_NAME);
    PropertiesService.getScriptProperties().setProperty('GUTSCHEIN_SHEET_ID', ss.getId());
    console.log('Log-Sheet angelegt: ' + ss.getUrl());
  }
  var sheet = ss.getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(LOG_KOPF_);
  } else if (String(sheet.getRange(1, LOG_KOPF_.length).getValue() || '') !== LOG_KOPF_[LOG_KOPF_.length - 1]) {
    sheet.getRange(1, LOG_KOPF_.length).setValue(LOG_KOPF_[LOG_KOPF_.length - 1]);
  }
  return sheet;
}

function logLesen_(sheet) {
  var n = sheet.getLastRow();
  var zeilen = n > 1 ? sheet.getRange(2, 1, n - 1, LOG_KOPF_.length).getValues() : [];
  return logAuswerten_(zeilen);
}

function logAnhaengen_(sheet, nummer, g, datumText, status, gueltigText) {
  sheet.appendRow([
    zelleSicher_(nummer),
    zelleSicher_(g.sessionId),
    zelleSicher_(g.email),
    zelleSicher_(datumText),
    status,
    zelleSicher_(gueltigText || ''),
  ]);
}

function logStatusSetzen_(sheet, zeile, status) {
  sheet.getRange(zeile, LOG_STATUS_SPALTE_).setValue(status);
}
