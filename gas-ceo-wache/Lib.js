/**
 * Reine Hilfsfunktionen ohne Netzwerk und ohne Google-Dienste (außer Utilities.formatDate).
 * In Node testbar: node --test 'gas-ceo-wache/tests/*.test.mjs'
 */

function pad_(n, len) {
  var s = String(n);
  while (s.length < len) s = '0' + s;
  return s;
}

function ymdWien_(d) {
  return Utilities.formatDate(d, 'Europe/Vienna', 'yyyy-MM-dd');
}

function datumKurz_(d) {
  return Utilities.formatDate(d, 'Europe/Vienna', 'dd.MM.');
}

function datumLang_(d) {
  return Utilities.formatDate(d, 'Europe/Vienna', 'dd.MM.yyyy');
}

function vorTagen_(tage, ref) {
  return new Date((ref || new Date()).getTime() - tage * 86400000);
}

function nachTagen_(tage, ref) {
  return new Date((ref || new Date()).getTime() + tage * 86400000);
}

/** ISO-Kalenderwoche für ein Datum im Format JJJJ-MM-TT. */
function kalenderwoche_(ymd) {
  var p = String(ymd).split('-');
  var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  var tag = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - tag);
  var jahresStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - jahresStart) / 86400000 + 1) / 7);
}

function kuerzen_(text, max) {
  var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

/** 1234.5 -> „1.234,50 €“ (Cent-genau, ohne Rundungsfehler bei Summen). */
function euro_(n) {
  var fix = Number(n || 0).toFixed(2).split('.');
  var ganz = fix[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return ganz + ',' + fix[1] + ' €';
}

function betragMitWaehrung_(n, waehrung) {
  var w = String(waehrung || 'EUR').toUpperCase();
  return w === 'EUR' ? euro_(n) : Number(n).toFixed(2).replace('.', ',') + ' ' + w;
}

/** Summiert [{betrag, waehrung}] getrennt nach Währung. Gibt {EUR: 12.5, ...} zurück. */
function summeJeWaehrung_(posten) {
  var out = {};
  (posten || []).forEach(function (p) {
    var w = String(p.waehrung || 'EUR').toUpperCase();
    out[w] = Math.round(((out[w] || 0) + Number(p.betrag || 0)) * 100) / 100;
  });
  return out;
}

function summeText_(summen) {
  var keys = Object.keys(summen || {});
  if (!keys.length) return betragMitWaehrung_(0, 'EUR');
  return keys.map(function (k) { return betragMitWaehrung_(summen[k], k); }).join(' + ');
}

/** Zeilen begrenzen: zeigt max Zeilen, danach „… und N weitere“. */
function begrenzt_(zeilen, max) {
  var m = max || CEO_WACHE.MAX_ZEILEN;
  if (zeilen.length <= m) return zeilen.slice();
  return zeilen.slice(0, m).concat(['… und ' + (zeilen.length - m) + ' weitere']);
}

function abschnitt_(titel, zeilen) {
  var z = zeilen && zeilen.length ? zeilen : ['• nichts'];
  return titel + '\n' + z.map(function (x) { return x.charAt(0) === '•' || x.charAt(0) === '…' ? x : '• ' + x; }).join('\n');
}

/** Zahl am Ende eines Linear-Identifiers (ELD-209 -> 209) zum neutralen Sortieren. */
function identNummer_(ident) {
  var m = String(ident || '').match(/(\d+)$/);
  return m ? Number(m[1]) : 0;
}

function repoName_(repositoryUrl) {
  return String(repositoryUrl || '').replace(/^.*\/repos\//, '');
}

/** Alter in vollen Tagen zwischen zwei ISO-Zeitstempeln. */
function alterTage_(iso, jetzt) {
  return Math.floor(((jetzt || new Date()).getTime() - new Date(iso).getTime()) / 86400000);
}

/** Tokens/Schlüssel dürfen nie in einer Fehlermeldung landen. */
function maskieren_(text) {
  return String(text == null ? '' : text)
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9._~+\/=-]+/gi, '$1 ***')
    .replace(/\b(sk|rk|pk|lin_api|github_pat|ghp|gho|ghs)_[A-Za-z0-9_]{8,}/g, '***');
}

/* ---------- Journal-Check ---------- */

/**
 * Wählt aus allen Buffer-Kanälen den Instagram-Kanal (Handle) und die LinkedIn-Kanäle.
 * Gibt {instagram: [...], linkedin: [...], hinweise: [...]} zurück.
 */
function journalKanaele_(kanaele, igHandle, linkedinName) {
  var handle = String(igHandle || '').toLowerCase().replace(/^@/, '');
  var hinweise = [];
  var alle = (kanaele || []).filter(function (k) { return !k.isDisconnected; });
  var ig = alle.filter(function (k) {
    return k.service === 'instagram' &&
      [k.name, k.displayName].some(function (n) { return String(n || '').toLowerCase().replace(/^@/, '') === handle; });
  });
  if (!ig.length) {
    var einzige = alle.filter(function (k) { return k.service === 'instagram'; });
    if (einzige.length === 1) {
      ig = einzige;
      hinweise.push('Kein Instagram-Kanal mit dem Handle „' + handle + '“, der einzige Instagram-Kanal wurde genommen.');
    } else {
      hinweise.push('Instagram-Kanal „' + handle + '“ in Buffer nicht gefunden' + (einzige.length ? ' (mehrere Instagram-Kanäle, keiner passt)' : '') + '.');
    }
  }
  var li = alle.filter(function (k) {
    if (k.service !== 'linkedin') return false;
    if (!linkedinName) return true;
    return [k.name, k.displayName].some(function (n) { return String(n || '').toLowerCase().indexOf(String(linkedinName).toLowerCase()) !== -1; });
  });
  if (!li.length) hinweise.push('LinkedIn-Kanal in Buffer nicht gefunden.');
  return { instagram: ig, linkedin: li, hinweise: hinweise };
}

function postHatVideo_(post) {
  return (post.assets || []).some(function (a) { return a && a.type === 'video'; });
}

/** Zeitpunkt, an dem ein gesendeter Post live ging (sentAt, sonst dueAt). */
function postZeit_(post) {
  return post.sentAt || post.dueAt || null;
}

/**
 * Zählt gesendete Posts eines Kalendertags (Europe/Vienna) je Kanalart.
 * posts: [{channelId, status, sentAt, dueAt, assets}]. gruppen: Ergebnis von journalKanaele_.
 * Zählt nur Video, wenn nurVideo gesetzt ist, sonst jeden gesendeten Post.
 * videoRaus = mindestens ein Kanal hat gezählt.
 */
function journalAuswerten_(posts, gruppen, tag, nurVideo) {
  var ids = { instagram: {}, linkedin: {} };
  ['instagram', 'linkedin'].forEach(function (art) {
    (gruppen[art] || []).forEach(function (k) { ids[art][k.id] = true; });
  });
  var out = {
    tag: tag,
    instagram: { video: 0, ohneVideo: 0 },
    linkedin: { video: 0, ohneVideo: 0 },
    videoRaus: false,
  };
  (posts || []).forEach(function (p) {
    if (p.status && p.status !== 'sent') return;
    var z = postZeit_(p);
    if (!z || ymdWien_(new Date(z)) !== tag) return;
    ['instagram', 'linkedin'].forEach(function (art) {
      if (!ids[art][p.channelId]) return;
      if (postHatVideo_(p)) out[art].video++;
      else out[art].ohneVideo++;
    });
  });
  ['instagram', 'linkedin'].forEach(function (art) {
    var zaehlt = nurVideo ? out[art].video : out[art].video + out[art].ohneVideo;
    if (zaehlt > 0) out.videoRaus = true;
  });
  return out;
}

/** Eine Zeile für ELD-209. Nur Fakten aus Buffer, keine Wertung. */
function journalKommentar_(ergebnis, tag) {
  var d = tag.slice(8, 10) + '.' + tag.slice(5, 7) + '.';
  var teil = 'Instagram ' + ergebnis.instagram.video + ', LinkedIn ' + ergebnis.linkedin.video;
  return ergebnis.videoRaus
    ? 'Journal-Check ' + d + ': Video in Buffer gesendet (' + teil + ').'
    : 'Journal-Check ' + d + ': kein Video in Buffer gefunden (' + teil + ').';
}

/**
 * Journal-Impuls nach org/CONTENT-ROUTINE.md (nimmsel23/vos): echte Frage aus der Session,
 * 60–90 Sekunden Handy-Video, wie zum jüngeren Selbst, innerhalb von 24 Stunden, höchstens 10 Minuten.
 * Bewusst ohne Rückblick auf gestern und ohne Mahnung.
 */
function journalImpulsText_() {
  return [
    'Guten Morgen Daniel,',
    '',
    'was war die letzte echte Frage aus dem Training, die Dir hängen geblieben ist?',
    '',
    'Wenn Du magst, so geht’s (Content-Routine):',
    '• 60–90 Sekunden Handy-Video, genau diese Frage oder dieser Moment aus der Session',
    '• so erklärt, wie Du es Deinem jüngeren Selbst erklären würdest, ehrlich, ohne Glätten',
    '• kein Schnitt, kein Intro, kein Outro',
    '• innerhalb von 24 Stunden posten, höchstens 10 Minuten von der Idee bis online',
  ].join('\n');
}

/* ---------- Rechnungsliste (optional, nur Zählung) ---------- */

function zahlZelle_(v) {
  if (typeof v === 'number') return v;
  var s = String(v == null ? '' : v).replace(/[\s\u00a0€]/g, '');
  if (!s) return 0;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  var n = Number(s);
  return isFinite(n) ? n : 0;
}

function datumZelle_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? null : v;
  var m = String(v || '').match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 12);
  var iso = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), 12);
  return null;
}

/**
 * Zählt aus der Rechnungsliste (Kopfzeile + Zeilen) nur Beträge und Stati, keine Namen.
 * seitYmd/bisYmd: Zeitraum für „Bezahlt am“ (JJJJ-MM-TT, einschließlich).
 */
function rechnungsSummen_(zeilen, seitYmd, bisYmd) {
  if (!zeilen || zeilen.length < 2) return { bezahlt: 0, summe: 0, offen: 0, offenSumme: 0 };
  var kopf = zeilen[0].map(function (h) { return String(h).trim().toLowerCase(); });
  var iBetrag = kopf.indexOf('betrag');
  var iStatus = kopf.indexOf('status');
  var iBezahlt = kopf.indexOf('bezahlt am');
  if (iBetrag < 0 || iStatus < 0 || iBezahlt < 0) throw new Error('Rechnungsliste: Spalten Betrag, Status oder „Bezahlt am“ fehlen');
  var out = { bezahlt: 0, summe: 0, offen: 0, offenSumme: 0 };
  zeilen.slice(1).forEach(function (r) {
    var status = String(r[iStatus] || '').trim().toLowerCase();
    var betrag = zahlZelle_(r[iBetrag]);
    if (status === 'offen') {
      out.offen++;
      out.offenSumme = Math.round((out.offenSumme + betrag) * 100) / 100;
    } else if (status === 'bezahlt') {
      var d = datumZelle_(r[iBezahlt]);
      if (!d) return;
      var ymd = ymdWien_(d);
      if (ymd >= seitYmd && ymd <= bisYmd) {
        out.bezahlt++;
        out.summe = Math.round((out.summe + betrag) * 100) / 100;
      }
    }
  });
  return out;
}
