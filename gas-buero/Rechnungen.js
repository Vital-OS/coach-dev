/**
 * A) Zahlungen & Rechnungen – werktags gegen 18 Uhr.
 *
 * - Sucht in Gmail neue Zahlungsmails (Bank, Stripe, Calendly).
 * - Nennt die Mail eine offene Rechnungsnummer (JJJJ-NNN), wird diese als bezahlt markiert.
 * - Sonst entsteht eine Rechnung aus Rechnung.html (PDF in 02 Buchhaltung/Ausgangsrechnungen/<Jahr>)
 *   und eine Zeile in „Rechnungsliste <Jahr>“.
 * - Zeilen, die du selbst in die Liste schreibst und bei „Erzeugen“ mit „ja“ markierst,
 *   bekommen Nummer und PDF beim nächsten Lauf.
 * - Rechnungen gehen NIE automatisch an Klienten: höchstens ein Gmail-Entwurf.
 * - Meldet offene Rechnungen, die mehr als 7 Tage überfällig sind.
 */

var LISTE_SPALTEN = ['Nummer', 'Datum', 'Klient', 'Adresse', 'E-Mail', 'Leistung', 'Betrag', 'Fällig', 'Status', 'Bezahlt am', 'PDF', 'Erzeugen', 'Quelle'];

function runZahlungenUndRechnungen() {
  laufZahlungen_(istTestlauf_(), false);
}

/** Manuell im Editor: zeigt im Log, was passieren würde. Schreibt und verschickt nichts. */
function testlaufZahlungen() {
  laufZahlungen_(true, true);
}

function laufZahlungen_(testlauf, manuell) {
  var heute = new Date();
  if (!manuell && (heute.getDay() === 0 || heute.getDay() === 6)) return; // nur werktags
  var log = neuesProtokoll_('Zahlungen & Rechnungen', testlauf);
  var jahr = heute.getFullYear();
  var liste = rechnungsliste_(jahr, !testlauf);
  var labelZahlung = label_(BUERO.LABEL_ZAHLUNG, !testlauf);

  // 1. Zahlungsmails
  GmailApp.search(BUERO.ZAHLUNGEN_QUERY, 0, BUERO.MAX_THREADS).forEach(function (thread) {
    if (hatLabel_(thread, BUERO.LABEL_ZAHLUNG)) return;
    var msgs = thread.getMessages();
    var msg = msgs[msgs.length - 1];
    var text = msg.getSubject() + '\n' + msg.getPlainBody();
    var betrag = betragAusText_(text);
    if (!betrag) {
      log.punkt('Mail ohne erkennbaren Betrag, bitte selbst prüfen: „' + msg.getSubject() + '“');
    } else {
      var ref = rechnungsnummerAusText_(text);
      var offen = ref && liste.rows.filter(function (r) { return r.nummer === ref && String(r.status).toLowerCase() === 'offen'; })[0];
      if (offen) {
        alsBezahlt_(liste, offen, heute, testlauf);
        log.punkt('Rechnung ' + ref + ' ist bezahlt (' + formatEuro_(betrag) + ').');
      } else {
        var kontakt = kontaktAusText_(text);
        var leistung = leistungErkennen_(text, BUERO.LEISTUNGEN, BUERO.LEISTUNG_STANDARD);
        var r = {
          nummer: naechsteRechnungsnummer_(jahr, liste.rows.map(function (x) { return x.nummer; })),
          datum: heute,
          klient: kontakt.name || '',
          adresse: '',
          email: kontakt.email || '',
          leistung: leistung.text,
          betrag: betrag,
          faellig: faelligkeit_(heute, leistung.paket, BUERO.ZAHLUNGSZIEL_TAGE),
          status: 'bezahlt',
          bezahltAm: heute,
          quelle: 'gmail:' + thread.getId(),
        };
        rechnungErzeugen_(liste, r, null, log);
      }
    }
    if (!testlauf) thread.addLabel(labelZahlung);
  });

  // 2. Selbst eingetragene Zeilen mit „Erzeugen = ja“
  liste.rows.filter(function (r) { return /^(ja|x|yes)$/i.test(String(r.erzeugen || '').trim()); }).forEach(function (r) {
    if (!r.betrag) {
      log.punkt('Zeile ' + r.zeile + ' der Rechnungsliste hat keinen Betrag, keine Rechnung erzeugt.');
      return;
    }
    if (!r.nummer) r.nummer = naechsteRechnungsnummer_(jahr, liste.rows.map(function (x) { return x.nummer; }));
    if (!istDatum_(r.datum)) r.datum = heute;
    var leistung = leistungErkennen_(r.leistung, BUERO.LEISTUNGEN, BUERO.LEISTUNG_STANDARD);
    if (!r.leistung) r.leistung = leistung.text;
    if (!istDatum_(r.faellig)) r.faellig = faelligkeit_(r.datum, leistung.paket, BUERO.ZAHLUNGSZIEL_TAGE);
    if (!r.status) r.status = 'offen';
    rechnungErzeugen_(liste, r, r.zeile, log);
  });

  // 3. Überfällige Rechnungen (auch aus dem Vorjahr)
  var vorjahr = rechnungsliste_(jahr - 1, false);
  ueberfaellige_(liste.rows.concat(vorjahr.rows), heute, BUERO.UEBERFAELLIG_AB_TAGEN).forEach(function (r) {
    log.punkt('Rechnung ' + r.nummer + ' (' + (r.klient || 'ohne Namen') + ', ' + formatEuro_(r.betrag) + ') ist seit ' + tageZwischen_(r.faellig, heute) + ' Tagen überfällig.');
  });

  log.melden();
  gewerbeHinweisPruefen_(liste, testlauf);
}

/**
 * Einmaliger Hinweis „Gewerbe jetzt anmelden“, sobald irgendeine Rechnung
 * (alle Jahre, automatisch oder von Hand) den Status bezahlt hat.
 * Im Testlauf nur Log; GEWERBE_HINWEIS_GESENDET wird dann nicht gesetzt.
 */
function gewerbeHinweisPruefen_(aktuell, testlauf) {
  var props = {
    aus: prop_('GEWERBE_HINWEIS_AUS'),
    gesendet: prop_('GEWERBE_HINWEIS_GESENDET'),
  };
  if (!gewerbeHinweisSollSenden_(props, true)) return;
  var rows = (aktuell && aktuell.rows) ? aktuell.rows.slice() : [];
  var gesehen = {};
  rows.forEach(function (r) { if (r.nummer) gesehen[r.nummer] = true; });
  rechnungslisteJahre_().forEach(function (jahr) {
    rechnungsliste_(jahr, false).rows.forEach(function (r) {
      var k = r.nummer || ('z' + jahr + '-' + r.zeile);
      if (gesehen[k]) return;
      gesehen[k] = true;
      rows.push(r);
    });
  });
  var erste = ersteBezahlteAusRows_(rows);
  if (!gewerbeHinweisSollSenden_(props, !!erste)) return;
  var text = gewerbeHinweisText_(erste.nummer, gewerbeHinweisDatumText_(erste));
  senden_(text, 'Büro: Gewerbe jetzt anmelden', testlauf);
  if (!testlauf) PropertiesService.getScriptProperties().setProperty('GEWERBE_HINWEIS_GESENDET', 'true');
  else console.log('[Testlauf] Gewerbe-Hinweis nicht als gesendet markiert.');
}

/** Jahre, für die eine Rechnungsliste existieren kann (aktuelles und voriges Jahr plus vorhandene Ordner). */
function rechnungslisteJahre_() {
  var set = {};
  var jetzt = new Date().getFullYear();
  set[jetzt] = true;
  set[jetzt - 1] = true;
  try {
    var basis = unterordner_(buchhaltung_(), BUERO.ORDNER_AUSGANG, false);
    if (basis && typeof basis.getFolders === 'function') {
      var it = basis.getFolders();
      while (it.hasNext()) {
        var n = it.next().getName();
        if (/^\d{4}$/.test(n)) set[Number(n)] = true;
      }
    }
  } catch (e) { /* Ordner fehlt noch */ }
  return Object.keys(set).map(Number).sort();
}

/** Erzeugt PDF, Listenzeile und – wenn eine E-Mail bekannt ist – einen Gmail-Entwurf. */
function rechnungErzeugen_(liste, r, zeile, log) {
  var abs = absender_();
  var fehlend = [];
  if (!r.klient) fehlend.push('Name Klient');
  if (!r.adresse) fehlend.push('Adresse Klient');
  var fehlendEigen = [];
  if (!abs.strasse || !abs.plzOrt) fehlendEigen.push('deine Adresse');
  if (!abs.iban) fehlendEigen.push('deine IBAN');

  var pdf = rechnungPdf_(r, abs);
  var link = '';
  if (!log.testlauf) {
    var ordner = jahresordner_(BUERO.ORDNER_AUSGANG, r.datum.getFullYear(), true);
    if (r.pdfId) {
      try { DriveApp.getFileById(r.pdfId).setTrashed(true); } catch (e) { /* alte Datei schon weg */ }
    }
    var datei = ordner.createFile(pdf);
    link = datei.getUrl();
    r.pdf = link;
    r.erzeugen = '';
    zeileSchreiben_(liste, r, zeile);
    if (r.email) {
      GmailApp.createDraft(r.email, 'Rechnung ' + r.nummer, entwurfText_(r, abs), { attachments: [pdf], name: abs.name });
    }
  } else {
    liste.rows.push(r); // damit die nächste Nummer im Testlauf weiterzählt
  }
  var text = 'Rechnung ' + r.nummer + ' erstellt: ' + (r.klient || 'Klient unbekannt') + ', ' + formatEuro_(r.betrag) + ', ' + r.leistung + '.';
  if (r.email) text += ' Entwurf an ' + r.email + ' liegt in Gmail, bitte selbst prüfen und abschicken.';
  else text += ' Keine E-Mail-Adresse gefunden, kein Entwurf.';
  if (fehlend.length) text += ' Fehlt: ' + fehlend.join(', ') + ' (in der Rechnungsliste ergänzen, „Erzeugen“ auf „ja“ setzen).';
  if (fehlendEigen.length) text += ' Fehlt in den Script Properties: ' + fehlendEigen.join(', ') + '.';
  if (link) text += ' ' + link;
  log.punkt(text);
}

function rechnungPdf_(r, abs) {
  var t = HtmlService.createTemplateFromFile('Rechnung');
  t.r = r;
  t.abs = abs;
  t.ku = BUERO.KU_HINWEIS;
  t.gewerbe = BUERO.GEWERBE_ZEILE;
  t.fmt = { euro: formatEuro_, datum: datumDe_ };
  t.qr = abs.iban ? qrDataUrl_(epcPayload_({ bic: abs.bic, name: abs.kontoinhaber || abs.name, iban: abs.iban, betrag: r.betrag, zweck: 'Rechnung ' + r.nummer })) : '';
  var html = t.evaluate().getContent();
  return Utilities.newBlob(html, 'text/html', 'Rechnung ' + r.nummer + '.html').getAs('application/pdf').setName('Rechnung ' + r.nummer + '.pdf');
}

function qrDataUrl_(payload) {
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
  var qr = qrcode(0, 'M'); // EPC verlangt Fehlerkorrektur M
  qr.addData(payload, 'Byte');
  qr.make();
  return qr.createDataURL(4, 8);
}

function entwurfText_(r, abs) {
  return [
    'Hallo' + (r.klient ? ' ' + r.klient.split(' ')[0] : '') + ',',
    '',
    'anbei die Rechnung ' + r.nummer + ' über ' + formatEuro_(r.betrag) + '.',
    String(r.status).toLowerCase() === 'bezahlt' ? 'Die Zahlung ist bereits eingegangen, danke!' : 'Bitte überweise den Betrag bis ' + datumDe_(r.faellig) + ' mit dem Verwendungszweck „Rechnung ' + r.nummer + '“.',
    '',
    'Liebe Grüße',
    abs.name,
  ].join('\n');
}

// ---------- Rechnungsliste (Google Sheet) ----------

function rechnungsliste_(jahr, anlegen) {
  var leer = { sheet: null, rows: [] };
  var ordner;
  try { ordner = jahresordner_(BUERO.ORDNER_AUSGANG, jahr, anlegen); } catch (e) { if (anlegen) throw e; return leer; }
  if (!ordner) return leer;
  var name = BUERO.RECHNUNGSLISTE_NAME + ' ' + jahr;
  var it = ordner.getFilesByName(name);
  var ss;
  if (it.hasNext()) ss = SpreadsheetApp.open(it.next());
  else if (anlegen) {
    ss = SpreadsheetApp.create(name);
    DriveApp.getFileById(ss.getId()).moveTo(ordner);
    ss.getSheets()[0].appendRow(LISTE_SPALTEN).setFrozenRows(1);
  } else return leer;
  var sheet = ss.getSheets()[0];
  var werte = sheet.getDataRange().getValues();
  var kopf = werte[0] || LISTE_SPALTEN;
  var idx = function (n) { return kopf.indexOf(n); };
  var rows = werte.slice(1).map(function (z, i) {
    var pdf = String(z[idx('PDF')] || '');
    var id = pdf.match(/\/d\/([\w-]+)/);
    return {
      zeile: i + 2,
      nummer: String(z[idx('Nummer')] || '').trim(),
      datum: istDatum_(z[idx('Datum')]) ? z[idx('Datum')] : null,
      klient: String(z[idx('Klient')] || ''),
      adresse: String(z[idx('Adresse')] || ''),
      email: String(z[idx('E-Mail')] || ''),
      leistung: String(z[idx('Leistung')] || ''),
      betrag: typeof z[idx('Betrag')] === 'number' ? z[idx('Betrag')] : zahlParse_(z[idx('Betrag')]),
      faellig: istDatum_(z[idx('Fällig')]) ? z[idx('Fällig')] : null,
      status: String(z[idx('Status')] || ''),
      bezahltAm: istDatum_(z[idx('Bezahlt am')]) ? z[idx('Bezahlt am')] : null,
      pdf: pdf,
      pdfId: id ? id[1] : null,
      erzeugen: String(z[idx('Erzeugen')] || ''),
      quelle: String(z[idx('Quelle')] || ''),
    };
  }).filter(function (r) { return r.nummer || r.klient || r.betrag; });
  return { sheet: sheet, rows: rows };
}

function zeileSchreiben_(liste, r, zeile) {
  var werte = [r.nummer, r.datum, r.klient, r.adresse, r.email, r.leistung, r.betrag, r.faellig, r.status, r.bezahltAm || '', r.pdf || '', r.erzeugen || '', r.quelle || ''];
  if (zeile) liste.sheet.getRange(zeile, 1, 1, werte.length).setValues([werte]);
  else {
    liste.sheet.appendRow(werte);
    r.zeile = liste.sheet.getLastRow();
    liste.rows.push(r);
  }
}

function alsBezahlt_(liste, r, heute, testlauf) {
  r.status = 'bezahlt';
  r.bezahltAm = heute;
  if (!testlauf) zeileSchreiben_(liste, r, r.zeile);
}
