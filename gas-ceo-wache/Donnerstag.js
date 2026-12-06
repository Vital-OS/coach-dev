/**
 * 4) DONNERSTAG-KURS-CHECK (Donnerstag ~16:00): offene Issues und PRs der Woche (GitHub).
 * Alle offenen PRs mit Alter, dazu offene Issues, die in den letzten 7 Tagen angelegt oder geändert wurden.
 */
function donnerstagText_(jetzt) {
  var seitYmd = ymdWien_(vorTagen_(CEO_WACHE.TAGE_RUECKBLICK, jetzt));
  var abschnitte = [];
  abschnitte.push(quelle_('GITHUB offene PRs (' + githubOwners_().join(', ') + ')', true, '', function () {
    var r = githubAlle_('is:pr is:open');
    var sortiert = r.items.sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
    var zeilen = ['Offen insgesamt: ' + r.total + ' (älteste zuerst)'];
    begrenzt_(sortiert.map(function (i) { return githubZeile_(i, jetzt); })).forEach(function (z) { zeilen.push(z); });
    return zeilen.concat(githubHinweise_(r));
  }));
  abschnitte.push(quelle_('GITHUB offene Issues, geändert seit ' + seitYmd, true, '', function () {
    var r = githubAlle_('is:issue is:open updated:>=' + seitYmd);
    var zeilen = ['Anzahl: ' + r.total];
    begrenzt_(r.items.map(function (i) { return githubZeile_(i, jetzt); })).forEach(function (z) { zeilen.push(z); });
    return zeilen.concat(githubHinweise_(r));
  }));
  return abschnitte.join('\n\n');
}

function runDonnerstagKursCheck() {
  laufen_('runDonnerstagKursCheck', function () {
    var jetzt = new Date();
    anDaniel_('Donnerstag-Kurs-Check: Issues und PRs', 'Zusammenstellung, ' + datumLang_(jetzt) + '. Keine Priorisierung, nur Daten.\n\n' + donnerstagText_(jetzt));
  });
}
