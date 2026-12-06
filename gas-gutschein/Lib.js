/**
 * Reine Hilfsfunktionen ohne Google-Dienste.
 * In Node testbar: node --test 'gas-gutschein/tests/*.test.mjs'
 */

var MONATE_DE_ = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

function pad_(n, len) {
  var s = String(n);
  while (s.length < len) s = '0' + s;
  return s;
}

// ---------- Nummern (zufällig, nicht fortlaufend) ----------

/** 31 Zeichen: 2–9 und A–Z ohne I, L, O (kein 0/O/1/I/L → nicht verwechselbar). */
var NUMMER_ZEICHENSATZ_ = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/**
 * Zufallscode aus Bytes einer sicheren Quelle. Rejection Sampling, damit jedes
 * Zeichen gleich wahrscheinlich ist (256 ist kein Vielfaches von 31).
 * bytesQuelle() liefert ein Array von Bytes (auch vorzeichenbehaftet, wie in Apps Script).
 */
function zufallsCode_(bytesQuelle, laenge) {
  var n = NUMMER_ZEICHENSATZ_.length;
  var grenze = Math.floor(256 / n) * n; // 248
  var code = '';
  var runden = 0;
  while (code.length < laenge) {
    if (++runden > 50) throw new Error('Zufallsquelle liefert keine brauchbaren Bytes.');
    var bytes = bytesQuelle() || [];
    for (var i = 0; i < bytes.length && code.length < laenge; i++) {
      var b = bytes[i] & 255;
      if (b < grenze) code += NUMMER_ZEICHENSATZ_.charAt(b % n);
    }
  }
  return code;
}

/** Neue, noch nie vergebene Nummer: bei Treffer im Log wird neu gewürfelt. */
function neueNummer_(praefix, laenge, vorhandene, bytesQuelle) {
  for (var versuch = 0; versuch < 100; versuch++) {
    var nummer = String(praefix) + zufallsCode_(bytesQuelle, laenge);
    if (!vorhandene[nummer]) return nummer;
  }
  throw new Error('Keine freie Gutschein-Nummer gefunden (100 Treffer im Log).');
}

// ---------- Log (Sheet) ----------

var LOG_KOPF_ = ['Nummer', 'Stripe-Session', 'Käufer-Mail', 'Datum', 'Status'];
// Status: TEST (nur Probemail an Daniel), RESERVIERT (live, Nummer vergeben, Mail noch nicht raus), LIVE (verschickt)

/** Zellen, die mit = + - @ beginnen, werden als Text gespeichert (keine Formeln aus Fremddaten). */
function zelleSicher_(s) {
  var t = String(s === null || s === undefined ? '' : s);
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

/**
 * Wertet die Log-Zeilen (ohne Kopfzeile) aus.
 * nummern: alle je vergebenen Nummern (auch TEST – damit nie eine doppelt vorkommt)
 * live / test: Session-IDs, die erledigt sind
 * reserviert: Session-ID → { nummer, zeile } (zeile = Sheet-Zeile, Kopf = 1)
 */
function logAuswerten_(zeilen) {
  var r = { nummern: {}, live: {}, test: {}, reserviert: {} };
  (zeilen || []).forEach(function (z, i) {
    var nummer = String(z[0] || '').trim();
    var sid = String(z[1] || '').trim();
    var status = String(z[4] || '').trim().toUpperCase();
    if (nummer) r.nummern[nummer] = true;
    if (!sid) return;
    if (status === 'LIVE') r.live[sid] = true;
    else if (status === 'TEST') r.test[sid] = true;
    else if (status === 'RESERVIERT') r.reserviert[sid] = { nummer: nummer, zeile: i + 2 };
  });
  return r;
}

// ---------- Datum (Europe/Vienna, ohne Intl) ----------

function letzterSonntagUtc_(jahr, monat0) {
  // 01:00 UTC am letzten Sonntag des Monats (EU-Sommerzeit-Wechsel)
  var letzter = new Date(Date.UTC(jahr, monat0 + 1, 0, 1, 0, 0));
  letzter.setUTCDate(letzter.getUTCDate() - letzter.getUTCDay());
  return letzter.getTime();
}

function wienOffsetStunden_(utcMs) {
  var jahr = new Date(utcMs).getUTCFullYear();
  var beginn = letzterSonntagUtc_(jahr, 2);
  var ende = letzterSonntagUtc_(jahr, 9);
  return utcMs >= beginn && utcMs < ende ? 2 : 1;
}

/** Unix-Sekunden → { j, m, t } in Wiener Ortszeit. */
function wienDatumTeile_(unixSek) {
  var ms = Number(unixSek) * 1000;
  var d = new Date(ms + wienOffsetStunden_(ms) * 3600000);
  return { j: d.getUTCFullYear(), m: d.getUTCMonth() + 1, t: d.getUTCDate() };
}

/** { j, m, t } → 06.12.2026 */
function datumKurz_(teile) {
  return pad_(teile.t, 2) + '.' + pad_(teile.m, 2) + '.' + teile.j;
}

/** { j, m, t } → „6. Dezember 2026“ */
function datumLang_(teile) {
  return teile.t + '. ' + MONATE_DE_[teile.m - 1] + ' ' + teile.j;
}

/** Ausstellungsdatum + Tage → Teile; ohne gültige Tage (leer, 0, Text) → null = nichts anzeigen. */
function gueltigBisTeile_(teile, tage) {
  var n = parseInt(String(tage === null || tage === undefined ? '' : tage).trim(), 10);
  if (isNaN(n) || n <= 0) return null;
  var d = new Date(Date.UTC(teile.j, teile.m - 1, teile.t + n));
  return { j: d.getUTCFullYear(), m: d.getUTCMonth() + 1, t: d.getUTCDate() };
}

// ---------- Vorlage ----------

function htmlEsc_(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Füllt Gutschein.html. Leere optionale Felder (Für, Von, Gültig bis) fallen
 * komplett weg; Nummer und Datum sind Pflicht. Nichts wird erfunden.
 * werte: { fuer, von, nummer, datum, gueltig_bis, qr_png }
 */
var FELDER_ = [
  { name: 'fuer', platzhalter: 'FUER', optional: true },
  { name: 'von', platzhalter: 'VON', optional: true },
  { name: 'nummer', platzhalter: 'NUMMER', optional: false },
  { name: 'datum', platzhalter: 'DATUM', optional: false },
  { name: 'gueltig_bis', platzhalter: 'GUELTIG_BIS', optional: true },
];

function einzeiler_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim();
}

function vorlageFuellen_(vorlage, werte) {
  var html = String(vorlage);
  FELDER_.forEach(function (f) {
    var wert = einzeiler_(werte[f.name]);
    var re = new RegExp('<!--FELD:' + f.name + '-->([\\s\\S]*?)<!--/FELD:' + f.name + '-->', '');
    if (!re.test(html)) throw new Error('Vorlage: Feld „' + f.name + '“ fehlt.');
    if (!wert) {
      if (!f.optional) throw new Error('Pflichtfeld leer: ' + f.name);
      html = html.replace(re, '');
    } else {
      html = html.replace(re, function (_, inhalt) {
        return inhalt.split('{{' + f.platzhalter + '}}').join(htmlEsc_(wert));
      });
    }
  });
  if (!werte.qr_png) throw new Error('QR-Code fehlt.');
  html = html.split('{{QR_PNG}}').join(String(werte.qr_png));
  var rest = html.match(/\{\{[A-Z_]+\}\}/g);
  if (rest) throw new Error('Nicht ersetzte Platzhalter: ' + rest.join(', '));
  return html;
}

// ---------- Stripe-Daten ----------

function checkoutQuery_(paymentLinkId, abUnixSek, startingAfter) {
  var teile = [
    'payment_link=' + encodeURIComponent(paymentLinkId),
    'status=complete',
    'limit=100',
    'created%5Bgte%5D=' + Math.floor(abUnixSek),
  ];
  if (startingAfter) teile.push('starting_after=' + encodeURIComponent(startingAfter));
  return teile.join('&');
}

function feldWert_(session, key) {
  var felder = (session && session.custom_fields) || [];
  for (var i = 0; i < felder.length; i++) {
    if (felder[i] && felder[i].key === key) {
      var w = felder[i].text && felder[i].text.value;
      return einzeiler_(w);
    }
  }
  return '';
}

/** Stripe-Session → Gutschein-Daten; null, wenn nicht bezahlt. */
function sessionZuGutschein_(session, cfg) {
  if (!session || !session.id) return null;
  if (session.status !== 'complete' || session.payment_status !== 'paid') return null;
  var cd = session.customer_details || {};
  return {
    sessionId: session.id,
    erstellt: Number(session.created) || 0,
    email: einzeiler_(cd.email || session.customer_email),
    name: einzeiler_(cd.name),
    fuer: feldWert_(session, cfg.CUSTOM_FIELD_FUER),
    von: feldWert_(session, cfg.CUSTOM_FIELD_VON),
    betragCent: Number(session.amount_total) || 0,
    waehrung: String(session.currency || '').toLowerCase(),
  };
}

/** Bezahlte, noch nicht erledigte Käufe, älteste zuerst, ohne Doppelte. */
function neueGutscheine_(sessions, cfg, istErledigt) {
  var gesehen = {};
  var liste = [];
  (sessions || []).forEach(function (s) {
    var g = sessionZuGutschein_(s, cfg);
    if (!g || gesehen[g.sessionId]) return;
    gesehen[g.sessionId] = true;
    if (istErledigt(g.sessionId)) return;
    liste.push(g);
  });
  liste.sort(function (a, b) { return a.erstellt - b.erstellt; });
  return liste;
}

// ---------- Versand ----------

function istEmail_(s) {
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(String(s || ''));
}

function vorname_(name) {
  var w = einzeiler_(name).split(' ')[0];
  return w || '';
}

/** TEST (Standard): nur Daniel. LIVE: Käufer, Kopie an Daniel. Ohne Käufer-Mail: nur Daniel. */
function empfaengerWaehlen_(modus, g, danielEmail) {
  var kaeuferOk = istEmail_(g.email);
  if (modus === 'LIVE' && kaeuferOk) {
    return { to: g.email, cc: danielEmail, test: false, ohneKaeufer: false };
  }
  return { to: danielEmail, cc: '', test: modus !== 'LIVE', ohneKaeufer: modus === 'LIVE' && !kaeuferOk };
}

function modus_Normalisieren_(wert) {
  return String(wert || '').trim().toUpperCase() === 'LIVE' ? 'LIVE' : 'TEST';
}

function mailBetreff_(nummer, empf, g) {
  var basis = 'Dein Geschenkgutschein – THE FIRE 4x4 TRANSFORMATION BLUEPRINT (' + nummer + ')';
  if (empf.test) return '[TEST] ' + basis;
  if (empf.ohneKaeufer) return '[Gutschein ohne Käufer-E-Mail] ' + basis;
  return basis;
}

function mailText_(g, nummer, empf) {
  var gruss = vorname_(g.name) ? 'Hallo ' + vorname_(g.name) + ',' : 'Hallo,';
  var zeilen = [];
  if (empf.test) {
    zeilen.push('TESTLAUF – diese Mail geht nur an dich. Im Live-Betrieb ginge sie an: ' + (g.email || '(keine E-Mail im Kauf)') + ' (Kopie an dich).');
    zeilen.push('');
  } else if (empf.ohneKaeufer) {
    zeilen.push('ACHTUNG – im Stripe-Kauf steht keine gültige Käufer-E-Mail. Bitte den Gutschein selbst weiterleiten.');
    zeilen.push('');
  }
  zeilen.push(gruss);
  zeilen.push('');
  zeilen.push('vielen Dank für deinen Kauf! Im Anhang findest du den Geschenkgutschein ' + GUTSCHEIN.PRODUKT_NAME + ' (Nr. ' + nummer + ') als PDF. Du kannst ihn ausdrucken oder digital weitergeben.');
  zeilen.push('');
  zeilen.push('Einlösen: den QR-Code auf dem Gutschein scannen und das kostenlose Erstgespräch (20 Minuten) buchen, oder direkt an nimmdaniel@gmail.com schreiben.');
  zeilen.push('');
  zeilen.push('Beste Grüße');
  zeilen.push('Daniel Nimmrichter');
  return zeilen.join('\n');
}

function dateinameSicher_(s) {
  return String(s || '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '');
}
