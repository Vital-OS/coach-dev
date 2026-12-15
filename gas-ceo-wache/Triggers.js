/**
 * Trigger einmalig per Hand anlegen: im Editor `triggerEinrichten` ausführen.
 * Entfernen: `triggerEntfernen`. Zeiten gelten in Europe/Vienna (Google löst „nearMinute“ auf ±15 Minuten genau aus).
 *
 * Journal-Check und Journal-Impuls sind abgeschaltet (Daniel, 06.12.2026: die Journal-Video-Impulse bringen nichts).
 * `triggerEinrichten` legt für sie keinen Trigger an und löscht vorhandene Journal-Trigger.
 * Der Code in Journal.js bleibt, läuft aber nur, wenn man ihn von Hand startet.
 */
var TRIGGER_ = [
  { fn: 'runMontagWochenkurs', art: 'woche', tag: 'MONDAY', stunde: 7, minute: 5 },
  { fn: 'runMittwochPipeline', art: 'woche', tag: 'WEDNESDAY', stunde: 9, minute: 0 },
  { fn: 'runDonnerstagKursCheck', art: 'woche', tag: 'THURSDAY', stunde: 16, minute: 0 },
  { fn: 'runFreitagWochenbilanz', art: 'woche', tag: 'FRIDAY', stunde: 7, minute: 5 },
];

/** Abgeschaltet, werden nicht angelegt, vorhandene werden gelöscht. */
var JOURNAL_TRIGGER_AUS_ = ['runJournalCheck', 'runJournalImpuls'];

function triggerEinrichten() {
  danielEmail_(); // bricht ab, wenn DANIEL_EMAIL fehlt
  triggerEntfernen();
  TRIGGER_.forEach(function (t) {
    var b = ScriptApp.newTrigger(t.fn).timeBased().inTimezone(CEO_WACHE.ZEITZONE);
    if (t.art === 'taeglich') b = b.everyDays(1);
    else b = b.onWeekDay(ScriptApp.WeekDay[t.tag]);
    b.atHour(t.stunde).nearMinute(t.minute).create();
  });
  console.log('Trigger angelegt: ' + TRIGGER_.map(function (t) { return t.fn; }).join(', '));
  console.log('Journal-Check und Journal-Impuls: abgeschaltet, kein Trigger angelegt.');
  console.log('Modus: ' + (istTestlauf_() ? 'TESTLAUF (DRY_RUN nicht „false“): es wird nichts verschickt oder geschrieben.' : 'SCHARF'));
}

function triggerEntfernen() {
  var namen = TRIGGER_.map(function (t) { return t.fn; }).concat(JOURNAL_TRIGGER_AUS_);
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (namen.indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
}

/** Prüft, welche Properties gesetzt sind. Liest nichts aus fremden Diensten, schreibt nichts. */
function einrichtungPruefen() {
  var quellen = {
    'Empfänger (Pflicht)': ['DANIEL_EMAIL'],
    'Freitag (Buffer)': ['BUFFER_API_KEY'],
    'Journal-Kommentar auf GitHub-Issue (optional)': ['JOURNAL_ISSUE', 'GITHUB_ISSUES_TOKEN'],
    'Montag/Mittwoch/Donnerstag/Freitag (GitHub)': ['GITHUB_TOKEN'],
    'Mittwoch/Freitag (Calendly)': ['CALENDLY_TOKEN'],
    'Mittwoch/Freitag (Stripe)': ['STRIPE_API_KEY'],
    'Mittwoch/Freitag (PayPal)': ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET'],
    'Freitag (Rechnungsliste, optional)': ['RECHNUNGSLISTE_SHEET_ID'],
  };
  // Fine-grained Tokens gelten nur für einen Owner. Vital-OS ist Standard in GITHUB_OWNERS.
  if (githubOwners_().indexOf('Vital-OS') !== -1) {
    quellen['GitHub Vital-OS (optional)'] = ['GITHUB_TOKEN_VITAL_OS'];
  }
  Object.keys(quellen).forEach(function (name) {
    var fehlt = quellen[name].filter(function (k) { return !prop_(k); });
    var status = !fehlt.length ? 'ok' : (/optional/.test(name) ? 'nicht eingerichtet ' : 'FEHLT ') + fehlt.join(', ');
    console.log(name + ': ' + status);
  });
  console.log('GitHub-Owner: ' + githubOwners_().join(', ') + (prop_('GITHUB_TOKEN') ? '' : ' (ohne Token nur öffentliche Repos)'));
  console.log('Modus: ' + (istTestlauf_() ? 'TESTLAUF (DRY_RUN nicht „false“)' : 'SCHARF'));
  console.log('Trigger: ' + (ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }).join(', ') || 'keine'));
  console.log('Journal-Check und Journal-Impuls: abgeschaltet (Daniel, 06.12.2026)');
  var journal = ScriptApp.getProjectTriggers().filter(function (t) { return JOURNAL_TRIGGER_AUS_.indexOf(t.getHandlerFunction()) !== -1; });
  if (journal.length) console.log('Vorhandene Journal-Trigger noch aktiv: ' + journal.map(function (t) { return t.getHandlerFunction(); }).join(', ') + '. triggerEinrichten löscht sie.');
}

/** Schickt Daniel eine Testmail, auch im Testlauf. Der einzige Versand, der nicht von DRY_RUN abhängt. */
function testMailAnDaniel() {
  MailApp.sendEmail({
    to: danielEmail_(),
    subject: '[CEO-Wache] Test',
    body: 'Wenn Du das liest, funktioniert der Versand an Dich.',
    name: 'CEO-Wache',
    noReply: false,
  });
}

/**
 * Probelauf aller fünf Routinen. Im Testlauf (Standard) steht jede Mail nur im Log.
 * Mit DRY_RUN=false würde das echte Mails verschicken, darum ist der Schutz hier doppelt.
 */
function testlaufAlle() {
  if (!istTestlauf_()) throw new Error('testlaufAlle läuft nur mit DRY_RUN ungleich „false“. Erst DRY_RUN löschen oder auf true setzen.');
  [runJournalCheck, runJournalImpuls, runMontagWochenkurs, runMittwochPipeline, runDonnerstagKursCheck, runFreitagWochenbilanz]
    .forEach(function (f) { f(); });
}
