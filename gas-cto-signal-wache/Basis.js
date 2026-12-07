/** Testlauf: Script Property DRY_RUN ist standardmäßig an. Erst „false“ schaltet scharf. */
function istTestlauf_() {
  var v = PropertiesService.getScriptProperties().getProperty('DRY_RUN');
  return v !== 'false';
}

function cfg_(key, fallback) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  return v === null || v === '' ? fallback : v;
}

function danielEmail_() {
  var mail = cfg_('DANIEL_EMAIL', '');
  if (!mail) throw new Error('Script Property DANIEL_EMAIL fehlt. Ohne sie verschickt das Skript nichts.');
  return mail;
}

function fmtJetzt_() {
  return Utilities.formatDate(new Date(), 'Europe/Vienna', 'dd.MM. HH:mm');
}

/** Dekodiert HTML-Entities, die Zapier auch im Plain-Body hinterlässt. */
function htmlDekodieren_(s) {
  return String(s || '')
    .replace(/&gt;/g, '>').replace(/&lt;/g, '<')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}
