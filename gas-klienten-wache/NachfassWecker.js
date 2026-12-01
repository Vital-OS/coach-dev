/**
 * 2) NACHFASS-WECKER INTERESSENTEN
 * Trigger: täglich ca. 18:00.
 * a) Gmail-Threads mit Label INTERESSENT_LABEL (Default „Interessent“), bei denen
 *    die letzte Nachricht von Daniel ist und älter als NACHFASS_TAGE (Default 3).
 * b) Kalender: „Erstgespräch“ in den letzten 14 Tagen, danach kein weiterer
 *    Termin mit derselben Person in den nächsten 60 Tagen.
 * Ausgang: Erinnerung an Daniel mit Nachfasstext zum Kopieren.
 */
function runNachfassWecker() {
  const tage = nachfassTage_();
  const label = cfg_('INTERESSENT_LABEL', 'Interessent');
  const eigene = eigeneAdressen_();
  const jetzt = new Date();
  const punkte = [];

  GmailApp.search('label:"' + label + '" newer_than:30d', 0, 50).forEach(t => {
    const msgs = t.getMessages();
    const letzte = msgs[msgs.length - 1];
    const vonDaniel = eigene.some(a => letzte.getFrom().toLowerCase().indexOf(a) !== -1);
    if (!vonDaniel || tageZwischen_(letzte.getDate(), jetzt) < tage) return;
    const key = t.getId() + '_' + letzte.getId();
    if (schonGemeldet_('nachfass', key)) return;
    const an = letzte.getTo();
    punkte.push('• Keine Antwort seit ' + tageZwischen_(letzte.getDate(), jetzt) + ' Tagen: ' + an +
      '\n  Betreff: ' + t.getFirstMessageSubject() +
      '\n  Link: https://mail.google.com/mail/u/0/#all/' + t.getId() +
      '\n  Vorschlag:\n' + einruecken_(nachfassText_(vorname_(an))));
    alsGemeldetMerken_('nachfass', key);
  });

  const stichwort = cfg_('ERSTGESPRAECH_STICHWORT', 'Erstgespräch');
  const cal = CalendarApp.getDefaultCalendar();
  const vorher = new Date(jetzt.getTime() - 14 * 86400000);
  const spaeter = new Date(jetzt.getTime() + 60 * 86400000);
  const kuenftige = cal.getEvents(jetzt, spaeter);

  cal.getEvents(vorher, jetzt).filter(e => e.getTitle().indexOf(stichwort) !== -1).forEach(e => {
    if (schonGemeldet_('erstgespraech', e.getId())) return;
    if (tageZwischen_(e.getEndTime(), jetzt) < 1) return;
    const gaeste = e.getGuestList().map(g => g.getEmail().toLowerCase()).filter(m => eigene.indexOf(m) === -1);
    const name = e.getTitle().replace(stichwort, '').replace(/[-–:]/g, ' ').trim();
    const folgt = kuenftige.some(f =>
      f.getGuestList().some(g => gaeste.indexOf(g.getEmail().toLowerCase()) !== -1) ||
      (name && f.getTitle().toLowerCase().indexOf(name.toLowerCase()) !== -1)
    );
    if (folgt) return;
    punkte.push('• Nach dem Erstgespräch am ' + fmtDatum_(e.getStartTime()) + ' ist nichts fixiert: ' +
      (name || gaeste.join(', ') || '[Name offen]') +
      '\n  Vorschlag:\n' + einruecken_(nachErstgespraechText_(vorname_(name))));
    alsGemeldetMerken_('erstgespraech', e.getId());
  });

  if (punkte.length) anDaniel_('Nachfassen (' + punkte.length + ')', punkte.join('\n\n'));
}

function einruecken_(t) {
  return t.split('\n').map(z => '    ' + z).join('\n');
}
