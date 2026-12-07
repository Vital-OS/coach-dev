/**
 * 3) TERMIN-VORBEREITUNG VORABEND
 * Trigger: täglich ca. 19:00.
 * Für jeden Termin morgen, dessen Titel ein TERMIN_STICHWORT enthält, eine kurze
 * Karte: wer, wann, wo, letzte Session, welche THE-FIRE-Einheit, was fehlt.
 * Daten: Google Kalender + (optional) Supabase-Akte.
 */
function runTerminVorbereitung() {
  const stich = terminStichworte_();
  const morgen = new Date();
  morgen.setDate(morgen.getDate() + 1);
  const termine = CalendarApp.getDefaultCalendar().getEventsForDay(morgen)
    .filter(e => stich.some(s => e.getTitle().toLowerCase().indexOf(s) !== -1));
  if (!termine.length) return;

  const klienten = sbAktiv_() ? aktiveKlienten_() : [];
  const eigene = eigeneAdressen_();

  const karten = termine.map(e => {
    const titel = e.getTitle();
    const gaeste = e.getGuestList().map(g => g.getEmail().toLowerCase()).filter(m => eigene.indexOf(m) === -1);
    const k = klienten.find(x =>
      (x.email && gaeste.indexOf(String(x.email).toLowerCase()) !== -1) ||
      (x.name && titel.toLowerCase().indexOf(vorname_(x.name).toLowerCase()) !== -1)
    );
    const zeilen = [
      '■ ' + Utilities.formatDate(e.getStartTime(), 'Europe/Vienna', 'HH:mm') + '–' +
        Utilities.formatDate(e.getEndTime(), 'Europe/Vienna', 'HH:mm') + '  ' + titel,
      '  Ort: ' + (e.getLocation() || 'offen'),
      '  Wer: ' + (k ? k.name : 'keine Akte in Supabase gefunden')
    ];
    if (k) {
      zeilen.push('  Letzte Session: ' + (k.letzteSession
        ? fmtDatum_(new Date(k.letzteSession.occurred_at)) + ' – ' + k.letzteSession.body.slice(0, 200)
        : letzteKalenderSession_(vorname_(k.name), e.getStartTime())));
      const start = fireStart_(k.fire);
      zeilen.push('  THE FIRE: ' + (start ? fireStand_(start, e.getStartTime()) : 'kein Block eingetragen'));
      const fehlt = fehltInAkte_(k);
      zeilen.push('  Fehlt: ' + (fehlt.length ? fehlt.join(', ') : 'nichts'));
    }
    return zeilen.join('\n');
  });

  anDaniel_('Morgen: ' + termine.length + ' Termin' + (termine.length > 1 ? 'e' : ''), karten.join('\n\n'));
}

function letzteKalenderSession_(vorname, vor) {
  if (!vorname) return 'offen';
  const von = new Date(vor.getTime() - 120 * 86400000);
  const ev = CalendarApp.getDefaultCalendar().getEvents(von, new Date())
    .filter(x => x.getTitle().toLowerCase().indexOf(vorname.toLowerCase()) !== -1);
  return ev.length ? fmtDatum_(ev[ev.length - 1].getStartTime()) + ' (laut Kalender, keine Notiz)' : 'offen';
}

/** THE FIRE: 4 Wochen, Woche 1 live, Woche 2–4 solo (Lieferablauf). */
function fireStand_(start, am) {
  const tag = tageZwischen_(start, am);
  if (tag < 0) return 'Start am ' + fmtDatum_(start);
  if (tag >= 28) return 'Block seit ' + fmtDatum_(new Date(start.getTime() + 28 * 86400000)) + ' abgeschlossen';
  const woche = Math.floor(tag / 7) + 1;
  return 'Woche ' + woche + ' von 4' + (woche === 1 ? ' (live)' : ' (solo)') + ', Tag ' + (tag + 1);
}

function fehltInAkte_(k) {
  const f = [];
  if (!k.phone) f.push('Telefon');
  if (!k.email) f.push('E-Mail');
  if (!k.anamnese) f.push('Anamnese');
  if (!k.einverstaendnis) f.push('Einverständnis');
  return f;
}
