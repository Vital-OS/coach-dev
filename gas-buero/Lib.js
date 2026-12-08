/**
 * Reine Hilfsfunktionen ohne Google-Dienste.
 * In Node testbar: node --test 'gas-buero/tests/*.test.mjs'
 */

var MONATE_ = {
  januar: 1, jänner: 1, jaenner: 1, februar: 2, märz: 3, maerz: 3, april: 4, mai: 5, juni: 6,
  juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12,
};

function pad_(n, len) {
  var s = String(n);
  while (s.length < len) s = '0' + s;
  return s;
}

function istDatum_(x) {
  return Object.prototype.toString.call(x) === '[object Date]' && !isNaN(x.getTime());
}

function ymd_(d) {
  return d.getFullYear() + '-' + pad_(d.getMonth() + 1, 2) + '-' + pad_(d.getDate(), 2);
}

function datumDe_(d) {
  return pad_(d.getDate(), 2) + '.' + pad_(d.getMonth() + 1, 2) + '.' + d.getFullYear();
}

function plusTage_(d, tage) {
  var r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() + tage);
  return r;
}

function tageZwischen_(von, bis) {
  var a = Date.UTC(von.getFullYear(), von.getMonth(), von.getDate());
  var b = Date.UTC(bis.getFullYear(), bis.getMonth(), bis.getDate());
  return Math.round((b - a) / 86400000);
}

/** Nächste Nummer im Format JJJJ-NNN, fortlaufend pro Jahr. */
function naechsteRechnungsnummer_(jahr, vorhandene) {
  var max = 0;
  (vorhandene || []).forEach(function (nr) {
    var m = String(nr || '').match(/^(\d{4})-(\d{3})$/);
    if (m && Number(m[1]) === Number(jahr)) max = Math.max(max, Number(m[2]));
  });
  return jahr + '-' + pad_(max + 1, 3);
}

function rechnungsnummerAusText_(text) {
  var m = String(text || '').match(/\b(20\d{2}-\d{3})\b/);
  return m ? m[1] : null;
}

function zahlParse_(s) {
  s = String(s).replace(/[\s\u00a0]/g, '');
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  var n = Number(s);
  return isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Findet einen Euro-Betrag. Zeilen mit Stichwörtern wie „Betrag“ haben Vorrang. */
function betragAusText_(text) {
  var ZAHL = '(\\d{1,3}(?:\\.\\d{3})+,\\d{2}|\\d{1,3}(?:,\\d{3})+\\.\\d{2}|\\d+(?:[.,]\\d{1,2})?)';
  var muster = [new RegExp('(?:EUR|€)\\s?' + ZAHL, 'i'), new RegExp(ZAHL + '\\s?(?:EUR|€)', 'i')];
  var stichwort = /(betrag|amount|summe|total|gutschrift|zahlung|eingang|paid|bezahlt|erhalten|received)/i;
  var zeilen = String(text || '').split(/\r?\n/);
  var kandidaten = zeilen.filter(function (z) { return stichwort.test(z); }).concat([String(text || '')]);
  for (var i = 0; i < kandidaten.length; i++) {
    for (var j = 0; j < muster.length; j++) {
      var m = kandidaten[i].match(muster[j]);
      if (m) {
        var n = zahlParse_(m[1]);
        if (n && n > 0) return n;
      }
    }
  }
  return null;
}

/** Name und E-Mail der zahlenden Person, soweit die Mail sie nennt. */
function kontaktAusText_(text) {
  var t = String(text || '');
  var email = null;
  var me = t.match(/(?:e-?mail|invitee email|customer email|kunden-?e-?mail)\s*:?\s*([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i);
  if (me) email = me[1];
  var name = null;
  var mn = t.match(/^\s*(?:name|invitee|customer|kunde|kundin|auftraggeber(?:in)?|zahler(?:in)?|absender(?:in)?)\s*:\s*(.+)$/im);
  if (mn) name = mn[1].trim().slice(0, 80);
  return { name: name, email: email };
}

function leistungErkennen_(text, leistungen, standard) {
  var t = String(text || '').toLowerCase();
  for (var i = 0; i < (leistungen || []).length; i++) {
    if (t.indexOf(String(leistungen[i].muster).toLowerCase()) !== -1) return leistungen[i];
  }
  return standard;
}

/** Pakete: Vorauszahlung (fällig am Rechnungstag). Einzelstunden: + Zahlungsziel. */
function faelligkeit_(datum, istPaket, zielTage) {
  return istPaket ? plusTage_(datum, 0) : plusTage_(datum, zielTage);
}

/** Offene Rechnungen, deren Fälligkeit mehr als `abTagen` Tage zurückliegt. */
function ueberfaellige_(rows, heute, abTagen) {
  return (rows || []).filter(function (r) {
    return String(r.status || '').toLowerCase() === 'offen' && istDatum_(r.faellig) && tageZwischen_(r.faellig, heute) > abTagen;
  });
}

function istErsterSonntag_(d) {
  return d.getDay() === 0 && d.getDate() <= 7;
}

function istQuartalsSonntag_(d) {
  return istErsterSonntag_(d) && [0, 3, 6, 9].indexOf(d.getMonth()) !== -1;
}

/** Am Quartals-Sonntag im Jänner zählt das abgelaufene Jahr. */
function kuJahr_(d) {
  return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear();
}

function kuAuswertung_(umsatz, grenze, warnenAb) {
  var quote = grenze > 0 ? umsatz / grenze : 0;
  return { umsatz: umsatz, quote: quote, warnen: quote >= warnenAb };
}

function umsatzSumme_(rows) {
  return (rows || []).reduce(function (s, r) {
    if (String(r.status || '').toLowerCase() === 'storniert') return s;
    var n = typeof r.betrag === 'number' ? r.betrag : zahlParse_(r.betrag);
    return s + (n || 0);
  }, 0);
}

/**
 * Frist-Datum aus Behördenmails (SVS, Finanzamt). Nimmt das früheste Datum
 * ab heute, vor dem ein Stichwort wie „fällig“ oder „bis“ steht.
 */
function fristAusText_(text, heute) {
  var t = String(text || '');
  var stichwort = /(fällig|faellig|fälligkeit|bis|spätestens|spaetestens|zahlungstermin|frist|einzuzahlen|abgabe|termin)/i;
  var treffer = [];
  var re1 = /(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})/g;
  var re2 = /(\d{1,2})\.\s?(jänner|jaenner|januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)\s+(\d{4})/gi;
  var m;
  while ((m = re1.exec(t))) treffer.push({ i: m.index, d: new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) });
  while ((m = re2.exec(t))) treffer.push({ i: m.index, d: new Date(Number(m[3]), MONATE_[m[2].toLowerCase()] - 1, Number(m[1])) });
  var gueltig = treffer.filter(function (x) {
    var davor = t.slice(Math.max(0, x.i - 50), x.i);
    return !isNaN(x.d.getTime()) && stichwort.test(davor) && tageZwischen_(heute, x.d) >= 0;
  });
  gueltig.sort(function (a, b) { return a.d - b.d; });
  return gueltig.length ? gueltig[0].d : null;
}

/** EPC-/GiroCode-Payload (EPC069-12, Version 002, UTF-8). */
function epcPayload_(p) {
  return [
    'BCD', '002', '1', 'SCT',
    String(p.bic || '').replace(/\s/g, ''),
    String(p.name || '').slice(0, 70),
    String(p.iban || '').replace(/\s/g, '').toUpperCase(),
    'EUR' + Number(p.betrag).toFixed(2),
    '',
    '',
    String(p.zweck || '').slice(0, 140),
  ].join('\n');
}

function formatEuro_(n) {
  var fix = Number(n || 0).toFixed(2).split('.');
  var ganz = fix[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return ganz + ',' + fix[1] + ' €';
}

function istPdfOderBild_(name, mime) {
  return /\.(pdf|png|jpe?g|heic)$/i.test(String(name || '')) || /^(application\/pdf|image\/)/.test(String(mime || ''));
}

function dateinameSicher_(s) {
  return String(s || '').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120);
}

/** Spalten der Ausgabenliste (Reihenfolge fest; Betrag, Kategorie und Notiz trägt Daniel nach). */
var AUSGABEN_SPALTEN = ['Datum', 'Absender', 'Dateiname', 'Link', 'Betrag', 'Kategorie', 'Notiz'];

function ausgabenlisteName_(jahr) {
  var basis = (typeof BUERO !== 'undefined' && BUERO.AUSGABENLISTE_NAME) ? BUERO.AUSGABENLISTE_NAME : 'Ausgabenliste';
  return basis + ' ' + jahr;
}

function dateiIdAusLink_(link) {
  var m = String(link || '').match(/\/d\/([\w-]+)/);
  return m ? m[1] : '';
}

/** true, wenn Link oder Datei-ID schon in der Ausgabenliste steht. */
function ausgabenlisteIstDuplikat_(rows, link) {
  var ziel = String(link || '');
  var id = dateiIdAusLink_(ziel);
  if (!ziel && !id) return false;
  return (rows || []).some(function (r) {
    var vorhanden = String(r.link || '');
    if (ziel && vorhanden === ziel) return true;
    return !!(id && dateiIdAusLink_(vorhanden) === id);
  });
}

/** Eine neue Zeile: Betrag, Kategorie und Notiz bleiben leer. */
function ausgabenZeileWerte_(eintrag) {
  return [
    eintrag.datum || '',
    eintrag.absender || '',
    eintrag.dateiname || '',
    eintrag.link || '',
    '',
    '',
    '',
  ];
}

/**
 * Ob der einmalige Gewerbe-Hinweis gesendet werden soll.
 * props.aus / props.gesendet stammen aus den Script Properties.
 * Jeder gesetzte Wert in gesendet (auch manuell) blockiert; aus nur bei „true“.
 */
function gewerbeHinweisSollSenden_(props, hatBezahlte) {
  props = props || {};
  if (String(props.aus || '').toLowerCase() === 'true') return false;
  if (String(props.gesendet || '').trim()) return false;
  return !!hatBezahlte;
}

function gewerbeHinweisText_(nummer, datumText) {
  return 'Gewerbe jetzt anmelden\nErste bezahlte Rechnung: ' + nummer + ', ' + datumText;
}

function gewerbeHinweisDatumText_(r) {
  if (r && istDatum_(r.datum)) return datumDe_(r.datum);
  if (r && istDatum_(r.bezahltAm)) return datumDe_(r.bezahltAm);
  return '';
}

/** Zeitpunkt der Rechnung, sonst der Zahlung. null, wenn beides fehlt. */
function zeitBezahlte_(r) {
  if (r && istDatum_(r.datum)) return r.datum.getTime();
  if (r && istDatum_(r.bezahltAm)) return r.bezahltAm.getTime();
  return null;
}

/** Früheste bezahlte Rechnung. Ohne Datum ans Ende, dort nach Nummer. */
function ersteBezahlteAusRows_(rows) {
  var bezahlt = (rows || []).filter(function (r) {
    return String(r.status || '').toLowerCase() === 'bezahlt' && r.nummer;
  });
  bezahlt.sort(function (a, b) {
    var da = zeitBezahlte_(a);
    var db = zeitBezahlte_(b);
    if (da === null && db === null) return String(a.nummer).localeCompare(String(b.nummer));
    if (da === null) return 1;
    if (db === null) return -1;
    if (da !== db) return da - db;
    return String(a.nummer).localeCompare(String(b.nummer));
  });
  return bezahlt[0] || null;
}

