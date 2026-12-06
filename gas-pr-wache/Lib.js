/**
 * Reine Hilfen der PR-Wache. Kein UrlFetch, kein Mail, kein Linear.
 * In Node getestet: node --test 'gas-pr-wache/tests/*.test.mjs'
 */

function einfachHash_(s) {
  var h = 5381;
  var text = String(s);
  for (var i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

function normalisiere_(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function hinzu_(liste, code) {
  if (liste.indexOf(code) === -1) liste.push(code);
}

function preisblattText_() {
  return 'PT 120 €, 10er-Block 1.080 €, THE FIRE Basis 430 € (Preisblatt ' + PRW.PREISBLATT + ')';
}

function betragZahl_(roh) {
  var zahl = String(roh).replace(/\./g, '').replace(',', '.');
  var n = parseFloat(zahl);
  if (isNaN(n)) return null;
  return Math.round(n * 100) / 100;
}

function preisBekannt_(betrag) {
  return PRW.PREISE.some(function (p) { return p.betrag === betrag; });
}

/** Euro-Beträge aus deutschem oder kurzem englischem Text. */
function preiseFinden_(text) {
  var re = /(?:€|EUR)\s*(\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d+(?:,\d{2})?)|(\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d+(?:,\d{2})?)\s*(?:€|EUR|Euro\b)/gi;
  var out = [];
  var gesehen = {};
  var m;
  while ((m = re.exec(String(text || '')))) {
    var roh = m[0];
    var betrag = betragZahl_(m[1] || m[2]);
    if (betrag === null || gesehen[betrag]) continue;
    gesehen[betrag] = true;
    out.push({ roh: roh, betrag: betrag, bekannt: preisBekannt_(betrag) });
  }
  return out;
}

function emailsFinden_(text) {
  var re = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
  var out = [];
  var gesehen = {};
  var m;
  while ((m = re.exec(String(text || '')))) {
    var mail = m[0].toLowerCase();
    if (gesehen[mail]) continue;
    gesehen[mail] = true;
    out.push(mail);
  }
  return out;
}

function staedteFinden_(text) {
  return PRW.STAEDTE.filter(function (s) {
    return new RegExp('\\b' + s + '\\b').test(String(text || ''));
  });
}

function hatAdresse_(text) {
  var t = String(text || '');
  var strasse = /(straße|strasse|gasse|weg|platz|ring)\s+\d+/i.test(t);
  var ort = new RegExp('\\b\\d{4}\\s+(' + PRW.STAEDTE.join('|') + ')\\b').test(t);
  return strasse && ort;
}

function hatEinkommen_(text) {
  return /Umsatzsteuer|Kleinunternehmer|UID|Einkommensteuer|Einkommenssteuer|Finanzamt/i.test(String(text || ''));
}

function istHitQuelle_(pfad) {
  return /the[\s_.-]?fire|\bHIT\b/i.test(String(pfad || ''));
}

function hitTonVerstoss_(text) {
  return /yoga|qigong|qi\s*gong|wellness|entspannung|meditation|outdoor/i.test(String(text || ''));
}

function befundId_(regel, quelle, auszug) {
  return 'b_' + einfachHash_([regel, quelle, normalisiere_(auszug)].join('|'));
}

function befund_(regel, quelle, auszug, text) {
  return { id: befundId_(regel, quelle, auszug), regel: regel, quelle: quelle, auszug: String(auszug).slice(0, 180), text: text };
}

function befundEinzig_(liste) {
  var gesehen = {};
  return liste.filter(function (b) {
    if (!b || !b.id || gesehen[b.id]) return false;
    gesehen[b.id] = true;
    return true;
  });
}

function tageSeit_(von, bis) {
  var a = Date.parse(von + 'T00:00:00Z');
  var b = Date.parse(bis + 'T00:00:00Z');
  if (isNaN(a) || isNaN(b)) return 0;
  return Math.floor((b - a) / 86400000);
}

/** Abgelehnt nie wieder. Unverändert höchstens alle 28 Tage. */
function befundFaellig_(eintrag, heute, fensterTage) {
  if (!eintrag) return true;
  if (eintrag.status === 'abgelehnt') return false;
  if (!eintrag.gemeldetAm) return true;
  return tageSeit_(eintrag.gemeldetAm, heute) >= fensterTage;
}

function befundFiltern_(liste, store, abgelehntIds, heute) {
  var tage = PRW.BEFUNDE_TAGE;
  return liste.filter(function (b) {
    if (abgelehntIds && abgelehntIds[b.id]) return false;
    return befundFaellig_(store ? store[b.id] : null, heute, tage);
  });
}

function fehlerMailFaellig_(letzterMs, jetztMs, tage) {
  if (!letzterMs) return true;
  return jetztMs - letzterMs >= tage * 86400000;
}

function isoKwAusDatum_(ymd) {
  var p = String(ymd).split('-').map(Number);
  var utc = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  var tag = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - tag);
  var jahr = utc.getUTCFullYear();
  var start = new Date(Date.UTC(jahr, 0, 1));
  var kw = Math.ceil(((utc - start) / 86400000 + 1) / 7);
  return { jahr: jahr, kw: kw };
}

function fireTitel_(kw) {
  var nn = String(kw).padStart(2, '0');
  return 'KW' + nn + ' THE FIRE Entwürfe zur Freigabe';
}

function fireMailKey_(jahr, kw) {
  return 'FIRE_MAIL_' + jahr + '-' + String(kw).padStart(2, '0');
}

function normUrl_(u) {
  try {
    var x = new URL(u);
    x.hash = '';
    var s = x.toString();
    if (s.charAt(s.length - 1) === '/' && x.pathname !== '/') s = s.slice(0, -1);
    return s;
  } catch (e) {
    return String(u || '');
  }
}

function hostVon_(u) {
  try {
    return new URL(u).host.replace(/^www\./, '');
  } catch (e) {
    return '';
  }
}

function htmlZuText_(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function linksAusHtml_(html, basis) {
  var re = /href\s*=\s*["']([^"'#]+)["']/gi;
  var out = [];
  var gesehen = {};
  var m;
  while ((m = re.exec(String(html || '')))) {
    var href = m[1].trim();
    if (/^(mailto:|tel:|javascript:)/i.test(href)) continue;
    var abs;
    try { abs = normUrl_(new URL(href, basis).toString()); } catch (e) { continue; }
    if (!/^https?:/i.test(abs) || gesehen[abs]) continue;
    gesehen[abs] = true;
    out.push(abs);
  }
  return out;
}

function angebotZuerst_(links) {
  var treffer = [];
  var rest = [];
  links.forEach(function (u) {
    if (/angebot|preis|training|fire|hit|yoga|qigong|outdoor|kontakt|impressum|leistung/i.test(u)) treffer.push(u);
    else rest.push(u);
  });
  return treffer.concat(rest);
}

/** Startseite, Impressum und ein paar Angebotsseiten derselben Domain. */
function seitenPlan_(basis, homepageHtml) {
  var start = normUrl_(basis);
  var host = hostVon_(start);
  var links = linksAusHtml_(homepageHtml, start).filter(function (u) {
    return hostVon_(u) === host;
  });
  var pflicht = [start, normUrl_(new URL('/impressum', start).toString())];
  var rest = angebotZuerst_(links).filter(function (u) { return pflicht.indexOf(u) === -1; });
  return pflicht.concat(rest).slice(0, PRW.MAX_SEITEN);
}

function youtubeRssLesen_(xml) {
  var out = [];
  var re = /<entry>([\s\S]*?)<\/entry>/gi;
  var m;
  while ((m = re.exec(String(xml || '')))) {
    var block = m[1];
    var titel = ((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    var desc = ((block.match(/<media:description>([\s\S]*?)<\/media:description>/) || [])[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    var id = ((block.match(/<yt:videoId>([\s\S]*?)<\/yt:videoId>/) || [])[1] || '').trim();
    if (titel || id) out.push({ id: id, titel: titel, text: desc });
  }
  return out;
}

function jsonAusText_(t) {
  if (!t) return null;
  var s = String(t).replace(/```json|```/g, '').trim();
  try { return JSON.parse(s); } catch (e) {
    var m = s.match(/[\[{][\s\S]*[\]}]/);
    if (!m) return null;
    try { return JSON.parse(m[0]); } catch (e2) { return null; }
  }
}

function geminiBefundNehmen_(b) {
  if (!b || !b.regel || !b.quelle) return false;
  var blob = (String(b.regel) + ' ' + String(b.text || '') + ' ' + String(b.auszug || '')).toLowerCase();
  var wellness = /yoga|qigong|wellness|outdoor|entspannung|meditation/.test(blob);
  var echt = /preis|ernähr|heil|impressum|kontakt|gew|ort|adresse|e-mail|email|hit/.test(blob);
  if (wellness && !echt && !b.hit) return false;
  return true;
}

function konsistenzBefunde_(quelle) {
  var text = String(quelle.text || '');
  var liste = [];
  if (quelle.oeffentlich) {
    preiseFinden_(text).forEach(function (p) {
      if (p.bekannt) {
        liste.push(befund_('preis_oeffentlich', quelle.id, p.roh,
          'Preis ' + p.roh + ' steht öffentlich. Er entspricht dem Preisblatt, darf aber nur nach Deiner Freigabe öffentlich sein. ' + preisblattText_()));
      } else {
        liste.push(befund_('preis_falsch', quelle.id, p.roh,
          'Preis ' + p.roh + ' steht öffentlich und ist nicht auf dem Preisblatt. ' + preisblattText_()));
      }
    });
  } else {
    preiseFinden_(text).forEach(function (p) {
      if (p.bekannt) return;
      liste.push(befund_('preis_repo', quelle.id, p.roh,
        'Im Repo steht ' + p.roh + '. Das weicht vom Preisblatt ab. ' + preisblattText_()));
    });
  }
  emailsFinden_(text).forEach(function (mail) {
    if (mail === PRW.KONTAKT) return;
    liste.push(befund_('kontakt', quelle.id, mail,
      'Kontakt ' + mail + ' ist nicht ' + PRW.KONTAKT + '.'));
  });
  var berater = text.match(/Ernährungsberater(?:in|innen)?/i);
  if (berater) {
    liste.push(befund_('ernaehrungsberater', quelle.id, berater[0],
      '„' + berater[0] + '“ darf nicht stehen. Richtig ist Ernährungstrainer.'));
  }
  if (/Ernährungsberatung/i.test(text)) {
    liste.push(befund_('ernaehrungsberatung', quelle.id, 'Ernährungsberatung',
      '„Ernährungsberatung“ ist keine Leistung, die wir ausloben.'));
  }
  var heil = text.match(/\b(heilt|Heilung|heilen|heilend|kuriert|schmerzfrei|Wunderheil\w*|Heilversprechen)\b/i);
  if (heil) {
    liste.push(befund_('heilversprechen', quelle.id, heil[0],
      'Möglicher Heilversprechen-Ausdruck: „' + heil[0] + '“.'));
  }
  if (quelle.hit && hitTonVerstoss_(text)) {
    liste.push(befund_('hit_ton', quelle.id, 'HIT/THE FIRE',
      'HIT- oder THE-FIRE-Inhalt enthält Wellness-Sprache (Yoga, Qigong, Entspannung, Outdoor, Meditation). Der HIT-Ton gilt nur hier, nicht für die übrige Vitaltrainer-Seite.'));
  }
  if (quelle.impressum) liste = liste.concat(impressumLuecken_(text, quelle.id));
  return liste;
}

function impressumLuecken_(text, quelle) {
  var liste = [];
  var id = quelle || PRW.VITALOS_URL;
  if (!/Gewerbe/i.test(text)) {
    liste.push(befund_('impressum_gewerbe', id, 'Gewerbe', 'Impressum ohne Gewerbe-Angabe.'));
  }
  if (!hatAdresse_(text)) {
    liste.push(befund_('impressum_adresse', id, 'Adresse', 'Impressum ohne Straße und PLZ/Ort.'));
  }
  if (!hatEinkommen_(text)) {
    liste.push(befund_('impressum_einkommen', id, 'Umsatzsteuer', 'Impressum ohne Angabe zu Umsatzsteuer, Kleinunternehmer oder UID.'));
  }
  if (emailsFinden_(text).indexOf(PRW.KONTAKT) === -1) {
    liste.push(befund_('impressum_kontakt', id, PRW.KONTAKT, 'Impressum nennt ' + PRW.KONTAKT + ' nicht.'));
  }
  return liste;
}

function ortBefunde_(quellen) {
  var imp = quellen.filter(function (q) { return q.impressum; }).map(function (q) { return q.text; }).join('\n');
  var repo = quellen.filter(function (q) { return !q.oeffentlich; }).map(function (q) { return q.text; }).join('\n');
  if (!imp || !repo) return [];
  var a = staedteFinden_(imp);
  var b = staedteFinden_(repo);
  if (!a.length || !b.length) return [];
  var gleich = a.some(function (s) { return b.indexOf(s) !== -1; });
  if (gleich) return [];
  return [befund_('ort', 'ort', a.join(',') + ' vs ' + b.join(','),
    'Ort im Impressum (' + a.join(', ') + ') und im Repo (' + b.join(', ') + ') stimmen nicht überein.')];
}

function konsistenzPruefen_(quellen) {
  var liste = [];
  quellen.forEach(function (q) { liste = liste.concat(konsistenzBefunde_(q)); });
  if (!quellen.some(function (q) { return q.impressum; })) {
    liste.push(befund_('impressum_fehlt', PRW.VITALOS_URL, 'Impressum', 'Impressum-Seite auf vitalos.at nicht gefunden.'));
  }
  liste = liste.concat(ortBefunde_(quellen));
  return befundEinzig_(liste);
}

function varianteText_(v) {
  return [v && v.titel, v && v.text, v && v.kapitel, v && v.tags].filter(Boolean).join('\n');
}

function fireVerstoesse_(text, extraNamen) {
  var t = String(text || '');
  var v = [];
  if (t.indexOf(PRW.FIRE_NAME) === -1) hinzu_(v, 'name');
  if (/\b(Wien|Vienna|Österreich|Oesterreich|Austria|Graz|Linz|Salzburg|Innsbruck|Klagenfurt)\b/.test(t)) hinzu_(v, 'ort');
  if (/(straße|strasse|gasse)\s+\d+/i.test(t)) hinzu_(v, 'ort');
  if (/whats\s*app|wa\.me/i.test(t)) hinzu_(v, 'whatsapp');
  var namen = PRW.NAMEN.concat(extraNamen || []);
  if (namen.some(function (n) { return n && new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(t); })) {
    hinzu_(v, 'person');
  }
  if (/personal\s*-?\s*trainer/i.test(t)) hinzu_(v, 'personal_trainer');
  if (t.indexOf(PRW.FIRE_TITEL) === -1) hinzu_(v, 'vitaltrainer');
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(t) || /https?:\/\/|www\./i.test(t) || /(\+|00)\d{6,}/.test(t) || /\b0\d{3,}[\s/.-]\d{3,}/.test(t)) {
    hinzu_(v, 'kontakt');
  }
  if (!/willhaben/i.test(t) || !/nachricht/i.test(t)) hinzu_(v, 'willhaben');
  if (/€|\bEUR\b|\bEuro\b/i.test(t) || /Preis\s+\d/i.test(t)) hinzu_(v, 'preis');
  if (t.indexOf(PRW.PREIS_PLATZHALTER) === -1) hinzu_(v, 'preis_platzhalter');
  if (/\b(heilt|Heilung|heilen|heilend|kuriert|schmerzfrei|Wunderheil\w*|Heilversprechen)\b/i.test(t)) hinzu_(v, 'heil');
  if (/Ernährungsberat/i.test(t)) hinzu_(v, 'ernaehrung');
  if (/unglaublich|sensationell|traumhaft|garantiert|revolutionär|revolutionaer|\bHammer\b|\bmega\b|!!!/i.test(t)) hinzu_(v, 'ton');
  if (/\b(Posts?|posten|Story|Reels?)\b/i.test(t) || /instagram|facebook|tiktok/i.test(t) || (t.match(/#[\wäöüÄÖÜ]+/g) || []).length > 2) {
    hinzu_(v, 'post');
  }
  if (/Gutschein/i.test(t)) hinzu_(v, 'gutschein');
  return v;
}

function variantenSammeln_(erzeugen, mindest, extraNamen) {
  var gut = [];
  var gesehen = {};
  var hinweis = '';
  var runde;
  for (runde = 0; runde < 3 && gut.length < mindest; runde++) {
    var roh = erzeugen(hinweis) || [];
    var schlecht = [];
    roh.forEach(function (eintrag) {
      var text = varianteText_(eintrag);
      var verstosse = fireVerstoesse_(text, extraNamen);
      if (verstosse.length) {
        schlecht.push(verstosse.join(','));
        return;
      }
      var id = einfachHash_(text);
      if (gesehen[id]) return;
      gesehen[id] = true;
      gut.push(eintrag);
    });
    if (!schlecht.length) break;
    hinweis = 'Verworfen wegen: ' + schlecht.join(' | ') + '. Neue Varianten, jede Regel einhalten.';
  }
  return gut.slice(0, mindest);
}

function quelleFuerPrompt_(text) {
  return String(text || '')
    .replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, '[Kontakt]')
    .replace(/\bDaniel\s+Nimmrichter\b/g, '[Name]')
    .replace(/\bDaniel\b/g, '[Name]')
    .replace(/\bNimmrichter\b/g, '[Name]')
    .replace(/\b(Wien|Vienna|Österreich|Oesterreich|Austria|Graz|Linz|Salzburg|Innsbruck|Klagenfurt)\b/g, '')
    .replace(/(?:€|EUR|Euro)\s*\d[\d.\s]*(?:,\d{2})?|\d[\d.]*(?:,\d{2})?\s*(?:€|EUR|Euro)/gi, PRW.PREIS_PLATZHALTER)
    .replace(/(?:\+|00)[\d\s/().-]{6,}\d/g, '[Telefon]')
    .replace(/\b0\d{2,4}(?:[\s/.-]?\d{2,}){1,4}\b/g, '[Telefon]');
}

function firePakete_(videos, max) {
  var grenze = max || PRW.MAX_VIDEOS;
  var pakete = [
    { art: 'willhaben-Anzeige' },
    { art: 'Google-Profilbeschreibung' },
  ];
  var liste = videos || [];
  liste.slice(0, grenze).forEach(function (v) {
    pakete.push({ art: 'YouTube: ' + String(v.titel || v.id || 'Video').slice(0, 80), video: v });
  });
  return { pakete: pakete, uebersprungen: liste.slice(grenze) };
}

function fireUnterissue_(art, varianten, statusHinweis) {
  var zeilen = [PRW.OWNER_ZEILE, '', 'Art: ' + art, ''];
  if (statusHinweis) zeilen.push(statusHinweis, '');
  zeilen.push('Regeln:');
  PRW.FIRE_REGELN.forEach(function (r) { zeilen.push('- ' + r); });
  zeilen.push('', 'Freigabe-Checkliste:');
  PRW.FIRE_CHECK.forEach(function (c) { zeilen.push('- [ ] ' + c); });
  (varianten || []).forEach(function (v, i) {
    zeilen.push('', '## Variante ' + (i + 1));
    if (v.titel) zeilen.push('Titel: ' + v.titel);
    if (v.text) zeilen.push(v.text);
    if (v.kapitel) zeilen.push('Kapitel:', v.kapitel);
    if (v.tags) zeilen.push('Tags: ' + v.tags);
  });
  if (!varianten || varianten.length < 3) {
    zeilen.push('', 'Hinweis: weniger als 3 regelkonforme Varianten. Nichts davon veröffentlichen.');
  }
  return zeilen.join('\n');
}

function fireHash_(dateien, videos) {
  var teile = (dateien || []).map(function (d) { return 'datei|' + d.pfad + '|' + d.text; })
    .concat((videos || []).map(function (v) { return 'video|' + v.id + '|' + v.titel + '|' + v.text; }));
  teile.sort();
  return einfachHash_(teile.join('\n'));
}

function hashAusBeschreibung_(text) {
  var m = String(text || '').match(/^Quelle:\s*([0-9a-f]+)/m);
  return m ? m[1] : '';
}

function issueWartet_(node, statusName) {
  if (node && node.state && node.state.name === statusName) return true;
  var kinder = (node && node.children && node.children.nodes) || [];
  return kinder.some(function (k) { return k.state && k.state.name === statusName; });
}

function fireEntscheidAusIssues_(aktuelle, schonGemeldet, vorherListe, hashJetzt) {
  if (aktuelle && aktuelle.length) {
    return { art: schonGemeldet ? 'ruhe' : 'mail_links', issue: aktuelle[0] };
  }
  var wartend = (vorherListe || []).filter(function (i) { return i.wartet; });
  var gleich = wartend.filter(function (i) { return i.hash && i.hash === hashJetzt; });
  if (gleich.length) return { art: 'kommentar', issue: gleich[0] };
  return { art: 'neu', issue: null };
}

function statusWaehlen_(states, name) {
  var liste = states || [];
  var wollte = liste.filter(function (s) { return s.name === name; });
  if (wollte.length) return { state: wollte[0], fallback: false };
  var backlog = liste.filter(function (s) { return s.type === 'backlog'; });
  if (backlog.length) return { state: backlog[0], fallback: true };
  return { state: null, fallback: true };
}

function storeKuerzen_(store) {
  var keys = Object.keys(store || {});
  if (keys.length <= PRW.BEFUNDE_MAX) return store;
  var abgelehnt = keys.filter(function (k) { return store[k].status === 'abgelehnt'; });
  var rest = keys.filter(function (k) { return store[k].status !== 'abgelehnt'; });
  rest.sort(function (a, b) { return String(store[a].gemeldetAm || '').localeCompare(String(store[b].gemeldetAm || '')); });
  var behalten = {};
  abgelehnt.forEach(function (k) { behalten[k] = store[k]; });
  rest.slice(Math.max(0, rest.length - (PRW.BEFUNDE_MAX - abgelehnt.length))).forEach(function (k) { behalten[k] = store[k]; });
  return behalten;
}
