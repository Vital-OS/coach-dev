/**
 * Mo–Fr 08:30 Europe/Vienna: kurze Digest-Mail, nur wenn etwas Echtes im Postfach liegt.
 * Liest nur (GmailApp.search). Labels bleiben, nichts wird gelöscht oder beantwortet.
 * Der letzte scharfe Lauf steht in der Script Property SIGNALE_ZULETZT.
 */
function tagesSignale() {
  laufen_('tagesSignale', tagesSignaleLauf_);
}

function signaleSeit_() {
  var roh = prop_('SIGNALE_ZULETZT');
  if (roh) {
    var d = new Date(roh);
    if (!isNaN(d.getTime())) return d;
  }
  return new Date(new Date().getTime() - CTO_WACHE.ERSTER_RUECKBLICK_STUNDEN * 3600000);
}

function signaleMerken_(wann) {
  if (istTestlauf_()) {
    console.log('[Testlauf] SIGNALE_ZULETZT bleibt unverändert.');
    return;
  }
  setProp_('SIGNALE_ZULETZT', (wann || new Date()).toISOString());
}

function gmailLink_(threadId) {
  return 'https://mail.google.com/mail/u/0/#all/' + threadId;
}

function gmailLesen_(query, seit) {
  var threads = GmailApp.search(query, 0, CTO_WACHE.MAX_THREADS);
  var grenze = seit.getTime();
  var mails = [];
  threads.forEach(function (thread) {
    var id = thread.getId();
    thread.getMessages().forEach(function (msg) {
      var datum = msg.getDate();
      if (!datum || datum.getTime() < grenze) return;
      mails.push({
        von: msg.getFrom() || '',
        an: msg.getTo() || '',
        cc: msg.getCc() || '',
        bcc: '',
        delivered: '',
        betreff: msg.getSubject() || '',
        text: msg.getPlainBody() || '',
        datum: datum.toISOString(),
        link: gmailLink_(id),
      });
    });
  });
  return mails;
}

function tagesSignaleLauf_() {
  var start = new Date();
  var seit = signaleSeit_();
  var query = signalSuchquery_(prop_('SIGNAL_QUERY'), gmailAfterTag_(seit));
  console.log('Signal-Suche seit ' + seit.toISOString());
  var mails = gmailLesen_(query, seit);
  var auswahl = signaleFiltern_(mails, seit.toISOString(), CTO_WACHE.MAX_PUNKTE);
  if (!auswahl.gezeigt.length) {
    console.log('Keine echten Signale. Keine Mail.');
    signaleMerken_(start);
    return;
  }
  var gesendet = anDaniel_(CTO_WACHE.BETREFF_SIGNALE, signaleText_(auswahl, datumUhrWien_(seit)));
  if (gesendet) signaleMerken_(start);
}
