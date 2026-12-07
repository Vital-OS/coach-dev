/**
 * 1) ANTWORT-WACHE MAILS
 * Trigger: alle 30 Minuten.
 * Sucht ungelesene Mails im Posteingang (Kategorie Hauptbereich) von Absendern,
 * denen Daniel noch nie geschrieben hat und die vorher nie geschrieben haben.
 * Ausgang: eine Mail an Daniel mit Auszug und Antwortvorschlag. Kein Entwurf,
 * kein Versand an den Absender.
 */
const AUTOMATISCHE_ABSENDER_ = /(no-?reply|newsletter|notification|mailer-daemon|benachrichtigung|info@|news@|support@)/i;

function runAntwortWache() {
  const eigene = eigeneAdressen_();
  const threads = GmailApp.search('in:inbox is:unread category:primary newer_than:2d', 0, 30);
  const meldungen = [];

  threads.forEach(t => {
    const msg = t.getMessages()[0];
    const id = msg.getId();
    if (schonGemeldet_('antwort', id)) return;

    const from = msg.getFrom();
    const adresse = ((from.match(/<([^>]+)>/) || [])[1] || from).trim().toLowerCase();
    if (eigene.indexOf(adresse) !== -1 || AUTOMATISCHE_ABSENDER_.test(adresse)) return;

    // Neuer Kontakt = genau ein Thread von dieser Adresse und nie etwas an sie gesendet.
    const vonIhm = GmailApp.search('from:' + adresse, 0, 3).length;
    const anIhn = GmailApp.search('in:sent to:' + adresse, 0, 1).length;
    if (vonIhm > 1 || anIhn > 0) return;

    const auszug = msg.getPlainBody().slice(0, 1200);
    meldungen.push(
      'Von: ' + from + '\nBetreff: ' + msg.getSubject() + '\nEingang: ' + fmtZeit_(msg.getDate()) +
      '\nLink: https://mail.google.com/mail/u/0/#inbox/' + t.getId() +
      '\n\nAuszug:\n' + auszug +
      '\n\nVorschlag für Deine Antwort (bitte selbst prüfen und senden):\n-----\n' +
      antwortVorschlag_(vorname_(from), msg.getSubject(), auszug) + '\n-----'
    );
    alsGemeldetMerken_('antwort', id);
  });

  if (meldungen.length) {
    anDaniel_('Neue Anfrage' + (meldungen.length > 1 ? 'n (' + meldungen.length + ')' : ''),
      meldungen.join('\n\n==========\n\n'));
  }
}
