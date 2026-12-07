/**
 * Einziger Ausgang des Skripts: eine Mail an Daniel selbst (DANIEL_EMAIL).
 *
 * Harte Regeln: nie an Klienten, Interessenten oder Dritte, keine Entwürfe,
 * keine öffentlichen Beiträge. Im Testlauf (DRY_RUN nicht „false“) wird nichts
 * verschickt, der Text steht dann nur im Log.
 */
function anDaniel_(betreff, text) {
  var an = danielEmail_();
  var body = text + '\n\n—\nAutomatisch aus gas-ceo-wache (coach-dev). Nur an Dich, nichts davon ging an jemand anderen oder wurde veröffentlicht.';
  if (istTestlauf_()) {
    console.log('[Testlauf] Mail an Daniel (nicht verschickt)\nBetreff: [CEO-Wache] ' + betreff + '\n\n' + body);
    return false;
  }
  MailApp.sendEmail({ to: an, subject: '[CEO-Wache] ' + betreff, body: body, name: 'CEO-Wache', noReply: false });
  return true;
}

/**
 * Technischer Fehler: höchstens eine Mail je Funktion alle FEHLER_MAIL_PAUSE_TAGE Tage,
 * damit ein abgelaufener Schlüssel keinen täglichen Status erzeugt.
 */
function fehlerMelden_(funktion, fehler) {
  var msg = maskieren_(fehler && fehler.message ? fehler.message : fehler);
  console.error(funktion + ' fehlgeschlagen: ' + msg);
  var key = 'fehler_' + funktion;
  var heute = ymdWien_(new Date());
  var zuletzt = prop_(key);
  if (zuletzt) {
    var tage = Math.round((new Date(heute) - new Date(zuletzt)) / 86400000);
    if (tage < CEO_WACHE.FEHLER_MAIL_PAUSE_TAGE) return;
  }
  if (!istTestlauf_()) setProp_(key, heute);
  try {
    anDaniel_('Lauf fehlgeschlagen: ' + funktion, funktion + ' ist heute nicht durchgelaufen.\n\nGrund: ' + msg +
      '\n\nDie nächste Fehlermeldung für diese Funktion kommt frühestens in ' + CEO_WACHE.FEHLER_MAIL_PAUSE_TAGE + ' Tagen.');
  } catch (e) {
    console.error('Fehlermail nicht möglich: ' + maskieren_(e.message));
  }
}

/** Jede Funktion läuft höchstens einmal je Kalendertag (schützt vor doppelten Triggern). */
function heuteSchonGelaufen_(funktion) {
  return prop_('gelaufen_' + funktion) === ymdWien_(new Date());
}

function laufMerken_(funktion) {
  if (!istTestlauf_()) setProp_('gelaufen_' + funktion, ymdWien_(new Date()));
}

/** Rahmen für jeden Trigger-Einstieg: Tagesschutz, Fehlerbehandlung. */
function laufen_(funktion, fn) {
  if (!istTestlauf_() && heuteSchonGelaufen_(funktion)) {
    console.log(funktion + ' lief heute schon, übersprungen.');
    return;
  }
  try {
    fn();
    laufMerken_(funktion);
  } catch (e) {
    fehlerMelden_(funktion, e);
  }
}

/** Ein Abschnitt eines Digests. Fehlt der Schlüssel oder klappt die Abfrage nicht, steht das im Text, nie eine Schätzung. */
function quelle_(titel, aktiv, fehltText, holen) {
  if (!aktiv) return abschnitt_(titel, ['nicht eingerichtet: ' + fehltText]);
  try {
    return abschnitt_(titel, holen());
  } catch (e) {
    return abschnitt_(titel, ['nicht lesbar: ' + maskieren_(e.message)]);
  }
}
