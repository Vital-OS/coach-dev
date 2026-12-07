/**
 * Hauptablauf: [CTO-SIGNAL]-Mails → GitHub-Issues (Dedupe pro Repo+Kategorie),
 * Kommentar bei Wiederholung, Telegram nur bei CI-rot auf master/main.
 */
function runSignalWache() {
  var testlauf = istTestlauf_();
  var threads = GmailApp.search(SIGNAL.MAIL_QUERY, 0, SIGNAL.MAX_THREADS);
  var label = GmailApp.getUserLabelByName(SIGNAL.LABEL_ERLEDIGT) || GmailApp.createLabel(SIGNAL.LABEL_ERLEDIGT);
  var protokoll = [];
  var produktionTreffer = [];

  threads.forEach(function (thread) {
    var mail = thread.getMessages()[0];
    var ergebnis = parseSignalMail_(mail.getSubject(), mail.getPlainBody());

    // CI-rot → pro Repo ein Issue, Wiederholungen als Kommentar.
    var ciProRepo = {};
    ergebnis.ciRot.forEach(function (ci) {
      if (!ciProRepo[ci.repo]) ciProRepo[ci.repo] = [];
      ciProRepo[ci.repo].push(ci);
      if (trifftProduktion_(ci, SIGNAL.BRANCH_PRODUKTION)) produktionTreffer.push(ci);
    });
    Object.keys(ciProRepo).forEach(function (repo) {
      var eintraege = ciProRepo[repo];
      var zeilen = eintraege.map(function (e) { return '`' + e.workflow + '` (' + e.branch + ') – ' + e.url; });
      var titel = SIGNAL.TITEL_CI + repo;
      issueFuehren_(repo, titel, 'CI rot, gemeldet vom Zapier-Wächter.\n\n' + zeilen.join('\n') + '\n', testlauf, protokoll);
    });

    // Dependabot/unbekanntes Format → ein Issue pro erwähntem Repo.
    ergebnis.sonstigeRepos.forEach(function (repo) {
      var titel = SIGNAL.TITEL_DIGEST + repo;
      var auszug = mail.getPlainBody().split(/\r?\n/).slice(0, 40).join('\n');
      issueFuehren_(repo, titel, 'Aus dem Signal-Digest:\n\n' + auszug + '\n', testlauf, protokoll);
    });

    if (ergebnis.neuePRs.length > 0) {
      protokoll.push('PRs nur vermerkt (sind selbst GitHub-Objekte): ' + ergebnis.neuePRs.length);
    }
    if (!testlauf) thread.addLabel(label);
  });

  // Telegram-Gate: nur Produktion.
  produktionTreffer.forEach(function (ci) {
    var text = '🔴 [CTO-SIGNAL] CI rot auf ' + ci.branch + ': ' + ci.repo + ' > ' + ci.workflow;
    if (testlauf) anDaniel_('TESTLAUF – wäre Telegram', text);
    else telegram_(text);
  });

  var zusammenfassung = threads.length + ' Mails verarbeitet.\n' + protokoll.join('\n');
  if (testlauf) anDaniel_('Testlauf', zusammenfassung);
  return zusammenfassung;
}

/** Issue anlegen oder Kommentar anhängen (Dedupe über offene Issues). */
function issueFuehren_(repo, titel, body, testlauf, protokoll) {
  if (testlauf) { protokoll.push('TESTLAUF – Issue würde angelegt/aktualisiert: ' + titel); return; }
  var zielRepo = repo;
  try {
    var offen = offeneSignalIssues_(zielRepo);
    if (offen[titel] !== undefined) {
      issueKommentieren_(zielRepo, offen[titel], '+ (' + fmtJetzt_() + ')\n' + body);
      protokoll.push('Kommentiert: ' + titel + ' (#' + offen[titel] + ')');
    } else {
      var nummer = issueAnlegen_(zielRepo, titel, body);
      protokoll.push('Neu: ' + titel + ' (#' + nummer + ')');
    }
  } catch (e) {
    // Repo nicht beschreibbar? → Fallback-Repo, Repo im Titel behalten.
    if (String(e.message).indexOf('404') >= 0 || String(e.message).indexOf('403') >= 0) {
      var offen2 = offeneSignalIssues_(SIGNAL.REPO_FALLBACK);
      if (offen2[titel] === undefined) issueAnlegen_(SIGNAL.REPO_FALLBACK, titel, body);
      else issueKommentieren_(SIGNAL.REPO_FALLBACK, offen2[titel], '+ (' + fmtJetzt_() + ')\n' + body);
      protokoll.push('Fallback (' + SIGNAL.REPO_FALLBACK + '): ' + titel);
    } else {
      throw e;
    }
  }
}
