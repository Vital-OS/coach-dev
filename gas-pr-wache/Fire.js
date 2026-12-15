/**
 * Freitag ~09:00 Europe/Vienna: THE-FIRE-Entwürfe als GitHub-Issues (Parent plus je Kanal ein Issue, Label pr-entwurf).
 * Nichts geht an willhaben, Buffer oder ein Google-Profil. Kein Push ins Repo.
 */

function runFireEntwuerfe() {
  laufFire_(istTestlauf_(), false, new Date());
}

function laufFire_(testlauf, manuell, datum) {
  if (tagesSperre_('runFireEntwuerfe', datum, manuell)) {
    console.log('runFireEntwuerfe: heute schon gelaufen');
    return;
  }
  try {
    fireKern_(testlauf, datum);
  } catch (e) {
    fehlerMelden_('runFireEntwuerfe', e, testlauf);
  }
}

function fireKern_(testlauf, datum) {
  var geminiDa = !!prop_('GEMINI_API_KEY');
  var tokenDa = !!issueToken_();
  if (!geminiDa) console.log('nicht eingerichtet');
  if (!tokenDa) console.log('GITHUB_TOKEN fehlt');
  if (!geminiDa || !tokenDa) return;

  var dateien = githubHolen_();
  var videos = youtubeHolen_();
  if (!dateien.length && !videos.length) {
    throw new Error('Keine Quellen für THE FIRE (GITHUB_TOKEN oder YouTube)');
  }
  var hash = fireHash_(dateien, videos);
  var kw = isoKwAusDatum_(wienDatum_(datum));
  var titel = fireTitel_(kw.kw);
  var nodes = githubFeuerIssues_();
  var aktuelle = [];
  var vorher = [];
  nodes.forEach(function (node) {
    var eintrag = {
      id: node.id,
      titel: node.title,
      url: node.url,
      hash: hashAusBeschreibung_(node.description),
      wartet: issueWartet_(node, statusName_()),
      kinder: ((node.children || {}).nodes) || [],
    };
    if (node.title === titel) aktuelle.push(eintrag);
    else vorher.push(eintrag);
  });
  var entscheid = fireEntscheidAusIssues_(aktuelle, prop_(fireMailKey_(kw.jahr, kw.kw)) !== '', vorher, hash);

  if (entscheid.art === 'ruhe') {
    console.log('THE FIRE ' + titel + ': diese Woche schon gemeldet');
    return;
  }
  if (entscheid.art === 'mail_links') {
    fireLinksMelden_(titel, aktuelle[0], testlauf, kw, datum);
    return;
  }
  if (entscheid.art === 'kommentar') {
    githubKommentar_(entscheid.issue.id,
      'Quellen unverändert seit den offenen Entwürfen. Keine neuen Varianten. Die Freigabe bleibt bei Daniel.',
      testlauf);
    console.log('THE FIRE: Kommentar statt neuer Entwürfe');
    return;
  }

  var kontext = githubIssueKontext_();
  if (!kontext.schreiben && !testlauf) throw new Error('GitHub-Token darf in ' + kontext.repo + ' keine Issues anlegen');
  var hinweis = '';
  var plan = firePakete_(videos, PRW.MAX_VIDEOS);
  var quelle = dateien.map(function (d) { return quelleFuerPrompt_(d.text).slice(0, PRW.PROMPT_MAX); }).join('\n---\n').slice(0, 6000);
  var angelegt = [];
  var leer = [];
  plan.pakete.forEach(function (paket) {
    var varianten = variantenSammeln_(function (feedback) {
      return geminiVarianten_(paket, quelle, feedback);
    }, 3, extraNamen_());
    if (!varianten.length) {
      leer.push(paket.art);
      return;
    }
    angelegt.push({ art: paket.art, varianten: varianten });
  });
  if (!angelegt.length) {
    mailAnDaniel_(titel, 'Keine regelkonformen Entwürfe. Nichts wurde als Issue angelegt.\n' + leer.join('\n'), testlauf);
    return;
  }

  var parentBody = [
    PRW.OWNER_ZEILE,
    '',
    'Quelle: ' + hash,
    '',
    titel + '. Nichts wird veröffentlicht, nichts wird gepostet, kein Gutschein.',
    'Archiv im Repo nimmsel23/Vitaltrainer wird nicht geschrieben.',
    hinweis,
  ].filter(Boolean).join('\n');
  var parent = githubIssueAnlegen_(titel, parentBody, [PRW.LABEL_ENTWURF], testlauf);
  var kinder = [];
  angelegt.forEach(function (teil) {
    var body = fireUnterissue_(teil.art, teil.varianten, hinweis);
    console.log(teil.art + '\n' + body);
    var kindBody = 'Teil von #' + parent.id + '\n\n' + body;
    kinder.push(githubIssueAnlegen_(teil.art, kindBody, [PRW.LABEL_ENTWURF, PRW.LABEL_WARTET], testlauf));
  });
  githubKommentar_(parent.id, 'Entwürfe:\n' + kinder.map(function (k) { return '- [ ] #' + k.id; }).join('\n'), testlauf);
  var zeilen = ['Parent: ' + parent.url].concat(kinder.map(function (k) { return k.url + ' '; }));
  if (hinweis) zeilen.push(hinweis);
  if (leer.length) zeilen.push('Ohne regelkonforme Variante, nicht angelegt: ' + leer.join(', '));
  if (plan.uebersprungen.length) {
    zeilen.push('Weitere Videos diese Woche nicht entworfen: ' + plan.uebersprungen.map(function (v) { return v.titel || v.id; }).join(', '));
  }
  zeilen.push('Freigabe: das jeweilige Issue schließen. Label „' + PRW.LABEL_WARTET + '“ heißt: wartet auf Dich.');
  var gesendet = mailAnDaniel_(titel, zeilen.join('\n'), testlauf);
  if (gesendet) PropertiesService.getScriptProperties().setProperty(fireMailKey_(kw.jahr, kw.kw), wienDatum_(datum));
}

function fireLinksMelden_(titel, issue, testlauf, kw, datum) {
  var zeilen = [issue.url];
  (issue.kinder || []).forEach(function (k) { if (k.url) zeilen.push(k.url); });
  zeilen.push('Entwürfe dieser Woche liegen schon als GitHub-Issues. Keine neuen Varianten.');
  var gesendet = mailAnDaniel_(titel, zeilen.join('\n'), testlauf);
  if (gesendet) PropertiesService.getScriptProperties().setProperty(fireMailKey_(kw.jahr, kw.kw), wienDatum_(datum));
}

function geminiVarianten_(paket, quelle, feedback) {
  var video = paket.video ? ('Video: ' + (paket.video.titel || '') + '\n' + quelleFuerPrompt_(paket.video.text || '').slice(0, PRW.PROMPT_MAX)) : '';
  var prompt = [
    'Schreibe genau 3 deutsche Varianten für: ' + paket.art + '.',
    'Sachlich, keine Posts, keine Gutscheine, nichts veröffentlichen.',
    'Regeln, jede Variante muss sie erfüllen:',
    PRW.FIRE_REGELN.map(function (r) { return '- ' + r; }).join('\n'),
    'Der volle Name und „Präventiver Vitaltrainer“ und „[Preis nur nach Freigabe]“ und „willhaben-Nachrichten“ müssen wörtlich vorkommen.',
    'Antworte nur mit JSON: {"varianten":[{"titel":"","text":"","kapitel":"","tags":""}]}',
    'Bei willhaben und Google-Profil dürfen kapitel und tags leer sein. Bei YouTube: Titel, Beschreibung, Kapitel, Tags.',
    feedback ? ('Letzter Versuch wurde verworfen. ' + feedback) : '',
    video,
    'Sachquelle, nicht wörtlich übernehmen und keine Namen, Orte oder Beträge daraus kopieren:',
    quelle,
  ].filter(Boolean).join('\n');
  var json = jsonAusText_(gemini_(prompt)) || {};
  return json.varianten || [];
}
