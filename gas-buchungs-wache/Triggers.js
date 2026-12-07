/**
 * Trigger einmalig per Hand anlegen: im Editor `installTriggers` ausführen.
 * Entfernen: `removeTriggers`. Zeitzone Europe/Vienna, stündlich.
 */
var TRIGGER_ = [
  { fn: 'runBuchungsWache', art: 'stunden', wert: 1 }
];

function installTriggers() {
  danielEmail_();
  linearKey_();
  removeTriggers();
  TRIGGER_.forEach(function (t) {
    var b = ScriptApp.newTrigger(t.fn).timeBased().inTimezone('Europe/Vienna');
    if (t.art === 'stunden') b.everyHours(t.wert).create();
  });
  console.log('Trigger angelegt: ' + TRIGGER_.map(function (t) { return t.fn; }).join(', '));
}

function removeTriggers() {
  var namen = TRIGGER_.map(function (t) { return t.fn; });
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return namen.indexOf(t.getHandlerFunction()) !== -1; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
}

/** Probelauf ohne Trigger: schickt Daniel eine Testmail, fragt Linear nicht. */
function testMailAnDaniel() {
  anDaniel_('Test', 'Wenn Du das liest, funktioniert der Versand an Dich. Buchungen werden hier nicht geprüft.');
}
