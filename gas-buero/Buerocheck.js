/**
 * B) Wöchentlicher Büro-Check – sonntags gegen 9 Uhr.
 *
 * Jeden Sonntag:
 *  - Linear (Team ELD, Projekt „Org & Büro“): offene Issues, fällig in den nächsten 14 Tagen oder überfällig.
 *  - Lose Dateien in 02 Buchhaltung bzw. Eingangsbelege → Eingangsbelege/<Jahr>.
 *  - Fristen aus Behördenmails (SVS, Finanzamt) → Google Kalender, Erinnerung eine Woche vorher.
 *  - Kalendereinträge „Frist: …“ in den nächsten 14 Tagen melden.
 * Erster Sonntag im Monat: Belege (Anhänge) aus Gmail → Eingangsbelege/<Jahr>.
 * Erster Sonntag im Jänner/April/Juli/Oktober: Umsatz laut Rechnungsliste gegen die
 * Kleinunternehmer-Grenze, Warnung ab 70 %.
 */

function runBueroCheck() {
  laufBueroCheck_(istTestlauf_(), new Date());
}

/** Manuell im Editor: alles prüfen, nichts schreiben oder verschicken. Monats- und Quartalsteil laufen mit. */
function testlaufBueroCheck() {
  laufBueroCheck_(true, new Date(), true);
}

function laufBueroCheck_(testlauf, heute, allesPruefen) {
  var log = neuesProtokoll_('Wöchentlicher Büro-Check', testlauf);
  var teile = [
    ['Linear', function () { linearFaellige_(heute, log); }],
    ['Lose Belege', function () { loseBelegeAblegen_(heute, log); }],
    ['Fristen aus Gmail', function () { fristenErfassen_(heute, log); }],
    ['Fristen im Kalender', function () { fristenImKalender_(heute, log); }],
  ];
  if (allesPruefen || istErsterSonntag_(heute)) teile.push(['Belege aus Gmail', function () { belegeAusGmail_(heute, log); }]);
  if (allesPruefen || istQuartalsSonntag_(heute)) teile.push(['Kleinunternehmer-Grenze', function () { kuGrenze_(heute, log); }]);
  teile.forEach(function (t) {
    try { t[1](); } catch (e) { log.punkt(t[0] + ': Fehler – ' + e.message); }
  });
  log.melden();
}

// ---------- Linear ----------

function linearFaellige_(heute, log) {
  var key = prop_('LINEAR_API_KEY');
  if (!key) { log.info('LINEAR_API_KEY fehlt, Linear-Teil übersprungen.'); return; }
  var bis = ymd_(plusTage_(heute, BUERO.VORLAUF_TAGE));
  var query = 'query($team:String!,$projekt:String!){issues(first:50,filter:{' +
    'team:{key:{eq:$team}},project:{name:{eq:$projekt}},dueDate:{lte:"' + bis + '"},' +
    'state:{type:{nin:["completed","canceled"]}}}){nodes{identifier title dueDate url}}}';
  var res = UrlFetchApp.fetch('https://api.linear.app/graphql', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: key },
    payload: JSON.stringify({ query: query, variables: { team: BUERO.LINEAR_TEAM, projekt: BUERO.LINEAR_PROJEKT } }),
    muteHttpExceptions: true,
  });
  var body = JSON.parse(res.getContentText());
  if (res.getResponseCode() !== 200 || body.errors) throw new Error('Linear antwortet nicht sauber: ' + res.getContentText().slice(0, 200));
  body.data.issues.nodes.forEach(function (i) {
    var due = new Date(i.dueDate + 'T00:00:00');
    var tage = tageZwischen_(heute, due);
    var wann = tage < 0 ? 'seit ' + -tage + ' Tagen überfällig' : tage === 0 ? 'heute fällig' : 'fällig am ' + datumDe_(due);
    log.punkt(i.identifier + ' ' + i.title + ' – ' + wann + ' ' + i.url);
  });
}

// ---------- Belege ----------

function loseBelegeAblegen_(heute, log) {
  var bh = buchhaltung_();
  var eingang = unterordner_(bh, BUERO.ORDNER_EINGANG, !log.testlauf);
  [bh, eingang].forEach(function (ordner) {
    if (!ordner) return;
    var files = ordner.getFiles();
    while (files.hasNext()) {
      var f = files.next();
      if (f.getMimeType().indexOf('application/vnd.google-apps') === 0) continue; // Google-Dokumente/Listen bleiben, wo sie sind
      var jahr = f.getDateCreated().getFullYear();
      if (!log.testlauf) {
        f.moveTo(jahresordner_(BUERO.ORDNER_EINGANG, jahr, true));
        ausgabeZeileAnlegen_(jahr, {
          datum: f.getDateCreated(),
          absender: '',
          dateiname: f.getName(),
          link: typeof f.getUrl === 'function' ? f.getUrl() : '',
        }, false, log);
      }
      log.punkt('Lose Datei „' + f.getName() + '“ nach ' + BUERO.ORDNER_EINGANG + '/' + jahr + ' verschoben.');
    }
  });
}

function belegeAusGmail_(heute, log) {
  var label = label_(BUERO.LABEL_BELEG, !log.testlauf);
  var ziel = null;
  var anzahl = 0;
  GmailApp.search(BUERO.BELEGE_QUERY, 0, BUERO.MAX_THREADS).forEach(function (thread) {
    if (hatLabel_(thread, BUERO.LABEL_BELEG)) return;
    thread.getMessages().forEach(function (msg) {
      msg.getAttachments({ includeInlineImages: false }).forEach(function (a) {
        if (!istPdfOderBild_(a.getName(), a.getContentType())) return;
        var d = msg.getDate();
        var von = String(msg.getFrom()).replace(/<.*>/, '').replace(/"/g, '').trim();
        var name = dateinameSicher_(ymd_(d) + '_' + von + '_' + a.getName());
        if (!log.testlauf) {
          ziel = jahresordner_(BUERO.ORDNER_EINGANG, d.getFullYear(), true);
          var schon = ziel.getFilesByName(name);
          var datei = schon.hasNext() ? schon.next() : ziel.createFile(a.copyBlob()).setName(name);
          ausgabeZeileAnlegen_(d.getFullYear(), {
            datum: d,
            absender: von,
            dateiname: name,
            link: typeof datei.getUrl === 'function' ? datei.getUrl() : '',
          }, false, log);
        }
        anzahl++;
        log.info('Beleg: ' + name);
      });
    });
    // Label erst nach der Ausgabenliste, sonst kommt ein schon abgelegter Beleg nie in die Liste.
    if (!log.testlauf) thread.addLabel(label);
  });
  if (anzahl) log.punkt(anzahl + ' Beleg(e) aus Gmail in ' + BUERO.ORDNER_EINGANG + ' abgelegt.');
}

// ---------- Ausgabenliste ----------

function ausgabenliste_(jahr, anlegen) {
  var leer = { sheet: null, rows: [] };
  var ordner;
  try { ordner = jahresordner_(BUERO.ORDNER_EINGANG, jahr, anlegen); } catch (e) { if (anlegen) throw e; return leer; }
  if (!ordner) return leer;
  var name = ausgabenlisteName_(jahr);
  var it = ordner.getFilesByName(name);
  var ss;
  if (it.hasNext()) ss = SpreadsheetApp.open(it.next());
  else if (anlegen) {
    ss = SpreadsheetApp.create(name);
    DriveApp.getFileById(ss.getId()).moveTo(ordner);
    ss.getSheets()[0].appendRow(AUSGABEN_SPALTEN).setFrozenRows(1);
  } else return leer;
  var sheet = ss.getSheets()[0];
  var werte = sheet.getDataRange().getValues();
  var kopf = werte[0] || AUSGABEN_SPALTEN;
  var idx = function (n) { return kopf.indexOf(n); };
  var rows = werte.slice(1).map(function (z) {
    return {
      datum: z[idx('Datum')],
      absender: String(z[idx('Absender')] || ''),
      dateiname: String(z[idx('Dateiname')] || ''),
      link: String(z[idx('Link')] || ''),
    };
  }).filter(function (r) { return r.link || r.dateiname; });
  return { sheet: sheet, rows: rows };
}

/** Neue Zeile in der Ausgabenliste. Im Testlauf kein Schreibzugriff. Bestehende Zeilen bleiben unangetastet. */
function ausgabeZeileAnlegen_(jahr, eintrag, testlauf, log) {
  if (testlauf) {
    log.info('Ausgabenliste: würde „' + (eintrag.dateiname || '') + '“ eintragen (Testlauf, nicht geschrieben).');
    return;
  }
  if (!eintrag || !eintrag.link) return;
  var liste = ausgabenliste_(jahr, true);
  if (ausgabenlisteIstDuplikat_(liste.rows, eintrag.link)) return;
  liste.sheet.appendRow(ausgabenZeileWerte_(eintrag));
  liste.rows.push({ link: eintrag.link, dateiname: eintrag.dateiname || '' });
}

// ---------- Fristen ----------

function fristenErfassen_(heute, log) {
  var label = label_(BUERO.LABEL_FRIST, !log.testlauf);
  var kal = CalendarApp.getDefaultCalendar();
  GmailApp.search(BUERO.FRISTEN_QUERY, 0, BUERO.MAX_THREADS).forEach(function (thread) {
    if (hatLabel_(thread, BUERO.LABEL_FRIST)) return;
    var msgs = thread.getMessages();
    var msg = msgs[msgs.length - 1];
    var datum = fristAusText_(msg.getSubject() + '\n' + msg.getPlainBody(), heute);
    if (!datum) {
      log.punkt('Behördenmail ohne erkennbare Frist, bitte selbst ansehen: „' + msg.getSubject() + '“');
    } else {
      var titel = BUERO.FRIST_PRAEFIX + msg.getSubject().slice(0, 80);
      var schon = kal.getEventsForDay(datum).some(function (e) { return e.getTitle() === titel; });
      if (!schon) {
        if (!log.testlauf) {
          var ev = kal.createAllDayEvent(titel, datum, {
            description: 'Automatisch aus Gmail übernommen: https://mail.google.com/mail/u/0/#all/' + thread.getId(),
          });
          ev.removeAllReminders();
          ev.addPopupReminder(BUERO.FRIST_ERINNERUNG_TAGE * 24 * 60);
          ev.addEmailReminder(BUERO.FRIST_ERINNERUNG_TAGE * 24 * 60);
        }
        log.punkt('Frist im Kalender eingetragen: ' + titel + ' am ' + datumDe_(datum) + ' (Erinnerung eine Woche vorher).');
      }
    }
    if (!log.testlauf) thread.addLabel(label);
  });
}

function fristenImKalender_(heute, log) {
  var bis = plusTage_(heute, BUERO.VORLAUF_TAGE + 1);
  CalendarApp.getDefaultCalendar().getEvents(plusTage_(heute, 0), bis).forEach(function (e) {
    if (e.getTitle().indexOf(BUERO.FRIST_PRAEFIX) !== 0) return;
    log.punkt(e.getTitle() + ' – am ' + datumDe_(e.getStartTime()) + '.');
  });
}

// ---------- Kleinunternehmer-Grenze ----------

function kuGrenze_(heute, log) {
  var jahr = kuJahr_(heute);
  var umsatz = umsatzSumme_(rechnungsliste_(jahr, false).rows);
  var a = kuAuswertung_(umsatz, BUERO.KU_GRENZE_EUR, BUERO.KU_WARNEN_AB);
  var text = 'Umsatz ' + jahr + ' laut Rechnungsliste: ' + formatEuro_(umsatz) + ' = ' + Math.round(a.quote * 100) + ' % der Kleinunternehmer-Grenze (' + formatEuro_(BUERO.KU_GRENZE_EUR) + ').';
  if (a.warnen) log.punkt('Achtung: ' + text);
  else log.info(text);
}
