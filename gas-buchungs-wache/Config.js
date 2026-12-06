/**
 * BUCHUNGS-WACHE – Konfiguration.
 *
 * Alles, was ohne Programmierkenntnisse zu ändern ist, steht im Block BUCHUNG.
 * Schlüssel (LINEAR_API_KEY, DANIEL_EMAIL) stehen nur in den Script Properties,
 * nie hier und nie im Repo.
 *
 * Das Skript merkt sich ausschließlich den Zeitstempel des letzten Laufs
 * (Property BUCHUNG_CURSOR). Keine Titel, keine Beschreibungen, keine Namen.
 */

var BUCHUNG = {
  // Linear-Workspace Eldanioo, Team ELD. Nur lesen.
  workspace: 'Eldanioo',
  teamKey: 'ELD',
  teamId: 'e933732a-1dd9-4dba-a8e3-e927bda16365',

  // Ein Treffer aus dieser Liste in Titel oder Beschreibung reicht.
  // Klein geschrieben; Umlaute egal (ä = ae). „fire“ allein steht hier bewusst
  // nicht — das würde Firebase/Firestore treffen. Siehe schwach.
  stark: [
    'the fire',
    '4x4',
    'buchung',
    'gebucht',
    'neuer klient',
    'neue klientin',
    'neuen klienten',
    'neuem klienten',
    'neue klienten'
  ],

  // Zählen nur zu zweit oder zusammen mit einem starken Treffer.
  // „start“ allein (Deploy-Start) und „fire“ allein (Firebase) lösen nichts aus.
  // „fire“ und „start“ zusammen gelten als THE-FIRE-Start.
  schwach: ['fire', 'start'],

  // Label-Name, exakt, Groß/Klein egal. Trifft das Label, ist es eine Buchung,
  // auch ohne Stichwort. Leer lassen ('') schaltet die Label-Prüfung ab.
  label: 'Buchung',

  // Typische Erzeuger (Mara Holm, Ilse Kern). Nur Hinweis in der Doku —
  // sie filtern nicht. Eine Buchung von jemand anderem wird genauso gemeldet.
  typischeErzeuger: ['Mara Holm', 'Ilse Kern'],

  // Erster Lauf ohne Cursor: 0 = Cursor auf jetzt setzen, nichts nachmelden.
  // Größer als 0 = so viele Stunden rückwirkend prüfen und Treffer mailen.
  erstlaufStunden: 0,

  // testBuchungsWache schaut, wenn noch kein Cursor steht, so viele Stunden
  // zurück. Verschickt nichts und schreibt den Cursor nicht.
  testStunden: 24,

  // Linear liefert neueste Issues zuerst. Wir lesen alle Seiten, bevor eine
  // Mail rausgeht und bevor der Cursor rückt. Reicht das nicht, bricht der
  // Lauf ab: Cursor bleibt, nichts wird gemeldet (lieber nachholen als Lücken).
  maxSeiten: 40
};

function cfg_(key, fallback) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  return v === null || v === '' ? fallback : v;
}

function danielEmail_() {
  var mail = cfg_('DANIEL_EMAIL', '');
  if (!mail) throw new Error('Script Property DANIEL_EMAIL fehlt. Ohne sie verschickt das Skript nichts.');
  return mail.trim().toLowerCase();
}

function linearKey_() {
  var key = cfg_('LINEAR_API_KEY', '');
  if (!key) throw new Error('Script Property LINEAR_API_KEY fehlt.');
  return key;
}

function teamId_() {
  return cfg_('LINEAR_TEAM_ID', BUCHUNG.teamId);
}
