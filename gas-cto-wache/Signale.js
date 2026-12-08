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

function gmailLink_(threadId) {
  return 'https://mail.google.com/mail/u/0/#all/' + threadId;
}

/**
 * Blättert durch die Suche, neueste Threads zuerst.
 * Gmail sortiert Threads nach der neuesten Mail. Eine ältere Mail im selben Thread
 * beendet das Fenster nicht.
 * cursorIso: Threads, deren neueste Mail dort oder später liegt, sind schon gelesen.
 * grenzeIso ist die neueste Mail des ältesten noch gelesenen Threads. Daran hängt der nächste Lauf an.
 */
function gmailLesen_(query, seit, cursorIso) {
  var grenze = seit.getTime();
  var cursorMs = null;
  if (cursorIso) {
    var cursor = new Date(cursorIso);
    if (!isNaN(cursor.getTime())) cursorMs = cursor.getTime();
  }
  var mails = [];
  var start = 0;
  var seite = 0;
  var vollstaendig = false;
  var aeltesteGelesen = null;
  var seitenGroesse = CTO_WACHE.MAX_THREADS;
  while (seite < CTO_WACHE.MAX_SUCHSEITEN) {
    var threads = GmailApp.search(query, start, seitenGroesse);
    seite++;
    if (!threads.length) {
      vollstaendig = true;
      break;
    }
    var seitenAelteste = null;
    threads.forEach(function (thread) {
      var nachrichten = thread.getMessages();
      var neueste = null;
      nachrichten.forEach(function (msg) {
        var datum = msg.getDate();
        if (!datum) return;
        if (neueste === null || datum.getTime() > neueste) neueste = datum.getTime();
      });
      if (neueste === null) return;
      if (cursorMs !== null && neueste >= cursorMs) return;
      if (seitenAelteste === null || neueste < seitenAelteste) seitenAelteste = neueste;
      if (aeltesteGelesen === null || neueste < aeltesteGelesen) aeltesteGelesen = neueste;
      if (neueste < grenze) return;
      var id = thread.getId();
      nachrichten.forEach(function (msg) {
        var datum = msg.getDate();
        if (!datum || datum.getTime() < grenze) return;
        if (cursorMs !== null && datum.getTime() >= cursorMs) return;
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
    if (seitenAelteste !== null && seitenAelteste < grenze) {
      vollstaendig = true;
      break;
    }
    start += seitenGroesse;
  }
  if (!vollstaendig) {
    console.log('Signal-Suche unvollständig nach ' + seite + ' Seiten. Der nächste Lauf liest älter weiter.');
  }
  return {
    mails: mails,
    vollstaendig: vollstaendig,
    grenzeIso: aeltesteGelesen === null ? '' : new Date(aeltesteGelesen).toISOString(),
  };
}

function signaleSenden_(gelesen, seit) {
  var auswahl = signaleFiltern_(gelesen.mails, seit.toISOString(), CTO_WACHE.MAX_PUNKTE);
  if (!auswahl.gezeigt.length) {
    console.log('Keine echten Signale in diesem Abschnitt. Keine Mail.');
    return false;
  }
  var text = signaleText_(auswahl, datumUhrWien_(seit));
  if (!gelesen.vollstaendig) {
    text += '\n\nWeitere Mails in diesem Fenster folgen beim nächsten Lauf, ältere zuerst.';
  }
  return anDaniel_(CTO_WACHE.BETREFF_SIGNALE, text);
}

/** Voller Lauf schiebt SIGNALE_ZULETZT. Ein abgeschnittener Lauf merkt sich nur, wie weit er gekommen ist. */
function fensterMerken_(gelesen, start) {
  if (istTestlauf_()) {
    console.log('[Testlauf] Signal-Stempel bleiben unverändert.');
    return;
  }
  if (gelesen.vollstaendig) {
    var ziel = prop_('SIGNALE_ZIEL');
    var wann = ziel ? new Date(ziel) : start;
    if (isNaN(wann.getTime())) wann = start;
    setProp_('SIGNALE_ZULETZT', wann.toISOString());
    delProp_('SIGNALE_CURSOR');
    delProp_('SIGNALE_ZIEL');
    return;
  }
  if (!gelesen.grenzeIso) return;
  if (!prop_('SIGNALE_ZIEL')) setProp_('SIGNALE_ZIEL', start.toISOString());
  setProp_('SIGNALE_CURSOR', gelesen.grenzeIso);
}

function tagesSignaleLauf_() {
  var start = new Date();
  var seit = signaleSeit_();
  var cursor = prop_('SIGNALE_CURSOR');
  var query = signalSuchquery_(prop_('SIGNAL_QUERY'), gmailAfterTag_(seit));
  if (cursor) query += ' before:' + gmailBeforeTag_(cursor);
  console.log('Signal-Suche seit ' + seit.toISOString() + (cursor ? ', älter als ' + cursor : ''));
  var gelesen = gmailLesen_(query, seit, cursor);
  signaleSenden_(gelesen, seit);
  var backlog = !!cursor;
  fensterMerken_(gelesen, start);
  if (!backlog || !gelesen.vollstaendig || istTestlauf_()) return;
  var neuSeit = signaleSeit_();
  var queryNeu = signalSuchquery_(prop_('SIGNAL_QUERY'), gmailAfterTag_(neuSeit));
  var neu = gmailLesen_(queryNeu, neuSeit, null);
  signaleSenden_(neu, neuSeit);
  if (neu.vollstaendig) {
    if (!istTestlauf_()) setProp_('SIGNALE_ZULETZT', start.toISOString());
    return;
  }
  if (!istTestlauf_() && neu.grenzeIso) {
    setProp_('SIGNALE_ZIEL', start.toISOString());
    setProp_('SIGNALE_CURSOR', neu.grenzeIso);
  }
}
