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

/**
 * Blättert durch die Suche, neueste Threads zuerst.
 * vollstaendig ist false, wenn die Seitengrenze zieht, bevor Mails älter als seit erreicht sind.
 * Dann darf SIGNALE_ZULETZT nicht vorspringen, sonst fällt der Rest weg.
 */
function gmailLesen_(query, seit) {
  var grenze = seit.getTime();
  var mails = [];
  var start = 0;
  var seite = 0;
  var vollstaendig = false;
  var seitenGroesse = CTO_WACHE.MAX_THREADS;
  while (seite < CTO_WACHE.MAX_SUCHSEITEN) {
    var threads = GmailApp.search(query, start, seitenGroesse);
    seite++;
    if (!threads.length) {
      vollstaendig = true;
      break;
    }
    var aelteste = null;
    threads.forEach(function (thread) {
      var id = thread.getId();
      thread.getMessages().forEach(function (msg) {
        var datum = msg.getDate();
        if (!datum) return;
        if (aelteste === null || datum.getTime() < aelteste) aelteste = datum.getTime();
        if (datum.getTime() < grenze) return;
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
    if (threads.length < seitenGroesse) {
      vollstaendig = true;
      break;
    }
    if (aelteste !== null && aelteste < grenze) {
      vollstaendig = true;
      break;
    }
    start += seitenGroesse;
  }
  if (!vollstaendig) {
    console.log('Signal-Suche unvollständig nach ' + seite + ' Seiten. SIGNALE_ZULETZT bleibt stehen.');
  }
  return { mails: mails, vollstaendig: vollstaendig };
}

function tagesSignaleLauf_() {
  var start = new Date();
  var seit = signaleSeit_();
  var query = signalSuchquery_(prop_('SIGNAL_QUERY'), gmailAfterTag_(seit));
  console.log('Signal-Suche seit ' + seit.toISOString());
  var gelesen = gmailLesen_(query, seit);
  var auswahl = signaleFiltern_(gelesen.mails, seit.toISOString(), CTO_WACHE.MAX_PUNKTE);
  if (!auswahl.gezeigt.length) {
    console.log('Keine echten Signale. Keine Mail.');
    if (gelesen.vollstaendig) signaleMerken_(start);
    return;
  }
  var text = signaleText_(auswahl, datumUhrWien_(seit));
  if (!gelesen.vollstaendig) {
    text += '\n\nDie Suche hat das Zeitfenster nicht bis zum Ende gelesen. Der nächste Lauf holt den Rest nach.';
  }
  var gesendet = anDaniel_(CTO_WACHE.BETREFF_SIGNALE, text);
  if (gesendet && gelesen.vollstaendig) signaleMerken_(start);
}
