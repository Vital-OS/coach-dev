/**
 * Mittwoch ~09:00 Europe/Vienna: öffentliche Seiten und das Repo gegen das Preisblatt
 * und die festen Regeln. Mail an Daniel nur, wenn er entscheiden muss.
 */

function runKonsistenzCheck() {
  laufKonsistenz_(istTestlauf_(), false, new Date());
}

function laufKonsistenz_(testlauf, manuell, datum) {
  if (tagesSperre_('runKonsistenzCheck', datum, manuell)) {
    console.log('runKonsistenzCheck: heute schon gelaufen');
    return;
  }
  try {
    konsistenzKern_(testlauf, datum);
  } catch (e) {
    fehlerMelden_('runKonsistenzCheck', e, testlauf);
  }
}

function konsistenzKern_(testlauf, datum) {
  if (!prop_('GEMINI_API_KEY')) {
    console.log('nicht eingerichtet');
    return;
  }
  var quellen = quellenLesen_();
  var fest = konsistenzPruefen_(quellen);
  console.log('Feste Prüfungen: ' + fest.length);
  var extra = [];
  try {
    extra = geminiKonsistenz_(quellen);
  } catch (e) {
    console.error('Gemini: ' + e.message);
    if (!fest.length) {
      fehlerMelden_('runKonsistenzCheck', e, testlauf);
      return;
    }
    fest.push(befund_('gemini', 'gemini', 'fehler', 'Gemini-Aufruf fehlgeschlagen. Unten nur die festen Prüfungen. ' + e.message));
  }
  var heute = wienDatum_(datum);
  var store = befundStore_();
  var abgelehnt = abgelehntAusSheet_();
  Object.keys(store).forEach(function (id) {
    if (store[id] && store[id].status === 'abgelehnt') abgelehnt[id] = true;
  });
  var faellig = befundFiltern_(befundEinzig_(fest.concat(extra)), store, abgelehnt, heute);
  if (!faellig.length) {
    console.log('Konsistenz: nichts zu entscheiden');
    return;
  }
  var zeilen = faellig.map(function (b) {
    return b.id + '\n' + b.text + '\nQuelle: ' + b.quelle + '\nAuszug: ' + b.auszug;
  });
  zeilen.push('Abhaken: im Editor befundAbgelehnt(\'b_…\') ausführen oder in der Befund-Tabelle die Spalte Status auf abgelehnt setzen. Abgelehntes kommt nicht wieder. Unverändertes höchstens alle 4 Wochen.');
  var ok = mailAnDaniel_('Konsistenz: ' + faellig.length + ' Punkte zur Entscheidung', zeilen.join('\n\n'), testlauf);
  if (ok) befundGemeldetMerken_(faellig, heute);
}

function geminiKonsistenz_(quellen) {
  var bloecke = quellen.slice(0, 12).map(function (q) {
    var text = quelleFuerPrompt_(q.text).slice(0, PRW.PROMPT_MAX);
    return '### ' + quelleFuerPrompt_(q.id) + (q.hit ? ' [HIT/THE FIRE]' : '') + '\n' + text;
  }).join('\n\n');
  var prompt = [
    'Du prüfst die öffentlichen Auftritte von vitalos.at (Vitaltrainer: Entspannung, Qigong, Yoga und Outdoor gehören dorthin und sind KEIN Befund) gegen das private Repo.',
    'Preisblatt ' + PRW.PREISBLATT + ': ' + preisblattText_() + '. Öffentliche Preise nur nach Freigabe von Daniel.',
    'Kontakt muss ' + PRW.KONTAKT + ' sein.',
    'Impressum braucht Gewerbe, Adresse und eine Angabe zu Umsatzsteuer, Kleinunternehmer oder UID.',
    'Kein Heilversprechen. „Ernährungsberater“ ist falsch, richtig ist Ernährungstrainer.',
    'Der HIT-Ton (kein Yoga, kein Qigong, keine Entspannung, kein Outdoor) gilt NUR für Quellen mit [HIT/THE FIRE].',
    'Antworte nur mit JSON: {"befunde":[{"regel":"","quelle":"","auszug":"","text":"","hit":false}]}',
    'Leeres befunde-Array, wenn nichts zu entscheiden ist. Erfinde keine Befunde.',
    '',
    bloecke,
  ].join('\n');
  var roh = gemini_(prompt);
  var json = jsonAusText_(roh) || {};
  return (json.befunde || []).filter(geminiBefundNehmen_).map(function (b) {
    return befund_(String(b.regel), String(b.quelle), String(b.auszug || b.regel), String(b.text || b.regel));
  });
}
