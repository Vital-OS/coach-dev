/**
 * Reine Prüfung: ist dieses Linear-Issue eine neue THE-FIRE-Buchung?
 * Keine Google-Dienste, in Node testbar.
 *
 * Technische ELD-Issues (CTO/CFO/COO, Firebase, Deploy-Start) sollen nicht treffen.
 * Regeln stehen in BUCHUNG (Config.js).
 */

function normBuchung_(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/×/g, 'x')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss');
}

/**
 * Ganzes Wort oder ganze Wortgruppe.
 * „firebase“ ist kein „fire“, „restart“ kein „start“,
 * „the Firestore“ kein „the fire“, „Abbuchung“ keine „buchung“,
 * „neuer Klientenordner“ kein „neuer klient“.
 */
function phrase_(text, phrase) {
  var p = normBuchung_(phrase).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^a-z0-9])' + p + '([^a-z0-9]|$)').test(text);
}

function textVonIssue_(issue) {
  return normBuchung_((issue && issue.title) + '\n' + (issue && issue.description));
}

function labelNamen_(issue) {
  var nodes = issue && issue.labels && issue.labels.nodes;
  if (!nodes || !nodes.length) return [];
  var namen = [];
  for (var i = 0; i < nodes.length; i++) namen.push(normBuchung_(nodes[i].name));
  return namen;
}

/**
 * @returns {{treffer: boolean, grund: string}}
 */
function istFeuerBuchung_(issue, regeln) {
  var r = regeln || BUCHUNG;
  var text = textVonIssue_(issue);
  var labels = labelNamen_(issue);
  var label = normBuchung_(r.label || '');
  if (label) {
    for (var i = 0; i < labels.length; i++) {
      if (labels[i] === label) return { treffer: true, grund: 'Label ' + r.label };
    }
  }
  var stark = r.stark || [];
  for (var s = 0; s < stark.length; s++) {
    if (phrase_(text, stark[s])) {
      return { treffer: true, grund: 'Stichwort „' + stark[s] + '“' };
    }
  }
  var schwach = r.schwach || [];
  var schwachTreffer = [];
  for (var w = 0; w < schwach.length; w++) {
    if (phrase_(text, schwach[w])) schwachTreffer.push(schwach[w]);
  }
  if (schwachTreffer.length >= 2) {
    return { treffer: true, grund: 'Begriffe ' + schwachTreffer.join(' + ') };
  }
  return { treffer: false, grund: schwachTreffer.length ? 'nur „' + schwachTreffer[0] + '“, zu wenig' : 'kein Stichwort' };
}

var MONATE_BUCHUNG_ = {
  januar: 1, februar: 2, maerz: 3, april: 4, mai: 5, juni: 6,
  juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12
};

function pad2_(n) {
  return (n < 10 ? '0' : '') + n;
}

function datumGueltig_(y, m, d) {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2020 || y > 2100) return null;
  var probe = new Date(y, m - 1, d);
  if (probe.getFullYear() !== y || probe.getMonth() !== m - 1 || probe.getDate() !== d) return null;
  return pad2_(d) + '.' + pad2_(m) + '.' + y;
}

/**
 * Startdatum nur, wenn es neben start / beginn / startdatum / „ab“ steht.
 * Sonstige Daten im Text (Geburtstage, Fristen) werden nicht als Start gemeldet.
 * @returns {string} dd.MM.yyyy oder ''.
 */
function startDatum_(titel, beschreibung, heute) {
  var text = normBuchung_((titel || '') + '\n' + (beschreibung || ''));
  var jetzt = heute instanceof Date ? heute : new Date();
  var jahrJetzt = jetzt.getFullYear();
  var daten = [];

  function merken(index, roh) {
    if (!roh) return;
    daten.push({ index: index, text: roh });
  }

  var reIso = /\b(20\d{2})-(\d{2})-(\d{2})\b/g;
  var m;
  while ((m = reIso.exec(text))) merken(m.index, datumGueltig_(Number(m[1]), Number(m[2]), Number(m[3])));

  var rePunkt = /\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})\b/g;
  while ((m = rePunkt.exec(text))) merken(m.index, datumGueltig_(Number(m[3]), Number(m[2]), Number(m[1])));

  var reMonat = /\b(\d{1,2})\.\s*(januar|februar|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)(?:\s+(20\d{2}))?/g;
  while ((m = reMonat.exec(text))) {
    merken(m.index, datumGueltig_(m[3] ? Number(m[3]) : jahrJetzt, MONATE_BUCHUNG_[m[2]], Number(m[1])));
  }

  if (!daten.length) return '';
  var anker = [];
  var reAnker = /(^|[^a-z0-9])(startdatum|beginn|start|ab(?=\s|\d))/g;
  while ((m = reAnker.exec(text))) anker.push(m.index + m[1].length);
  if (!anker.length) return '';

  // Datum nach dem Anker gewinnt. Ein Datum davor (z. B. „12.01.2026 Start“)
  // nur, wenn danach keins steht. Sonst schlägt ein kurzes Datum direkt
  // vor „Start“ das eigentliche Startdatum.
  var nach = '';
  var nachDist = 81;
  var vor = '';
  var vorDist = -41;
  for (var i = 0; i < daten.length; i++) {
    for (var a = 0; a < anker.length; a++) {
      var dist = daten[i].index - anker[a];
      if (dist >= 0 && dist < nachDist) {
        nachDist = dist;
        nach = daten[i].text;
      } else if (dist < 0 && dist >= -40 && dist > vorDist) {
        vorDist = dist;
        vor = daten[i].text;
      }
    }
  }
  return nach || vor;
}

function mailtextBuchung_(issue, datum) {
  var zeilen = [
    issue.identifier || '(ohne Kennung)',
    'Titel: ' + (issue.title || '(ohne Titel)'),
    'Link: ' + (issue.url || '(kein Link)'),
    datum ? 'Start: ' + datum : 'Start: im Text kein Datum erkannt',
    '',
    'Leeren Klientenordner vorbereiten: Trainingsprotokoll und Klienten-Handout aus nimmsel23/Vitaltrainer.'
  ];
  return zeilen.join('\n');
}

function betreffBuchung_(issue) {
  var t = String(issue.title || '').replace(/\s+/g, ' ').trim();
  if (t.length > 80) t = t.slice(0, 77) + '…';
  return (issue.identifier || 'Issue') + (t ? ' ' + t : '');
}
