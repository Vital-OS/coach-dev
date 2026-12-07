/**
 * Einziger Ausgang: eine Mail an Daniel (DANIEL_EMAIL).
 * Im Testlauf (DRY_RUN nicht „false“) wird nichts verschickt, der Text steht im Log.
 * Eine Fehlermail gibt es höchstens alle paar Tage, damit ein toter Schlüssel nicht täglich schreibt.
 */
function anDaniel_(betreff, text) {
  var an = danielEmail_();
  var body = text + '\n\n—\nAutomatisch aus gas-cto-wache (coach-dev). Nur an Dich. Nichts gelöscht, nichts beantwortet, keine Labels geändert.';
  if (istTestlauf_()) {
    console.log('[Testlauf] Mail an Daniel (nicht verschickt)\nBetreff: ' + betreff + '\n\n' + body);
    return false;
  }
  MailApp.sendEmail({ to: an, subject: betreff, body: body, name: 'CTO-Wache' });
  return true;
}

function fehlerMelden_(funktion, fehler) {
  var msg = maskieren_(fehler && fehler.message ? fehler.message : fehler);
  console.error(funktion + ' fehlgeschlagen: ' + msg);
  var key = 'fehler_' + funktion;
  var heute = ymdWien_(new Date());
  var zuletzt = prop_(key);
  if (zuletzt) {
    var tage = Math.round((new Date(heute) - new Date(zuletzt)) / 86400000);
    if (tage < CTO_WACHE.FEHLER_MAIL_PAUSE_TAGE) return;
  }
  if (!istTestlauf_()) setProp_(key, heute);
  try {
    anDaniel_('[CTO] Lauf fehlgeschlagen: ' + funktion, funktion + ' ist nicht durchgelaufen.\n\nGrund: ' + msg +
      '\n\nDie nächste Fehlermeldung für diese Funktion kommt frühestens in ' + CTO_WACHE.FEHLER_MAIL_PAUSE_TAGE + ' Tagen.');
  } catch (e) {
    console.error('Fehlermail nicht möglich: ' + maskieren_(e.message));
  }
}

function heuteSchonGelaufen_(funktion) {
  return prop_('gelaufen_' + funktion) === ymdWien_(new Date());
}

function laufMerken_(funktion) {
  if (!istTestlauf_()) setProp_('gelaufen_' + funktion, ymdWien_(new Date()));
}

/** Rahmen für jeden Trigger: höchstens ein scharfer Lauf je Kalendertag, Fehler mit Pause. */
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
