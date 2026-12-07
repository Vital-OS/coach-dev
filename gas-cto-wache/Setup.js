/**
 * Trigger einmalig per Hand anlegen: im Editor `triggerEinrichten` ausführen.
 * Entfernen: `triggerEntfernen`.
 *
 * getProjectTriggers liefert nur Trigger dieses Skript-Projekts.
 * Gelöscht werden nur die Handler dieser Datei, nichts anderes.
 * Google trifft atHour/nearMinute auf etwa ±15 Minuten.
 */
var TRIGGER_ = [
  { fn: 'wochenlisteTechnik', art: 'woche', tag: 'MONDAY', stunde: 16, minute: 0 },
  { fn: 'tagesSignale', art: 'woche', tag: 'MONDAY', stunde: 8, minute: 30 },
  { fn: 'tagesSignale', art: 'woche', tag: 'TUESDAY', stunde: 8, minute: 30 },
  { fn: 'tagesSignale', art: 'woche', tag: 'WEDNESDAY', stunde: 8, minute: 30 },
  { fn: 'tagesSignale', art: 'woche', tag: 'THURSDAY', stunde: 8, minute: 30 },
  { fn: 'tagesSignale', art: 'woche', tag: 'FRIDAY', stunde: 8, minute: 30 },
];

function triggerEinrichten() {
  danielEmail_();
  triggerEntfernen();
  TRIGGER_.forEach(function (t) {
    var b = ScriptApp.newTrigger(t.fn).timeBased().inTimezone(CTO_WACHE.ZEITZONE);
    b = b.onWeekDay(ScriptApp.WeekDay[t.tag]);
    b.atHour(t.stunde).nearMinute(t.minute).create();
  });
  console.log('Trigger angelegt: ' + TRIGGER_.map(function (t) { return t.fn + ' ' + t.tag + ' ' + t.stunde + ':' + pad_(t.minute, 2); }).join(', '));
  console.log('Modus: ' + (istTestlauf_() ? 'TESTLAUF (DRY_RUN nicht „false“): es wird nichts verschickt.' : 'SCHARF'));
}

function triggerEntfernen() {
  var namen = [];
  TRIGGER_.forEach(function (t) {
    if (namen.indexOf(t.fn) === -1) namen.push(t.fn);
  });
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (namen.indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
}

/** Prüft Properties und ob GitHub, optional Linear und Gmail antworten. Schreibt nur ins Log. */
function einrichtungPruefen() {
  var pflicht = ['DANIEL_EMAIL', 'GITHUB_TOKEN'];
  var optional = ['LINEAR_API_KEY', 'DECISIONS_REPO', 'DECISIONS_BRANCH', 'LINEAR_TEAM_KEY', 'LINEAR_OWNER_LABEL', 'SIGNAL_QUERY', 'CEO_POSTFACH', 'DRY_RUN'];
  pflicht.forEach(function (k) {
    console.log(k + ': ' + (prop_(k) ? 'gesetzt' : 'FEHLT'));
  });
  optional.forEach(function (k) {
    console.log(k + ': ' + (prop_(k) ? 'gesetzt' : 'Standard'));
  });
  console.log('Modus: ' + (istTestlauf_() ? 'TESTLAUF (DRY_RUN nicht „false“)' : 'SCHARF'));
  console.log('Repo: ' + (function () { try { return decisionsRepo_().voll + ' @ ' + decisionsBranch_(); } catch (e) { return maskieren_(e.message); } })());
  console.log('CEO-Postfach: ' + ceoPostfach_());
  if (prop_('GITHUB_TOKEN')) {
    try {
      var g = githubErreichbar_();
      console.log('GitHub: erreichbar, Repo ' + g.repo + (g.privat ? ' (privat)' : ' (öffentlich)') + ', Default-Branch ' + (g.defaultBranch || 'unbekannt'));
    } catch (e) {
      console.log('GitHub: nicht erreichbar: ' + maskieren_(e.message));
    }
  } else {
    console.log('GitHub: übersprungen, GITHUB_TOKEN fehlt');
  }
  if (prop_('LINEAR_API_KEY')) {
    try {
      console.log('Linear: ' + (linearErreichbar_() ? 'erreichbar' : 'Antwort ohne Konto'));
    } catch (e) {
      console.log('Linear: nicht erreichbar: ' + maskieren_(e.message));
    }
  } else {
    console.log('Linear: nicht eingerichtet (optional)');
  }
  try {
    var q = signalSuchquery_(prop_('SIGNAL_QUERY'), gmailAfterTag_(signaleSeit_()));
    var n = GmailApp.search(q, 0, 1).length;
    console.log('Gmail: erreichbar, Suchanfrage gültig, Probe ' + n + ' Thread(s). Inhalte nicht ins Log geschrieben.');
  } catch (e) {
    console.log('Gmail: nicht erreichbar: ' + maskieren_(e.message));
  }
  var namen = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  console.log('Trigger: ' + (namen.join(', ') || 'keine'));
}

/** Schickt Daniel eine Testmail. Der einzige Versand, der nicht von DRY_RUN abhängt. */
function testMailAnDaniel() {
  MailApp.sendEmail({
    to: danielEmail_(),
    subject: '[CTO] Test',
    body: 'Wenn Du das liest, kommt die CTO-Wache bei Dir an. Es ist nichts gelöscht und nichts beantwortet worden.',
    name: 'CTO-Wache',
  });
}

/** Beide Läufe nur im Testlauf. Es wird nichts verschickt und SIGNALE_ZULETZT nicht gesetzt. */
function testlaufAlle() {
  if (!istTestlauf_()) throw new Error('testlaufAlle läuft nur, solange DRY_RUN nicht „false“ ist.');
  wochenlisteTechnik();
  tagesSignale();
}
