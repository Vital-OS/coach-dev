/**
 * Einmalige Einrichtung und Wartung – im Apps-Script-Editor von Hand ausführen.
 */

var PFLICHT_PROPERTIES = ['RECHNUNG_NAME', 'RECHNUNG_STRASSE', 'RECHNUNG_PLZ_ORT', 'RECHNUNG_EMAIL', 'KONTOINHABER', 'IBAN'];
var OPTIONALE_PROPERTIES = ['RECHNUNG_TELEFON', 'BIC', 'LINEAR_API_KEY', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'NOTIFY_EMAIL', 'DRY_RUN', 'GEWERBE_HINWEIS_AUS', 'GEWERBE_HINWEIS_GESENDET'];

/** Legt die beiden Zeit-Trigger an (ersetzt vorhandene dieses Skripts). */
function triggerEinrichten() {
  triggerEntfernen();
  // Täglich 18 Uhr; am Wochenende beendet sich der Lauf sofort.
  ScriptApp.newTrigger('runZahlungenUndRechnungen').timeBased().everyDays(1).atHour(18).inTimezone('Europe/Vienna').create();
  ScriptApp.newTrigger('runBueroCheck').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(9).inTimezone('Europe/Vienna').create();
  console.log('Trigger angelegt: werktags ~18 Uhr Zahlungen & Rechnungen, sonntags ~9 Uhr Büro-Check.');
}

function triggerEntfernen() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['runZahlungenUndRechnungen', 'runBueroCheck'].indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
}

/** Prüft Properties, Drive-Ordner und Linear-Zugang. Schreibt nichts. */
function einrichtungPruefen() {
  var fehlt = PFLICHT_PROPERTIES.filter(function (n) { return !prop_(n); });
  console.log(fehlt.length ? 'Fehlende Script Properties: ' + fehlt.join(', ') : 'Alle Pflicht-Properties gesetzt.');
  console.log('Optional gesetzt: ' + OPTIONALE_PROPERTIES.filter(function (n) { return prop_(n); }).join(', '));
  console.log('Modus: ' + (istTestlauf_() ? 'TESTLAUF (DRY_RUN nicht „false“) – es wird nichts geschrieben oder verschickt.' : 'SCHARF'));
  var bh = buchhaltung_();
  console.log('Drive ok: ' + bh.getName() + ' gefunden.');
  if (prop_('LINEAR_API_KEY')) {
    var log = neuesProtokoll_('Prüfung', true);
    linearFaellige_(new Date(), log);
    console.log('Linear ok.');
  }
  console.log('Trigger: ' + ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }).join(', '));
}

/**
 * Legt eine MUSTER-Rechnung als PDF in Ausgangsrechnungen/<Jahr>/_Muster ab,
 * ohne Nummer zu verbrauchen und ohne Listeneintrag. Zum Prüfen von Layout
 * und QR-Code (mit der eigenen Banking-App scannen, nicht bezahlen).
 */
function musterRechnungErzeugen() {
  var heute = new Date();
  var r = {
    nummer: 'MUSTER', datum: heute, klient: 'Max Muster', adresse: 'Musterstraße 1, 1010 Wien', email: '',
    leistung: BUERO.LEISTUNG_STANDARD.text, betrag: 90, faellig: plusTage_(heute, BUERO.ZAHLUNGSZIEL_TAGE), status: 'offen',
  };
  var ordner = unterordner_(jahresordner_(BUERO.ORDNER_AUSGANG, heute.getFullYear(), true), '_Muster', true);
  var datei = ordner.createFile(rechnungPdf_(r, absender_()));
  console.log('Muster-PDF: ' + datei.getUrl());
}
