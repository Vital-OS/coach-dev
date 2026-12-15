/**
 * CEO-WACHE – Konfiguration und harte Regeln.
 *
 * Alle Werte kommen aus den Script Properties (Projekteinstellungen).
 * Im Code stehen keine Schlüssel, keine Namen und keine Kontakte.
 *
 * Pflicht:  DANIEL_EMAIL (einziger Empfänger)
 * Optional: DRY_RUN (Standard = Testlauf, erst „false“ schaltet scharf),
 *           LEAD_LABEL (Interessent: GitHub-Label für Leads),
 *           JOURNAL_ISSUE (owner/repo#Nummer, Ziel des Journal-Kommentars, leer = kein Kommentar),
 *           JOURNAL_KOMMENTAR (true/false), GITHUB_ISSUES_TOKEN (nur zum Kommentieren),
 *           GITHUB_TOKEN, GITHUB_TOKEN_<OWNER>, GITHUB_OWNERS (nimmsel23,Vital-OS),
 *           BUFFER_API_KEY, BUFFER_ORG_ID, BUFFER_IG_HANDLE (daniel.nimm),
 *           BUFFER_LINKEDIN_NAME, JOURNAL_NUR_VIDEO (true/false),
 *           CALENDLY_TOKEN, STRIPE_API_KEY, PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET,
 *           PAYPAL_ENV (live/sandbox), RECHNUNGSLISTE_SHEET_ID
 */
var CEO_WACHE = {
  ZEITZONE: 'Europe/Vienna',
  LEAD_LABEL: 'Interessent',
  JOURNAL_ISSUE: '',
  GITHUB_OWNERS: 'nimmsel23,Vital-OS',
  BUFFER_IG_HANDLE: 'daniel.nimm',
  TAGE_RUECKBLICK: 7,
  CALENDLY_VORAUS_TAGE: 14,
  MAX_ZEILEN: 40,
  MAX_SEITEN: 5,
  FEHLER_MAIL_PAUSE_TAGE: 3,
};

function prop_(name) {
  return PropertiesService.getScriptProperties().getProperty(name) || '';
}

function cfg_(name, fallback) {
  var v = prop_(name);
  return v === '' ? fallback : v;
}

function setProp_(name, wert) {
  PropertiesService.getScriptProperties().setProperty(name, String(wert));
}

function delProp_(name) {
  PropertiesService.getScriptProperties().deleteProperty(name);
}

/** Testlauf ist Standard. Nur die Property DRY_RUN=false schaltet scharf. */
function istTestlauf_() {
  var v = PropertiesService.getScriptProperties().getProperty('DRY_RUN');
  return v === null || String(v).trim().toLowerCase() !== 'false';
}

function danielEmail_() {
  var mail = cfg_('DANIEL_EMAIL', '');
  if (!mail) throw new Error('Script Property DANIEL_EMAIL fehlt. Ohne sie verschickt das Skript nichts.');
  mail = mail.trim().toLowerCase();
  if (mail.indexOf('@') === -1) throw new Error('Ungültige DANIEL_EMAIL');
  return mail;
}

function githubOwners_() {
  return cfg_('GITHUB_OWNERS', CEO_WACHE.GITHUB_OWNERS)
    .split(',')
    .map(function (s) { return s.trim(); })
    .filter(String);
}
