/**
 * 5) DIENSTAGS-LIEFERUNG
 * Trigger: Dienstag ca. 09:00.
 * Prüft die aktiven Akten in Supabase auf Lücken, zeigt die Termine der Woche und
 * Linear-Issues im Team ELD, die seit 7 Tagen liegen. Schreibt nichts in Linear.
 * Ausgang: eine Übersicht mit den offenen Fragen, die nur Daniel beantworten kann.
 */
function runDienstagsLieferung() {
  const abschnitte = [];

  if (sbAktiv_()) {
    const klienten = aktiveKlienten_();
    const luecken = klienten.map(k => ({ k: k, f: fehltInAkte_(k) })).filter(x => x.f.length);
    abschnitte.push('AKTEN (' + klienten.length + ' aktiv)\n' + (luecken.length
      ? luecken.map(x => '• ' + x.k.name + ': fehlt ' + x.f.join(', ')).join('\n')
      : '• alle vollständig'));
    const fire = klienten.filter(k => fireStart_(k.fire));
    if (fire.length) {
      abschnitte.push('THE FIRE\n' + fire.map(k => '• ' + k.name + ': ' + fireStand_(fireStart_(k.fire), new Date())).join('\n'));
    }
  } else {
    abschnitte.push('AKTEN\n• Supabase nicht eingerichtet, keine Prüfung möglich.');
  }

  const stich = terminStichworte_();
  const jetzt = new Date();
  const woche = CalendarApp.getDefaultCalendar().getEvents(jetzt, new Date(jetzt.getTime() + 7 * 86400000))
    .filter(e => stich.some(s => e.getTitle().toLowerCase().indexOf(s) !== -1));
  abschnitte.push('TERMINE DIESE WOCHE\n' + (woche.length
    ? woche.map(e => '• ' + fmtZeit_(e.getStartTime()) + '  ' + e.getTitle() + (e.getLocation() ? ' – ' + e.getLocation() : '')).join('\n')
    : '• keine'));

  if (linearAktiv_()) {
    try {
      const alt = linearLiegengeblieben_(7);
      abschnitte.push('LINEAR (' + cfg_('LINEAR_TEAM_KEY', 'ELD') + ', seit 7 Tagen unverändert)\n' + (alt.length
        ? alt.map(i => '• ' + i.identifier + ' ' + i.title + ' – ' + i.url).join('\n')
        : '• nichts liegengeblieben'));
    } catch (e) {
      abschnitte.push('LINEAR\n• Abfrage fehlgeschlagen: ' + e.message);
    }
  }

  anDaniel_('Dienstags-Lieferung ' + fmtDatum_(jetzt), abschnitte.join('\n\n'));
}
