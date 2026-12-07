/**
 * Einrichtung und Tests – im Apps-Script-Editor von Hand ausführen.
 */

var TRIGGER_FUNKTION_ = 'runGutscheine';

/** Legt den Zeit-Trigger an (alle 10 Minuten, ersetzt einen vorhandenen). */
function triggerEinrichten() {
  triggerEntfernen();
  ScriptApp.newTrigger(TRIGGER_FUNKTION_).timeBased().everyMinutes(10).create();
  console.log('Trigger angelegt: ' + TRIGGER_FUNKTION_ + ' alle 10 Minuten. Modus aktuell: ' + modus_() + '.');
}

function triggerEntfernen() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === TRIGGER_FUNKTION_) ScriptApp.deleteTrigger(t);
  });
}

/** Leer oder 0 ist der Standard: keine Frist, kein Hinweis, der wie eine Warnung klingt. */
function gueltigTageHinweis_() {
  var roh = String(prop_('GUELTIG_TAGE') || '').trim();
  var n = parseInt(roh, 10);
  if (!roh || n === 0) return 'leer (Standard: keine Gültigkeit)';
  if (isNaN(n) || n < 0) return roh + ' (keine Frist, die Zeile bleibt weg)';
  return n + ' Tage ab Ausstellung';
}

/** Prüft Properties, Konto, Stripe-Zugang und Log-Sheet. Verschickt nichts. */
function einrichtungPruefen() {
  console.log('STRIPE_API_KEY: ' + (prop_('STRIPE_API_KEY') ? 'gesetzt' : 'FEHLT'));
  console.log('DANIEL_EMAIL: ' + (istEmail_(danielEmail_()) ? 'gesetzt' : 'FEHLT oder ungültig'));
  console.log('MODE: ' + modus_() + (modus_() === 'LIVE' ? ' (Käufer bekommen Mails!)' : ' (Testmodus: Mails nur an Daniel)'));
  console.log('GUELTIG_TAGE: ' + gueltigTageHinweis_());
  var konto = eigeneEmail_();
  console.log('Skript läuft unter: ' + konto + (konto.toLowerCase() === GUTSCHEIN.ABSENDER.toLowerCase() ? ' (ok)' : ' – ACHTUNG: für LIVE muss es ' + GUTSCHEIN.ABSENDER + ' sein'));
  var sessions = stripeSessions_(Math.floor(Date.now() / 1000));
  console.log('Stripe ok: ' + sessions.length + ' abgeschlossene Käufe der letzten ' + GUTSCHEIN.LOOKBACK_TAGE + ' Tage am Gutschein-Link.');
  console.log('Log-Sheet: ' + logSheet_().getParent().getUrl());
  console.log('Trigger: ' + (ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }).join(', ') || 'keiner'));
}

/**
 * Schickt einen Muster-Gutschein (Max Muster / Anna Beispiel) – IMMER nur an
 * DANIEL_EMAIL (sonst an das eigene Konto), unabhängig von MODE. Schreibt nichts
 * ins Log, nutzt keine echte Nummer und braucht keinen Stripe-Key.
 */
function testGutschein() {
  var an = istEmail_(danielEmail_()) ? danielEmail_() : eigeneEmail_();
  var nummer = GUTSCHEIN.NUMMER_PRAEFIX + zufallsCode_(zufallsBytes_, GUTSCHEIN.NUMMER_ZEICHEN);
  var teile = wienDatumTeile_(Math.floor(Date.now() / 1000));
  var g = { sessionId: 'MUSTER', erstellt: 0, email: 'kaeufer@example.com', name: 'Anna Beispiel', fuer: 'Max Muster', von: 'Anna Beispiel', betragCent: GUTSCHEIN.BETRAG_CENT, waehrung: GUTSCHEIN.WAEHRUNG };
  var empf = { to: an, cc: '', test: true, ohneKaeufer: false };
  gutscheinSenden_(g, nummer, teile, empf);
  console.log('Muster-Gutschein ' + nummer + ' an ' + an + ' geschickt (nur an dich, nichts im Log).');
}
