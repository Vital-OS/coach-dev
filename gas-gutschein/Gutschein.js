/**
 * Ablauf: Stripe-Kauf → Nummer (zufällig, eindeutig) → PDF → Mail.
 * TEST (Standard): Mail nur an Daniel. LIVE: an den Käufer, Kopie an Daniel.
 */

/** Zeit-Trigger-Funktion. */
function runGutscheine() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    console.log('Vorheriger Lauf ist noch aktiv, überspringe.');
    return;
  }
  try {
    gutscheinLauf_(Math.floor(Date.now() / 1000));
  } finally {
    // Sheet-Writes müssen sichtbar sein, bevor der nächste Trigger das Lock bekommt.
    try {
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
  }
}

function gutscheinLauf_(jetztSek) {
  var modus = modus_();
  var daniel = danielEmail_();
  if (!istEmail_(daniel)) throw new Error('Script Property DANIEL_EMAIL fehlt oder ist ungültig.');
  if (modus === 'LIVE' && eigeneEmail_().toLowerCase() !== GUTSCHEIN.ABSENDER.toLowerCase()) {
    throw new Error('MODE=LIVE, aber das Skript läuft unter ' + eigeneEmail_() + ', nicht unter ' + GUTSCHEIN.ABSENDER + '. Es wird nichts an Käufer verschickt.');
  }

  var sheet = logSheet_();
  var log = logLesen_(sheet);
  var sessions = stripeSessions_(jetztSek);
  var erledigt = function (id) { return modus === 'LIVE' ? !!log.live[id] : (!!log.live[id] || !!log.test[id]); };
  var neu = neueGutscheine_(sessions, GUTSCHEIN, erledigt);
  console.log('[' + modus + '] ' + sessions.length + ' Sessions gelesen, ' + neu.length + ' neu zu verarbeiten.');

  var fehler = [];
  neu.forEach(function (g) {
    try {
      gutscheinVerarbeiten_(g, modus, daniel, sheet, log);
    } catch (e) {
      fehler.push(g.sessionId + ': ' + e.message);
      console.error('Gutschein ' + g.sessionId + ' fehlgeschlagen: ' + e.message);
    }
  });
  if (fehler.length) throw new Error(fehler.length + ' Gutschein(e) fehlgeschlagen: ' + fehler.join(' | '));
}

/** LIVE ist erledigt, sobald die Session live im Log steht. TEST zusätzlich, wenn sie schon als TEST geloggt ist. */
function sessionSchonImLog_(log, modus, sessionId) {
  if (log.live[sessionId]) return true;
  return modus !== 'LIVE' && !!log.test[sessionId];
}

/** Sheet ist die Quelle nach dem Lock; der Speicherstand aus dem Laufanfang kann veraltet sein. */
function logMitSheetAbgleichen_(log, frisch) {
  var k;
  for (k in frisch.nummern) log.nummern[k] = true;
  for (k in frisch.live) log.live[k] = true;
  for (k in frisch.test) log.test[k] = true;
  for (k in frisch.reserviert) log.reserviert[k] = frisch.reserviert[k];
}

function gutscheinVerarbeiten_(g, modus, daniel, sheet, log) {
  logMitSheetAbgleichen_(log, logLesen_(sheet));
  if (sessionSchonImLog_(log, modus, g.sessionId)) {
    console.log('Session ' + g.sessionId + ' steht nach dem Lock schon im Log, überspringe.');
    return;
  }
  if (g.waehrung !== GUTSCHEIN.WAEHRUNG || g.betragCent !== GUTSCHEIN.BETRAG_CENT) {
    console.log('Hinweis: ' + g.sessionId + ' hat Betrag ' + g.betragCent + ' ' + g.waehrung + ' (erwartet ' + GUTSCHEIN.BETRAG_CENT + ' ' + GUTSCHEIN.WAEHRUNG + ', z. B. Gutscheincode). Gutschein wird trotzdem erstellt.');
  }
  var empf = empfaengerWaehlen_(modus, g, daniel);
  var datumTeile = wienDatumTeile_(g.erstellt);
  var res = log.reserviert[g.sessionId];
  var nummer;
  var zeile = 0;

  if (modus === 'LIVE') {
    if (res) {
      nummer = res.nummer; // Nummer eines früheren, abgebrochenen Versuchs weiterverwenden
      zeile = res.zeile;
    } else {
      nummer = neueNummer_(GUTSCHEIN.NUMMER_PRAEFIX, GUTSCHEIN.NUMMER_ZEICHEN, log.nummern, zufallsBytes_);
      logAnhaengen_(sheet, nummer, g, datumKurz_(datumTeile), 'RESERVIERT', gueltigZelle_(datumTeile));
      zeile = sheet.getLastRow();
      log.nummern[nummer] = true;
      log.reserviert[g.sessionId] = { nummer: nummer, zeile: zeile };
      SpreadsheetApp.flush();
    }
  } else {
    nummer = neueNummer_(GUTSCHEIN.NUMMER_PRAEFIX, GUTSCHEIN.NUMMER_ZEICHEN, log.nummern, zufallsBytes_);
  }

  gutscheinSenden_(g, nummer, datumTeile, empf);

  if (modus === 'LIVE') {
    logStatusSetzen_(sheet, zeile, 'LIVE');
    log.live[g.sessionId] = true;
    delete log.reserviert[g.sessionId];
  } else {
    logAnhaengen_(sheet, nummer, g, datumKurz_(datumTeile), 'TEST', gueltigZelle_(datumTeile));
    log.nummern[nummer] = true;
    log.test[g.sessionId] = true;
  }
  SpreadsheetApp.flush();
  console.log('[' + modus + '] Gutschein ' + nummer + ' → ' + empf.to + (empf.cc ? ' (Kopie ' + empf.cc + ')' : ''));
}

function gutscheinPdf_(werte, nummer) {
  var vorlage = HtmlService.createTemplateFromFile('Gutschein').getRawContent();
  var html = vorlageFuellen_(vorlage, Object.assign({ qr_png: QR_PNG_BASE64 }, werte));
  return Utilities.newBlob(html, 'text/html', 'Gutschein ' + nummer + '.html')
    .getAs('application/pdf')
    .setName('Gutschein-' + dateinameSicher_(nummer) + '.pdf');
}

/** Kurzdatum für die Log-Spalte, oder '' wenn keine Frist gilt (leer oder 0). */
function gueltigZelle_(datumTeile) {
  var bis = gueltigBisTeile_(datumTeile, prop_('GUELTIG_TAGE'));
  return bis ? datumKurz_(bis) : '';
}

function gutscheinWerte_(g, nummer, datumTeile) {
  var bis = gueltigBisTeile_(datumTeile, prop_('GUELTIG_TAGE'));
  return {
    fuer: g.fuer,
    von: g.von,
    nummer: nummer,
    datum: datumLang_(datumTeile),
    gueltig_bis: bis ? datumLang_(bis) : '',
  };
}

function gutscheinSenden_(g, nummer, datumTeile, empf) {
  if (MailApp.getRemainingDailyQuota() < 2) throw new Error('Tageslimit für Mails erreicht.');
  var pdf = gutscheinPdf_(gutscheinWerte_(g, nummer, datumTeile), nummer);
  var opt = {
    name: GUTSCHEIN.ABSENDER_NAME,
    replyTo: GUTSCHEIN.ABSENDER,
    attachments: [pdf],
  };
  if (empf.cc) opt.cc = empf.cc;
  MailApp.sendEmail(empf.to, mailBetreff_(nummer, empf, g), mailText_(g, nummer, empf), opt);
}
