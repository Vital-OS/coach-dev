/**
 * BUCHUNGS-WACHE
 * Stündlich: neue Linear-Issues im Team ELD seit dem letzten Lauf.
 * Trifft die Heuristik (THE FIRE / 4x4 / Buchung), geht eine kurze Mail
 * an Daniel. Sonst passiert nichts — keine Mail, kein Schreibzugriff.
 *
 * Cursor: Script Property BUCHUNG_CURSOR (ISO-Zeitstempel).
 * Fällt die Mail oder Linear aus, rückt der Cursor nicht über das
 * fehlgeschlagene Issue hinaus, der nächste Lauf holt es nach.
 */

var CURSOR_KEY_ = 'BUCHUNG_CURSOR';

function runBuchungsWache() {
  linearKey_();
  danielEmail_();
  var props = PropertiesService.getScriptProperties();
  var seit = props.getProperty(CURSOR_KEY_);
  var jetzt = new Date();
  if (!seit) {
    if (!BUCHUNG.erstlaufStunden) {
      props.setProperty(CURSOR_KEY_, jetzt.toISOString());
      console.log('Erster Lauf: Cursor auf jetzt gesetzt, keine Rückschau. Alte Issues werden nicht gemeldet.');
      return;
    }
    seit = new Date(jetzt.getTime() - BUCHUNG.erstlaufStunden * 3600000).toISOString();
  }
  var ergebnis = buchungenVerarbeiten_(seit, true);
  console.log(ergebnis.bericht);
}

/**
 * Trockenlauf: lokale Beispiele plus, wenn der Key da ist, die echten
 * Issues seit dem Cursor (sonst die letzten testStunden). Keine Mail,
 * Cursor bleibt stehen.
 */
function testBuchungsWache() {
  var zeilen = ['Lokale Beispiele (keine Mail):'];
  var beispiele = [
    { title: 'Neue Buchung THE FIRE 4x4', description: 'Start: 12.01.2026' },
    { title: 'Neuer Klient', description: 'gebucht, Beginn 6. März 2026' },
    { title: 'Intake', description: 'ohne Stichwort', labels: { nodes: [{ name: 'Buchung' }] } },
    { title: 'Firestore rules deploy', description: 'Start des Watchers nach Deploy' },
    { title: 'the Firestore Index', description: 'kein Produkt' },
    { title: 'neuer Klientenordner', description: 'Vorlage kopieren' },
    { title: 'Firebase hosting', description: 'restart nach dem Release' },
    { title: 'CFO Monatsabschluss', description: 'Zahlen liegen im Sheet' },
    { title: 'Enrichment-Watcher', description: 'Start des Daemons' }
  ];
  var heute = new Date(2026, 2, 6);
  for (var i = 0; i < beispiele.length; i++) {
    var u = istFeuerBuchung_(beispiele[i]);
    var datum = startDatum_(beispiele[i].title, beispiele[i].description, heute);
    zeilen.push((u.treffer ? 'JA ' : 'nein ') + beispiele[i].title + ' — ' + u.grund + (datum ? ' — Start ' + datum : ''));
  }

  var key = '';
  try { key = cfg_('LINEAR_API_KEY', ''); } catch (e) { key = ''; }
  if (!key) {
    zeilen.push('LINEAR_API_KEY fehlt: Live-Abfrage übersprungen.');
  } else {
    var seit = cfg_(CURSOR_KEY_, '');
    if (!seit) seit = new Date(Date.now() - (BUCHUNG.testStunden || 24) * 3600000).toISOString();
    zeilen.push('Live seit ' + seit + ' (Cursor unverändert, keine Mail):');
    try {
      var still = buchungenVerarbeiten_(seit, false);
      zeilen.push(still.bericht);
    } catch (e) {
      zeilen.push('Abfrage fehlgeschlagen: ' + e.message);
    }
  }
  var bericht = zeilen.join('\n');
  console.log(bericht);
  return bericht;
}

/**
 * @param {string} seit ISO-Zeitstempel, Issues mit createdAt danach.
 * @param {boolean} senden true: Mail und Cursor fortschreiben. false: nur zählen.
 */
function buchungenVerarbeiten_(seit, senden) {
  var issues = linearNeueIssues_(seit);
  var props = senden ? PropertiesService.getScriptProperties() : null;
  var gemeldet = 0;
  var zeilen = [];
  for (var i = 0; i < issues.length; i++) {
    var issue = issues[i];
    var urteil = istFeuerBuchung_(issue);
    if (urteil.treffer) {
      var datum = startDatum_(issue.title, issue.description);
      if (senden) anDaniel_(betreffBuchung_(issue), mailtextBuchung_(issue, datum));
      gemeldet++;
      zeilen.push('JA  ' + (issue.identifier || '') + ' ' + urteil.grund);
    } else {
      zeilen.push('nein ' + (issue.identifier || '') + ' ' + urteil.grund);
    }
    // Cursor erst nach erfolgreicher Mail (oder bewusst keinem Treffer) setzen.
    if (senden && issue.createdAt) props.setProperty(CURSOR_KEY_, issue.createdAt);
  }
  var bericht = 'Geprüft: ' + issues.length + ', Treffer: ' + gemeldet + (senden ? ', gemeldet.' : ', nicht gesendet.');
  if (zeilen.length) bericht += '\n' + zeilen.join('\n');
  return { geprueft: issues.length, treffer: gemeldet, bericht: bericht };
}
