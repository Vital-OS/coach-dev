/**
 * 1) JOURNAL-CHECK (täglich ~19:30) und JOURNAL-IMPULS (täglich ~07:30, nur wenn fällig).
 *
 * Der Check fragt Buffer, ob heute ein Journal-Video (Instagram @daniel.nimm, LinkedIn) gesendet wurde.
 * Wenn nicht, merkt er sich den Tag. Am nächsten Morgen bekommt Daniel einen Impuls
 * nach org/CONTENT-ROUTINE.md (nimmsel23/vos), ohne Mahnung und ohne Rückblick.
 * Optional schreibt der Check einen einzeiligen Kommentar auf ein GitHub-Issue (JOURNAL_ISSUE, owner/repo#Nummer).
 * Es gibt keine tägliche Statusmail. Eine Mail kommt nur, wenn der Impuls fällig ist.
 */
function journalErgebnis_(tag) {
  var orgId = bufferOrgId_();
  var gruppen = journalKanaele_(bufferKanaele_(orgId), cfg_('BUFFER_IG_HANDLE', CEO_WACHE.BUFFER_IG_HANDLE), prop_('BUFFER_LINKEDIN_NAME'));
  var ids = gruppen.instagram.concat(gruppen.linkedin).map(function (k) { return k.id; });
  if (!ids.length) throw new Error('Journal-Check: ' + gruppen.hinweise.join(' '));
  gruppen.hinweise.forEach(function (h) { console.warn(h); });
  var posts = bufferGesendet_(orgId, vorTagen_(3).toISOString(), ids);
  var nurVideo = cfg_('JOURNAL_NUR_VIDEO', 'true').toLowerCase() !== 'false';
  return journalAuswerten_(posts, gruppen, tag, nurVideo);
}

function runJournalCheck() {
  laufen_('runJournalCheck', function () {
    if (!bufferAktiv_()) throw new Error('Script Property BUFFER_API_KEY fehlt, der Journal-Check kann Buffer nicht lesen.');
    var tag = ymdWien_(new Date());
    var ergebnis = journalErgebnis_(tag);
    console.log((istTestlauf_() ? '[Testlauf] ' : '') + journalKommentar_(ergebnis, tag));
    if (!istTestlauf_()) {
      if (ergebnis.videoRaus) delProp_('journal_impuls_von');
      else setProp_('journal_impuls_von', tag);
    }
    try {
      console.log('GitHub-Kommentar: ' + githubKommentar_(journalKommentar_(ergebnis, tag), tag));
    } catch (e) {
      fehlerMelden_('runJournalCheck/GitHub', e);
    }
  });
}

function runJournalImpuls() {
  laufen_('runJournalImpuls', function () {
    var von = prop_('journal_impuls_von');
    var heute = ymdWien_(new Date());
    if (!von || von >= heute) {
      console.log('Kein Journal-Impuls fällig.');
      return;
    }
    if ((new Date(heute) - new Date(von)) / 86400000 > 2) {
      console.log('Impuls für ' + von + ' ist zu alt, verworfen.');
      if (!istTestlauf_()) delProp_('journal_impuls_von');
      return;
    }
    // Vor dem Senden noch einmal prüfen: Ist das Video nach 19:30 doch noch rausgegangen?
    try {
      if (bufferAktiv_() && journalErgebnis_(von).videoRaus) {
        console.log('Video für ' + von + ' ist inzwischen gesendet, kein Impuls.');
        if (!istTestlauf_()) delProp_('journal_impuls_von');
        return;
      }
    } catch (e) {
      console.warn('Buffer-Nachprüfung nicht möglich, Impuls geht trotzdem raus: ' + maskieren_(e.message));
    }
    var gesendet = anDaniel_('Journal-Impuls', journalImpulsText_());
    if (gesendet) delProp_('journal_impuls_von');
  });
}

/** Zeigt den Impuls-Text im Log, ohne etwas zu verschicken. */
function vorschauJournalImpuls() {
  console.log(journalImpulsText_());
}
