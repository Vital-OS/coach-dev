/** Einrichtung prüfen: Properties, Labels, GitHub-Zugriff. */
var PFLICHT_PROPERTIES = ['DANIEL_EMAIL', 'GITHUB_TOKEN'];
var OPTIONALE_PROPERTIES = ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'DRY_RUN'];

function einrichtungPruefen() {
  var props = PropertiesService.getScriptProperties();
  var protokoll = [];
  PFLICHT_PROPERTIES.forEach(function (k) {
    protokoll.push(k + ': ' + (props.getProperty(k) ? 'ok' : 'FEHLT'));
  });
  OPTIONALE_PROPERTIES.forEach(function (k) {
    protokoll.push(k + ': ' + (props.getProperty(k) ? 'ok' : 'optional fehlt'));
  });
  protokoll.push('Modus: ' + (istTestlauf_() ? 'TESTLAUF (DRY_RUN nicht „false“) – es wird nichts geschrieben.' : 'SCHARF'));
  try {
    var user = ghFetch_('/user', 'get');
    protokoll.push('GitHub-Token: ok als ' + (user.login || '?'));
  } catch (e) {
    protokoll.push('GitHub-Token: FEHLER – ' + e.message);
  }
  var text = 'CTO-Signal-Wache – Einrichtung\n\n' + protokoll.join('\n');
  anDaniel_('einrichtungPruefen', text);
  return text;
}
