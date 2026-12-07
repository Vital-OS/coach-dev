/**
 * KLIENTEN-WACHE – Konfiguration und harte Regeln.
 *
 * Alle Werte kommen aus den Script Properties (Projekteinstellungen).
 * Im Code stehen keine Namen, keine Kontakte und keine Schlüssel.
 *
 * Pflicht:   DANIEL_EMAIL
 * Optional:  SUPABASE_URL, SUPABASE_SECRET_KEY, LINEAR_API_KEY, GEMINI_API_KEY,
 *            LINEAR_TEAM_KEY (Default ELD), INTERESSENT_LABEL (Default Interessent),
 *            TERMIN_STICHWORTE, ERSTGESPRAECH_STICHWORT, NACHFASS_TAGE,
 *            HINWEISE_IN_SUPABASE (true/false)
 */

function cfg_(key, fallback) {
  const v = PropertiesService.getScriptProperties().getProperty(key);
  return v === null || v === '' ? fallback : v;
}

function danielEmail_() {
  const mail = cfg_('DANIEL_EMAIL', '');
  if (!mail) throw new Error('Script Property DANIEL_EMAIL fehlt. Ohne sie verschickt das Skript nichts.');
  return mail.trim().toLowerCase();
}

function terminStichworte_() {
  return cfg_('TERMIN_STICHWORTE', 'Training,Session,Einheit,THE FIRE,Coaching')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}

function nachfassTage_() {
  return Number(cfg_('NACHFASS_TAGE', '3')) || 3;
}

/** Eigene Adressen von Daniel (Script-Owner + DANIEL_EMAIL), damit sie nie als „neuer Kontakt“ zählen. */
function eigeneAdressen_() {
  const own = [danielEmail_()];
  try { own.push(Session.getEffectiveUser().getEmail().toLowerCase()); } catch (e) {}
  try { GmailApp.getAliases().forEach(a => own.push(a.toLowerCase())); } catch (e) {}
  return own;
}

/* ---------- Gedächtnis gegen Doppelmeldungen ---------- */

function schonGemeldet_(bereich, id) {
  const key = 'seen_' + bereich;
  const list = JSON.parse(cfg_(key, '[]'));
  return list.indexOf(id) !== -1;
}

function alsGemeldetMerken_(bereich, id) {
  const key = 'seen_' + bereich;
  const props = PropertiesService.getScriptProperties();
  const list = JSON.parse(props.getProperty(key) || '[]');
  list.push(id);
  props.setProperty(key, JSON.stringify(list.slice(-400)));
}

/* ---------- Datum ---------- */

function fmtDatum_(d) {
  return Utilities.formatDate(d, 'Europe/Vienna', 'EEE dd.MM.yyyy');
}

function fmtZeit_(d) {
  return Utilities.formatDate(d, 'Europe/Vienna', 'dd.MM. HH:mm');
}

function tageZwischen_(a, b) {
  return Math.floor((b.getTime() - a.getTime()) / 86400000);
}
