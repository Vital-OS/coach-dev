/**
 * Einrichtung und Wartung – im Apps-Script-Editor von Hand ausführen.
 * Zeiten: Europe/Vienna. Apps Script trifft die Stunde nur auf etwa ±15 Minuten.
 */

var PFLICHT_PROPERTIES = ['DANIEL_EMAIL'];
var OPTIONALE_PROPERTIES = [
  'GEMINI_API_KEY', 'GEMINI_MODEL', 'GITHUB_TOKEN', 'GITHUB_REPO',
  'YOUTUBE_API_KEY', 'YOUTUBE_CHANNEL_ID', 'GBP_TEXT_URL', 'GBP_TEXT',
  'GITHUB_ISSUES_TOKEN', 'ISSUE_REPO',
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

/** Prüft Properties und, wenn ein GitHub-Token da ist, Quell-Repo und Issue-Repo. Schreibt nichts. */
function einrichtungPruefen() {
  var fehlt = PFLICHT_PROPERTIES.filter(function (n) { return !prop_(n); });
  console.log(fehlt.length ? 'Fehlende Script Properties: ' + fehlt.join(', ') : 'Alle Pflicht-Properties gesetzt.');
  console.log('Optional gesetzt: ' + OPTIONALE_PROPERTIES.filter(function (n) { return prop_(n); }).join(', '));
  console.log('Modus: ' + (istTestlauf_() ? 'TESTLAUF (DRY_RUN nicht „false“) – keine Mail, keine Issues.' : 'SCHARF'));
  if (!prop_('GEMINI_API_KEY')) console.log('nicht eingerichtet');
  if (!prop_('GBP_TEXT_URL') && !prop_('GBP_TEXT')) console.log('Google Business Profile nicht scriptbar');
  if (issueToken_()) {
    try {
      var quelle = githubApi_('get', '/repos/' + githubRepo_());
      console.log('GitHub Quell-Repo ok: ' + githubRepo_() + (quelle.private ? ' (privat)' : ' (öffentlich)'));
    } catch (e) {
      console.log('GitHub Quell-Repo nicht lesbar: ' + e.message);
    }
    try {
      var kontext = githubIssueKontext_();
      console.log('GitHub-Issues ok: ' + kontext.repo + (kontext.privat ? ' (privat)' : ' (öffentlich)') +
        (kontext.schreiben ? ', Schreibrecht ja' : ', Schreibrecht NEIN: Token braucht „Issues: Lesen und Schreiben“'));
    } catch (e) {
      console.log('GitHub-Issues nicht erreichbar: ' + e.message);
    }
  } else {
    console.log('GITHUB_TOKEN fehlt: kein Repo-Abgleich, keine THE-FIRE-Issues');
  }
  var trigger = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  console.log('Trigger: ' + trigger.join(', '));
}

/** Beide Routinen im Testlauf, auch wenn DRY_RUN schon „false“ ist. Keine Mail, keine Issues, kein Tagesstempel. */
function testlaufAlle() {
  console.log('testlaufAlle: es wird nichts verschickt und kein Issue angelegt.');
  laufKonsistenz_(true, true, new Date());
  laufFire_(true, true, new Date());
}
