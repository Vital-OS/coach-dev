/**
 * Einrichtung und Wartung – im Apps-Script-Editor von Hand ausführen.
 * Zeiten: Europe/Vienna. Apps Script trifft die Stunde nur auf etwa ±15 Minuten.
 */

var PFLICHT_PROPERTIES = ['DANIEL_EMAIL'];
var OPTIONALE_PROPERTIES = [
  'GEMINI_API_KEY', 'GEMINI_MODEL', 'GITHUB_TOKEN', 'GITHUB_REPO',
  'YOUTUBE_API_KEY', 'YOUTUBE_CHANNEL_ID', 'GBP_TEXT_URL', 'GBP_TEXT',
  'LINEAR_API_KEY', 'LINEAR_TEAM', 'LINEAR_PROJEKT', 'LINEAR_STATUS',
  'BEFUNDE_SHEET_ID', 'ZUSAETZLICHE_NAMEN', 'VITALOS_URL', 'DRY_RUN',
];

function triggerEinrichten() {
  if (!danielEmail_()) throw new Error('Script Property DANIEL_EMAIL fehlt. Ohne sie werden keine Trigger angelegt.');
  triggerEntfernen();
  ScriptApp.newTrigger('runKonsistenzCheck').timeBased().onWeekDay(ScriptApp.WeekDay.WEDNESDAY).atHour(9).inTimezone('Europe/Vienna').create();
  ScriptApp.newTrigger('runFireEntwuerfe').timeBased().onWeekDay(ScriptApp.WeekDay.FRIDAY).atHour(9).inTimezone('Europe/Vienna').create();
  console.log('Trigger angelegt: mittwochs ~09:00 Konsistenz, freitags ~09:00 THE FIRE. Die Stunde gilt ±15 Minuten.');
}

function triggerEntfernen() {
  var namen = ['runKonsistenzCheck', 'runFireEntwuerfe'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (namen.indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
}

/** Prüft Properties und, wenn ein Linear-Key da ist, Workspace, Team und Projekt. Schreibt nichts. */
function einrichtungPruefen() {
  var fehlt = PFLICHT_PROPERTIES.filter(function (n) { return !prop_(n); });
  console.log(fehlt.length ? 'Fehlende Script Properties: ' + fehlt.join(', ') : 'Alle Pflicht-Properties gesetzt.');
  console.log('Optional gesetzt: ' + OPTIONALE_PROPERTIES.filter(function (n) { return prop_(n); }).join(', '));
  console.log('Modus: ' + (istTestlauf_() ? 'TESTLAUF (DRY_RUN nicht „false“) – keine Mail, kein Linear-Schreiben.' : 'SCHARF'));
  if (!prop_('GEMINI_API_KEY')) console.log('nicht eingerichtet');
  if (!prop_('GBP_TEXT_URL') && !prop_('GBP_TEXT')) console.log('Google Business Profile nicht scriptbar');
  if (prop_('LINEAR_API_KEY')) {
    try {
      var kontext = linearKontext_();
      console.log('Linear ok: ' + kontext.team.key + ' / ' + kontext.projekt.name + (kontext.fallback ? ' / ' + PRW.STATUS_FALLBACK : ''));
    } catch (e) {
      console.log('Linear nicht erreichbar: ' + e.message);
    }
  }
  var trigger = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  console.log('Trigger: ' + trigger.join(', '));
}

/** Beide Routinen im Testlauf, auch wenn DRY_RUN schon „false“ ist. Keine Mail, kein Linear-Schreiben, kein Tagesstempel. */
function testlaufAlle() {
  console.log('testlaufAlle: es wird nichts verschickt und nichts in Linear geschrieben.');
  laufKonsistenz_(true, true, new Date());
  laufFire_(true, true, new Date());
}
