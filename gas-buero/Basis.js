/**
 * Gemeinsame Bausteine: Einstellungen, Testlauf, Drive, Labels, Meldungen.
 */

/** Testlauf: Script Property DRY_RUN ist standardmäßig an. Erst „false“ schaltet scharf. */
function istTestlauf_() {
  var v = PropertiesService.getScriptProperties().getProperty('DRY_RUN');
  return v === null || String(v).toLowerCase() !== 'false';
}

function prop_(name) {
  return PropertiesService.getScriptProperties().getProperty(name) || '';
}

function absender_() {
  return {
    name: prop_('RECHNUNG_NAME') || 'Daniel Nimmrichter',
    strasse: prop_('RECHNUNG_STRASSE'),
    plzOrt: prop_('RECHNUNG_PLZ_ORT'),
    telefon: prop_('RECHNUNG_TELEFON'),
    email: prop_('RECHNUNG_EMAIL'),
    kontoinhaber: prop_('KONTOINHABER'),
    iban: prop_('IBAN'),
    bic: prop_('BIC'),
  };
}

/** Protokoll eines Laufs: sammelt Meldepunkte, gemeldet wird nur, wenn es welche gibt. */
function neuesProtokoll_(titel, testlauf) {
  var punkte = [];
  return {
    testlauf: testlauf,
    punkt: function (text) {
      punkte.push(text);
      console.log((testlauf ? '[Testlauf] ' : '') + text);
    },
    info: function (text) {
      console.log((testlauf ? '[Testlauf] ' : '') + text);
    },
    melden: function () {
      melden_(titel, punkte, testlauf);
      return punkte;
    },
  };
}

/** Telegram (wie gas-coach-summary, @aos_fitness_bot), sonst E-Mail an dich selbst. */
function melden_(titel, punkte, testlauf) {
  if (!punkte.length) return;
  var text = titel + '\n' + punkte.map(function (p) { return '• ' + p; }).join('\n');
  senden_(text, 'Büro: ' + titel, testlauf);
}

/** Rohtext über denselben Kanal (Telegram, sonst Selbst-Mail). Im Testlauf nur Log. */
function senden_(text, betreff, testlauf) {
  if (!text) return;
  if (testlauf) {
    console.log('[Testlauf] Meldung (nicht verschickt):\n' + text);
    return;
  }
  var token = prop_('TELEGRAM_BOT_TOKEN');
  var chats = prop_('TELEGRAM_CHAT_ID').split(',').map(function (s) { return s.trim(); }).filter(String);
  var ok = false;
  if (token && chats.length) {
    chats.forEach(function (chatId) {
      var res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ chat_id: chatId, text: text, disable_web_page_preview: true }),
        muteHttpExceptions: true,
      });
      if (res.getResponseCode() === 200) ok = true;
      else console.error('Telegram-Fehler für ' + chatId + ': ' + res.getContentText());
    });
  }
  if (!ok) {
    var an = prop_('NOTIFY_EMAIL') || Session.getEffectiveUser().getEmail();
    MailApp.sendEmail(an, betreff || 'Büro', text);
  }
}

// ---------- Drive ----------

function unterordner_(eltern, name, anlegen) {
  var it = eltern.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return anlegen ? eltern.createFolder(name) : null;
}

function buchhaltung_() {
  var root = DriveApp.getFolderById(BUERO.ROOT_FOLDER_ID);
  var bh = unterordner_(root, BUERO.ORDNER_BUCHHALTUNG, false);
  if (!bh) throw new Error('Ordner „' + BUERO.ORDNER_BUCHHALTUNG + '“ fehlt in „Büro Vitaltraining“.');
  return bh;
}

/** z. B. 02 Buchhaltung/Ausgangsrechnungen/2026 – im Testlauf wird nichts angelegt. */
function jahresordner_(art, jahr, anlegen) {
  var basis = unterordner_(buchhaltung_(), art, anlegen);
  return basis ? unterordner_(basis, String(jahr), anlegen) : null;
}

// ---------- Gmail ----------

function label_(name, anlegen) {
  return GmailApp.getUserLabelByName(name) || (anlegen ? GmailApp.createLabel(name) : null);
}

function hatLabel_(thread, name) {
  return thread.getLabels().some(function (l) { return l.getName() === name; });
}
