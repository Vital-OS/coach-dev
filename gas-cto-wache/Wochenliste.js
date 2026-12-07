/**
 * Montags 16:00 Europe/Vienna: Technik-Entscheidungen der letzten 7 Tage.
 * Markdown unter org/DECISIONS/ und cto/ im Repo DECISIONS_REPO (Standard nimmsel23/vos, Branch main).
 * Optional offene Linear-Issues mit Label Owner-Entscheidung.
 * Leere Woche: keine Mail.
 */
function wochenlisteTechnik() {
  laufen_('wochenlisteTechnik', wochenlisteTechnikLauf_);
}

function wochenlisteTechnikLauf_() {
  var repo = decisionsRepo_();
  var branch = decisionsBranch_();
  var seit = vorTagen_(CTO_WACHE.TAGE_RUECKBLICK).toISOString();
  var dateien = githubEntscheidungenSeit_(seit);
  var issues = [];
  if (linearAktiv_()) {
    try {
      issues = linearOwnerEntscheidungen_() || [];
    } catch (e) {
      console.error('Linear nicht lesbar: ' + maskieren_(e.message));
      if (!dateien.length) throw e;
      issues = [];
    }
  }
  var auswahl = wochenAuswahl_(dateien, issues, CTO_WACHE.MAX_PUNKTE);
  if (!auswahl.dateien.length && !auswahl.issues.length) {
    console.log('Keine Technik-Entscheidungen in den letzten ' + CTO_WACHE.TAGE_RUECKBLICK + ' Tagen. Keine Mail.');
    return;
  }
  anDaniel_(CTO_WACHE.BETREFF_WOCHE, wochenText_(auswahl, repo.voll, branch));
}
