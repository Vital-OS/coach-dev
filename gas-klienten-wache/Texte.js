/**
 * Textbausteine. Regeln für jeden Vorschlag:
 * - Klienten und Interessenten werden immer mit „Du“ angesprochen.
 * - Krafttraining, kein Yoga, kein Wellness.
 * - Keine Heilversprechen, keine Ernährungsberatung.
 * Gemini ist optional. Verstößt ein Gemini-Text gegen die Sperrliste, wird
 * der feste Baustein genommen.
 */
const SPERRLISTE_ = [
  'heil', 'garantier', 'versprech', 'therapie', 'diagnos', 'schmerzfrei',
  'ernährung', 'diät', 'kalorie', 'makro', 'nahrungsergänzung', 'supplement', 'abnehmen garantiert',
  'yoga', 'wellness', 'sie ', 'ihnen', 'ihr '
];

function textOk_(t) {
  const low = (' ' + t + ' ').toLowerCase();
  return !SPERRLISTE_.some(w => low.indexOf(w) !== -1);
}

function gemini_(prompt) {
  const key = cfg_('GEMINI_API_KEY', '');
  if (!key) return '';
  try {
    const res = UrlFetchApp.fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' + key,
      {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        muteHttpExceptions: true
      }
    );
    const j = JSON.parse(res.getContentText());
    return (((j.candidates || [])[0] || {}).content || { parts: [{ text: '' }] }).parts[0].text.trim();
  } catch (e) {
    return '';
  }
}

const REGELN_PROMPT_ =
  'Du schreibst für Daniel Nimmrichter, Präventiver Vitaltrainer in Wien (Krafttraining). ' +
  'Schreib kurz, freundlich, auf Deutsch, sprich die Person mit „Du“ an. ' +
  'Kein Yoga, kein Wellness, keine Heilversprechen, keine Ernährungsberatung, keine Diagnosen. ' +
  'Erfinde keine Preise, Termine oder Fakten. Wenn etwas fehlt, schreib [offen]. ' +
  'Unterschrift: Daniel. Gib nur den Text der Antwort aus.';

function antwortVorschlag_(vorname, betreff, auszug) {
  const g = gemini_(REGELN_PROMPT_ + '\n\nEingegangene Nachricht (Betreff: ' + betreff + '):\n' + auszug +
    '\n\nSchreib eine erste Antwort, die sich bedankt und ein kurzes Kennenlernen vorschlägt.');
  if (g && textOk_(g)) return g;
  return 'Hallo ' + (vorname || '[Name]') + ',\n\n' +
    'danke für Deine Nachricht! Am besten lernen wir uns kurz kennen, dann sehen wir, ' +
    'wie ich Dich beim Krafttraining unterstützen kann.\n' +
    'Passt Dir [Tag/Uhrzeit offen] für ein kurzes Gespräch?\n\n' +
    'Liebe Grüße\nDaniel';
}

function nachfassText_(vorname) {
  return 'Hallo ' + (vorname || '[Name]') + ',\n\n' +
    'ich wollte mich kurz melden: Hast Du noch Interesse an einem Training mit mir? ' +
    'Wenn ja, schick mir einfach zwei, drei Zeiten, die Dir passen.\n\n' +
    'Liebe Grüße\nDaniel';
}

function nachErstgespraechText_(vorname) {
  return 'Hallo ' + (vorname || '[Name]') + ',\n\n' +
    'danke nochmal für das Gespräch! Wollen wir die erste Einheit fixieren? ' +
    'Mir würde [Tag/Uhrzeit offen] passen. Sag mir einfach, was für Dich geht.\n\n' +
    'Liebe Grüße\nDaniel';
}

function fortsetzungsText_(vorname) {
  return 'Hallo ' + (vorname || '[Name]') + ',\n\n' +
    'Dein 4-Wochen-Block THE FIRE ist bald geschafft, stark! ' +
    'Wenn Du dranbleiben willst, machen wir den nächsten Block zusammen. ' +
    'Ich schlag Dir dafür [Angebot/Preis offen] vor. Sag mir, ob Du weitermachen willst.\n\n' +
    'Liebe Grüße\nDaniel';
}

function vorname_(name) {
  if (!name) return '';
  return String(name).replace(/["<].*$/, '').trim().split(/\s+/)[0];
}
