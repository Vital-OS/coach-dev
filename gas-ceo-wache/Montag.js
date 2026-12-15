/**
 * 2) MONTAG-WOCHENKURS (Montag ~07:05): sammelt Daten, keine Priorisierung.
 * Quelle: offene GitHub-Issues in den Repos der GITHUB_OWNERS.
 * Die Priorität legt der CEO-Bot fest, die Zusammenstellung sortiert nur nach Nummer.
 */
function montagText_(jetzt) {
  var abschnitte = [];
  abschnitte.push(quelle_('GITHUB offene Issues (' + githubOwners_().join(', ') + ')', true, '', function () {
    var r = githubAlle_('is:issue is:open');
    var zeilen = ['Offen insgesamt: ' + r.total];
    begrenzt_(r.items.map(function (i) { return githubZeile_(i, jetzt); })).forEach(function (z) { zeilen.push(z); });
    return zeilen.concat(githubHinweise_(r));
  }));
  return abschnitte.join('\n\n');
}

function runMontagWochenkurs() {
  laufen_('runMontagWochenkurs', function () {
    var jetzt = new Date();
    anDaniel_('Montag-Wochenkurs KW ' + kalenderwoche_(ymdWien_(jetzt)) + ': Daten', 'Zusammenstellung, ' + datumLang_(jetzt) + '. Keine Priorisierung, nur Daten.\n\n' + montagText_(jetzt));
  });
}
