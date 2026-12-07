/** Telegram (nur Owner-Gates) und Mail an Daniel (Testlauf/Übersicht). */
function telegram_(text) {
  var token = cfg_('TELEGRAM_BOT_TOKEN', '');
  var chat = cfg_('TELEGRAM_CHAT_ID', '');
  if (!token || !chat) return false;
  UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ chat_id: chat, text: text })
  });
  return true;
}

function anDaniel_(titel, text) {
  MailApp.sendEmail(danielEmail_(), 'CTO-Signal-Wache: ' + titel, text);
}
