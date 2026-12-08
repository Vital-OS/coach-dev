/**
 * CTO-WACHE – Konfiguration.
 *
 * Alle Werte kommen aus den Script Properties (Projekteinstellungen).
 * Im Code stehen keine Schlüssel. Mails gehen nur an DANIEL_EMAIL.
 *
 * Pflicht:  DANIEL_EMAIL, GITHUB_TOKEN (für die Wochenliste)
 * Optional: DRY_RUN (Standard = Testlauf, erst „false“ schaltet scharf),
 *           DECISIONS_REPO (nimmsel23/vos), DECISIONS_BRANCH (main),
 *           LINEAR_API_KEY, LINEAR_TEAM_KEY (ELD),
 *           LINEAR_OWNER_LABEL (Owner-Entscheidung),
 *           SIGNAL_QUERY, CEO_POSTFACH (nimmsel23+ceo@gmail.com)
 *
 * SIGNALE_ZULETZT schreibt das Skript selbst (Zeitpunkt des letzten scharfen Laufs).
 */
var CTO_WACHE = {
  ZEITZONE: 'Europe/Vienna',
  DECISIONS_REPO: 'nimmsel23/vos',
  DECISIONS_BRANCH: 'main',
  LINEAR_TEAM: 'ELD',
  LINEAR_LABEL: 'Owner-Entscheidung',
  CEO_POSTFACH: 'nimmsel23+ceo@gmail.com',
  TAGE_RUECKBLICK: 7,
  ERSTER_RUECKBLICK_STUNDEN: 36,
  MAX_PUNKTE: 15,
  /** Höchstens so viele Commit-Details je Wochenlauf. Commits ohne .md zählen nicht als Treffer. */
  MAX_COMMIT_ABRUFE: 80,
  /** Gmail-Seite. Die Suche blättert, bis das Zeitfenster durch ist. */
  MAX_THREADS: 50,
  MAX_SUCHSEITEN: 10,
  FEHLER_MAIL_PAUSE_TAGE: 3,
  WURZELN: ['org/DECISIONS/', 'cto/'],
  BETREFF_WOCHE: '[CTO] Technik-Entscheidungen der Woche',
  BETREFF_SIGNALE: '[CTO] Signale',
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

function decisionsRepo_() {
  var repo = cfg_('DECISIONS_REPO', CTO_WACHE.DECISIONS_REPO).trim();
  var m = repo.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (!m) throw new Error('DECISIONS_REPO muss die Form owner/name haben.');
  return { owner: m[1], name: m[2], voll: m[1] + '/' + m[2] };
}

function decisionsBranch_() {
  return cfg_('DECISIONS_BRANCH', CTO_WACHE.DECISIONS_BRANCH).trim() || CTO_WACHE.DECISIONS_BRANCH;
}

function ceoPostfach_() {
  return cfg_('CEO_POSTFACH', CTO_WACHE.CEO_POSTFACH).trim().toLowerCase();
}

function linearTeam_() {
  return cfg_('LINEAR_TEAM_KEY', CTO_WACHE.LINEAR_TEAM).trim() || CTO_WACHE.LINEAR_TEAM;
}

function linearOwnerLabel_() {
  return cfg_('LINEAR_OWNER_LABEL', CTO_WACHE.LINEAR_LABEL).trim() || CTO_WACHE.LINEAR_LABEL;
}
