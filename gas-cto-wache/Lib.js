/**
 * Reine Hilfsfunktionen: Filter, Dedupe, Texte. Kein Netzwerk, keine Google-Dienste.
 * In Node getestet: node --test 'gas-cto-wache/tests/*.test.mjs'
 */

function pad_(n, len) {
  var s = String(n);
  while (s.length < len) s = '0' + s;
  return s;
}

function kuerzen_(text, max) {
  var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  return s.slice(0, Math.max(0, max - 1)) + '…';
}

function maskieren_(text) {
  return String(text == null ? '' : text)
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9._~+\/=-]+/gi, '$1 ***')
    .replace(/\b(sk|rk|pk|lin_api|github_pat|ghp|gho|ghs)_[A-Za-z0-9_]{8,}/g, '***');
}

function ymdWien_(d) {
  return Utilities.formatDate(d, CTO_WACHE.ZEITZONE, 'yyyy-MM-dd');
}

function datumUhrWien_(d) {
  return Utilities.formatDate(d, CTO_WACHE.ZEITZONE, 'dd.MM.yyyy HH:mm');
}

/** Gmail-Suche: after: gilt ab Mitternacht, darum einen Tag früher und danach exakt filtern. */
function gmailAfterTag_(seit) {
  var d = new Date(new Date(seit).getTime() - 86400000);
  return Utilities.formatDate(d, CTO_WACHE.ZEITZONE, 'yyyy/MM/dd');
}

/** before: ist der folgende Tag, damit der Cursor-Tag noch in der Suche liegt. */
function gmailBeforeTag_(cursorIso) {
  var d = new Date(new Date(cursorIso).getTime() + 86400000);
  return Utilities.formatDate(d, CTO_WACHE.ZEITZONE, 'yyyy/MM/dd');
}

function vorTagen_(tage, ref) {
  return new Date((ref || new Date()).getTime() - tage * 86400000);
}

function standardSignalQuery_() {
  var postfach = ceoPostfach_();
  return [
    '(to:' + postfach + ' (subject:"[CEO]" OR subject:"[CEO-DISPATCH]"))',
    '(subject:"Run failed" (subject:main OR subject:master) -subject:preview)',
    '(from:vercel.com subject:Failed subject:production -subject:preview)',
    '((from:firebase OR from:cloudmonitoring.googleapis.com OR subject:"Google Cloud" OR subject:"[Firebase]") (subject:Alert OR subject:Incident))',
    '(subject:Dependabot OR subject:"Security alert" OR subject:"security vulnerability")',
    '(subject:"Payment failed" OR subject:"Payment failure" OR subject:"billing failed")',
  ].join(' OR ');
}

/**
 * Suchanfrage für Gmail. SIGNAL_QUERY ersetzt den Inhalt.
 * after: hängt das Skript an, außer die Property setzt after: oder newer_than: schon selbst.
 */
function signalSuchquery_(override, afterTag) {
  var basis = String(override || '').trim() || standardSignalQuery_();
  if (!afterTag || /(\bafter:|\bnewer_than:)/i.test(basis)) return basis;
  return '(' + basis + ') after:' + afterTag;
}

function istEntscheidungsPfad_(pfad) {
  var p = String(pfad || '').replace(/^\/+/, '');
  if (!/\.md$/i.test(p)) return false;
  var wurzeln = CTO_WACHE.WURZELN;
  for (var i = 0; i < wurzeln.length; i++) {
    if (p.indexOf(wurzeln[i]) === 0) return true;
  }
  return false;
}

function dateiGeaendert_(status) {
  var s = String(status || '').toLowerCase();
  return s === 'added' || s === 'modified' || s === 'renamed' || s === 'changed';
}

function dateinameOhneEndung_(pfad) {
  var name = String(pfad || '').split('/').pop() || 'Ohne Titel';
  return name.replace(/\.md$/i, '').replace(/[-_]+/g, ' ');
}

/** Erste Markdown-Überschrift. Ein YAML-Kopf (---) wird übersprungen. */
function ersteUeberschrift_(text) {
  var s = String(text || '').replace(/^\uFEFF/, '');
  if (s.slice(0, 3) === '---') {
    var ende = s.indexOf('\n---', 3);
    if (ende !== -1) s = s.slice(ende + 4);
  }
  var m = s.match(/^#{1,6}[ \t]+(.+?)[ \t]*$/m);
  if (!m) return '';
  return m[1].replace(/\s+#+\s*$/, '').trim();
}

/**
 * Commits der letzten Tage auf Entscheidungsdateien verdichten.
 * eintraege: [{ sha, commitUrl, datum, dateien: [{ pfad, status }], texte: { pfad: markdown } }]
 * Neueste Fassung je Pfad. Entfernte Dateien und alles außerhalb der Wurzeln fallen weg.
 */
function entscheidungenSammeln_(eintraege, opt) {
  var o = opt || {};
  var seit = o.seit ? new Date(o.seit).getTime() : 0;
  var repo = o.repo || CTO_WACHE.DECISIONS_REPO;
  var max = o.max || CTO_WACHE.MAX_PUNKTE;
  var liste = (eintraege || []).slice().sort(function (a, b) {
    return new Date(b.datum) - new Date(a.datum);
  });
  var gesehen = {};
  var out = [];
  liste.forEach(function (c) {
    if (seit && new Date(c.datum).getTime() < seit) return;
    (c.dateien || []).forEach(function (d) {
      if (!dateiGeaendert_(d.status)) return;
      if (!istEntscheidungsPfad_(d.pfad)) return;
      if (gesehen[d.pfad]) return;
      gesehen[d.pfad] = 1;
      var text = c.texte && c.texte[d.pfad] ? c.texte[d.pfad] : '';
      var sha = String(c.sha || '');
      out.push({
        titel: ersteUeberschrift_(text) || dateinameOhneEndung_(d.pfad),
        pfad: d.pfad,
        sha: sha,
        shaKurz: sha.slice(0, 7),
        commitUrl: c.commitUrl || '',
        datum: c.datum,
        url: 'https://github.com/' + repo + '/blob/' + sha + '/' + d.pfad,
      });
    });
  });
  return out.slice(0, max);
}

/** Dateien zuerst, danach offene Linear-Issues. Deckel gilt für die Summe. */
function wochenAuswahl_(dateien, issues, max) {
  var grenze = max || CTO_WACHE.MAX_PUNKTE;
  var punkte = [];
  (dateien || []).forEach(function (d) { punkte.push({ art: 'datei', wert: d }); });
  (issues || []).forEach(function (i) { punkte.push({ art: 'linear', wert: i }); });
  var gezeigt = punkte.slice(0, grenze);
  return {
    dateien: gezeigt.filter(function (p) { return p.art === 'datei'; }).map(function (p) { return p.wert; }),
    issues: gezeigt.filter(function (p) { return p.art === 'linear'; }).map(function (p) { return p.wert; }),
    rest: Math.max(0, punkte.length - gezeigt.length),
  };
}

function wochenText_(auswahl, repo, branch) {
  var zeilen = [];
  zeilen.push('Repo ' + repo + ', Branch ' + branch + ', letzte ' + CTO_WACHE.TAGE_RUECKBLICK + ' Tage.');
  zeilen.push('');
  if (!auswahl.dateien.length) {
    zeilen.push('Keine neue oder geänderte Entscheidungsdatei (.md) unter org/DECISIONS/ oder cto/.');
  } else {
    zeilen.push('Entscheidungs- und How-to-Dateien:');
    auswahl.dateien.forEach(function (e) {
      zeilen.push('• ' + e.titel);
      zeilen.push('  ' + e.pfad + ' · Commit ' + e.shaKurz);
      zeilen.push('  ' + e.url);
    });
  }
  if (auswahl.issues.length) {
    zeilen.push('');
    zeilen.push('Offene Linear-Issues mit Label „' + linearOwnerLabel_() + '“ (Team ' + linearTeam_() + '):');
    auswahl.issues.forEach(function (i) {
      zeilen.push('• ' + i.identifier + ' ' + kuerzen_(i.title, 90));
      zeilen.push('  ' + i.url);
    });
  }
  if (auswahl.rest) zeilen.push('');
  if (auswahl.rest) zeilen.push('… und ' + auswahl.rest + ' weitere, hier nicht aufgeführt.');
  return zeilen.join('\n');
}

function adressen_(mail) {
  return [mail.an, mail.cc, mail.bcc, mail.delivered].join(' ').toLowerCase();
}

function istCeoMail_(mail) {
  if (adressen_(mail).indexOf(ceoPostfach_()) === -1) return false;
  return /\[CEO\]|\[CEO-DISPATCH\]/i.test(mail.betreff || '');
}

function istErfolgsBetreff_(betreff) {
  var s = String(betreff || '').toLowerCase();
  if (/fail/.test(s)) return false;
  return /succeed|success|successful|deployment ready|deployed successfully|\bpassed\b|recovered|resolved|\bfixed\b/.test(s);
}

function branchAus_(betreff, text) {
  var b = String(betreff || '');
  var m = b.match(/\(([^)]+)\)\s*$/);
  if (m) return m[1].trim();
  var t = String(text || '').slice(0, 2000);
  var m2 = t.match(/\bBranch:\s*([^\s,)]+)/i);
  return m2 ? m2[1].trim() : '';
}

function istProduktionsBranch_(branch) {
  var b = String(branch || '').trim().toLowerCase().replace(/^refs\/heads\//, '');
  return b === 'master' || b === 'main';
}

/** true, wenn im Betreff ein Branch steht und der nicht master/main ist. */
function nebenbranchImBetreff_(betreff) {
  var b = branchAus_(betreff, '');
  if (!b) return false;
  return !istProduktionsBranch_(b);
}

function repoAus_(mail) {
  var quelle = (mail.betreff || '') + '\n' + String(mail.text || '').slice(0, 1500);
  var m = quelle.match(/\[([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\]/);
  if (m) return m[1];
  var m2 = quelle.match(/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/i);
  return m2 ? m2[1] : '';
}

function betreffKern_(betreff) {
  return kuerzen_(String(betreff || '').replace(/\s+/g, ' ').trim(), 120);
}

function vorschauIstKeinProduktion_(betreff, text) {
  var kopf = String(betreff || '').toLowerCase();
  if (/\bpreview\b/.test(kopf)) return true;
  var probe = (kopf + '\n' + String(text || '').slice(0, 1200)).toLowerCase();
  if (/\bpull request\b|\bpreview\b/.test(probe) && !/\bproduction\b/.test(probe)) return true;
  return false;
}

function istProduktionErwaehnt_(betreff, text) {
  var probe = (String(betreff || '') + '\n' + String(text || '').slice(0, 1200)).toLowerCase();
  return /\bproduction\b/.test(probe);
}

function vercelProjekt_(betreff) {
  var b = String(betreff || '');
  var m = b.match(/deployment\s+(?:of|for|on)\s+([A-Za-z0-9._-]+)/i);
  if (m) return m[1].toLowerCase();
  var m2 = b.match(/^\[([^\]]+)\]/);
  if (m2) return m2[1].toLowerCase();
  return 'produktion';
}

function cloudProjekt_(betreff, text) {
  var probe = String(betreff || '') + '\n' + String(text || '').slice(0, 800);
  var m = probe.match(/\bproject[:\s]+([A-Za-z0-9._-]+)/i);
  if (m) return m[1].toLowerCase();
  return 'cloud';
}

function quelleAusAbsender_(von) {
  var v = String(von || '').toLowerCase();
  if (v.indexOf('github') !== -1) return 'github';
  if (v.indexOf('vercel') !== -1) return 'vercel';
  if (v.indexOf('firebase') !== -1 || v.indexOf('google') !== -1) return 'firebase';
  return '';
}

/**
 * Ordnet eine Mail ein oder verwirft sie.
 * mail: { von, an, cc, bcc, delivered, betreff, text, datum, link }
 * Rückgabe null oder { art, schluessel, zeile, link, datum }.
 */
function signalEinordnen_(mail) {
  var m = mail || {};
  var betreff = m.betreff || '';
  var text = m.text || '';
  var link = m.link || '';
  var basis = { link: link, datum: m.datum || '' };

  if (istCeoMail_(m)) {
    return {
      art: 'ceo',
      schluessel: 'ceo:' + betreffKern_(betreff).toLowerCase(),
      zeile: 'CEO-Postfach: ' + betreffKern_(betreff),
      link: link,
      datum: basis.datum,
    };
  }

  if (istErfolgsBetreff_(betreff)) return null;

  var probe = (betreff + '\n' + String(text).slice(0, 800)).toLowerCase();
  var quelle = quelleAusAbsender_(m.von);

  if (quelle && /payment failed|payment failure|billing failed|charge failed|invoice payment failed|zahlung fehlgeschlagen/.test(probe)) {
    var name = quelle === 'github' ? 'GitHub' : (quelle === 'vercel' ? 'Vercel' : 'Firebase/Google');
    return {
      art: 'billing',
      schluessel: 'billing:' + quelle,
      zeile: 'Zahlung fehlgeschlagen (' + name + '): ' + betreffKern_(betreff),
      link: link,
      datum: basis.datum,
    };
  }

  if (/run failed/i.test(betreff) && (quelle === 'github' || /github/.test(String(m.von || '').toLowerCase()) || repoAus_(m))) {
    var branch = branchAus_(betreff, text);
    if (!istProduktionsBranch_(branch)) return null;
    var repo = repoAus_(m) || 'unbekannt';
    return {
      art: 'github-actions',
      schluessel: 'gh:' + repo.toLowerCase(),
      zeile: 'GitHub Actions, ' + repo + ', Branch ' + branch + ': ' + betreffKern_(betreff),
      link: link,
      datum: basis.datum,
    };
  }

  if ((quelle === 'vercel' || /vercel/i.test(betreff)) && /fail/i.test(betreff)) {
    if (vorschauIstKeinProduktion_(betreff, text)) return null;
    if (!istProduktionErwaehnt_(betreff, text)) return null;
    if (nebenbranchImBetreff_(betreff)) return null;
    var projekt = vercelProjekt_(betreff);
    return {
      art: 'vercel',
      schluessel: 'vercel:' + projekt,
      zeile: 'Vercel Produktion, Projekt ' + projekt + ': ' + betreffKern_(betreff),
      link: link,
      datum: basis.datum,
    };
  }

  if (/dependabot|security alert|security vulnerability|vulnerable dependency/i.test(betreff)) {
    if (nebenbranchImBetreff_(betreff)) return null;
    if (vorschauIstKeinProduktion_(betreff, text)) return null;
    var repoSec = repoAus_(m) || 'github';
    return {
      art: 'security',
      schluessel: 'sec:' + repoSec.toLowerCase(),
      zeile: 'GitHub Security, ' + repoSec + ': ' + betreffKern_(betreff),
      link: link,
      datum: basis.datum,
    };
  }

  var von = String(m.von || '').toLowerCase();
  var cloudAbsender = von.indexOf('firebase') !== -1 || von.indexOf('cloudmonitoring') !== -1 || von.indexOf('cloud.google') !== -1;
  var cloudBetreff = /firebase|google cloud/i.test(betreff);
  if ((cloudAbsender || cloudBetreff) && /alert|incident|störung|outage/i.test(betreff)) {
    if (vorschauIstKeinProduktion_(betreff, text)) return null;
    var cloud = cloudProjekt_(betreff, text);
    return {
      art: 'cloud',
      schluessel: 'cloud:' + cloud,
      zeile: 'Firebase/Google Cloud, Projekt ' + cloud + ': ' + betreffKern_(betreff),
      link: link,
      datum: basis.datum,
    };
  }

  return null;
}

/** Neueste Mail je Schlüssel behalten, danach kürzen. Mails vor seitIso fallen weg. */
function signaleFiltern_(mails, seitIso, max) {
  var seit = seitIso ? new Date(seitIso).getTime() : 0;
  var treffer = [];
  (mails || []).forEach(function (m) {
    if (seit && new Date(m.datum).getTime() < seit) return;
    var e = signalEinordnen_(m);
    if (e) treffer.push(e);
  });
  treffer.sort(function (a, b) { return new Date(b.datum) - new Date(a.datum); });
  var gesehen = {};
  var dedup = [];
  treffer.forEach(function (t) {
    if (gesehen[t.schluessel]) return;
    gesehen[t.schluessel] = 1;
    dedup.push(t);
  });
  var grenze = max || CTO_WACHE.MAX_PUNKTE;
  return { gezeigt: dedup.slice(0, grenze), rest: Math.max(0, dedup.length - grenze) };
}

function signaleText_(auswahl, seitText) {
  var zeilen = ['Seit ' + seitText + ' (Europe/Vienna). Je Repo oder Projekt nur eine Zeile.', ''];
  auswahl.gezeigt.forEach(function (t) {
    zeilen.push('• ' + t.zeile);
    if (t.link) zeilen.push('  ' + t.link);
  });
  if (auswahl.rest) {
    zeilen.push('');
    zeilen.push('… und ' + auswahl.rest + ' weitere, hier nicht aufgeführt.');
  }
  return zeilen.join('\n');
}
