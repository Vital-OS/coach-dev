/**
 * 4) WOCHENEND-ABSCHLUSS THE FIRE
 * Trigger: Samstag ca. 10:00.
 * Für jeden aktiven Klienten mit laufendem THE-FIRE-Block: Frage an Daniel, ob
 * die Solo-Einheiten der Woche gemacht wurden. Endet der 4-Wochen-Block in den
 * nächsten 7 Tagen (oder vor höchstens 3 Tagen), kommt ein Fortsetzungstext dazu.
 */
function runWochenendAbschluss() {
  if (!sbAktiv_()) {
    anDaniel_('Wochenend-Abschluss THE FIRE', 'Supabase ist nicht eingerichtet (SUPABASE_URL / SUPABASE_SECRET_KEY). Ohne Akten kann ich keinen Stand zeigen.');
    return;
  }
  const heute = new Date();
  const laufend = aktiveKlienten_().filter(k => {
    const s = fireStart_(k.fire);
    if (!s) return false;
    const tag = tageZwischen_(s, heute);
    return tag >= 0 && tag <= 31;
  });
  if (!laufend.length) return;

  const teile = laufend.map(k => {
    const s = fireStart_(k.fire);
    const tag = tageZwischen_(s, heute);
    const z = ['■ ' + k.name + ': ' + fireStand_(s, heute),
      '  Frage: Hat ' + vorname_(k.name) + ' die Einheiten dieser Woche selbst gemacht? (ja / nein / teilweise)'];
    if (tag >= 21) {
      z.push('  Block endet am ' + fmtDatum_(new Date(s.getTime() + 28 * 86400000)) + '. Vorschlag zum Weitermachen:');
      z.push(einruecken_(fortsetzungsText_(vorname_(k.name))));
    }
    return z.join('\n');
  });

  anDaniel_('Wochenend-Abschluss THE FIRE', teile.join('\n\n') +
    '\n\nAntwort einfach in die Akte (crm.html → Notiz) eintragen.');
}
