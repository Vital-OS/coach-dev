/**
 * 3) MITTWOCH-PIPELINE (Mittwoch ~09:00): Lead-Daten aus Calendly, Stripe, PayPal und GitHub-Issues.
 * Nur Zählungen und Summen der letzten 7 Tage, keine Namen und keine Adressen. Nichts wird geschätzt.
 */
function mittwochText_(jetzt) {
  var seit = vorTagen_(CEO_WACHE.TAGE_RUECKBLICK, jetzt);
  var bis = nachTagen_(CEO_WACHE.CALENDLY_VORAUS_TAGE, jetzt);
  var abschnitte = [];

  abschnitte.push(quelle_('CALENDLY', calendlyAktiv_(), 'CALENDLY_TOKEN fehlt', function () {
    var termine = calendlyTermine_(seit, bis);
    var neu = termine.filter(function (t) { return new Date(t.created) >= seit; });
    var zukunft = termine.filter(function (t) { return new Date(t.start) >= jetzt; });
    var zeilen = [
      'Neu gebucht in den letzten ' + CEO_WACHE.TAGE_RUECKBLICK + ' Tagen: ' + neu.length,
      'Anstehend in den nächsten ' + CEO_WACHE.CALENDLY_VORAUS_TAGE + ' Tagen: ' + zukunft.length,
    ];
    var proArt = {};
    zukunft.forEach(function (t) { proArt[t.name] = (proArt[t.name] || 0) + 1; });
    Object.keys(proArt).sort().forEach(function (n) { zeilen.push('  ' + n + ': ' + proArt[n]); });
    begrenzt_(zukunft.map(function (t) { return '• ' + Utilities.formatDate(new Date(t.start), CEO_WACHE.ZEITZONE, 'EEE dd.MM. HH:mm') + '  ' + t.name; }), 15)
      .forEach(function (z) { zeilen.push(z); });
    return zeilen;
  }));

  abschnitte.push(quelle_('STRIPE (letzte ' + CEO_WACHE.TAGE_RUECKBLICK + ' Tage)', stripeAktiv_(), 'STRIPE_API_KEY fehlt', function () {
    var z = stripeZahlungen_(seit);
    return ['Bezahlte Zahlungen: ' + z.anzahl + ' von ' + z.zahlende + ' Zahlenden, Summe ' + summeText_(z.summen) + ' (abzüglich Erstattungen)',
      'Neue Stripe-Kunden: ' + stripeNeueKunden_(seit)];
  }));

  abschnitte.push(quelle_('PAYPAL (letzte ' + CEO_WACHE.TAGE_RUECKBLICK + ' Tage)', paypalAktiv_(), 'PAYPAL_CLIENT_ID und PAYPAL_CLIENT_SECRET fehlen', function () {
    var z = paypalZahlungen_(seit);
    return ['Eingegangene Zahlungen: ' + z.anzahl + ' von ' + z.zahlende + ' Zahlenden, Summe ' + summeText_(z.summen) + ' (brutto, vor Gebühren)'];
  }));

  abschnitte.push(quelle_('GITHUB Leads (Label „' + leadLabel_() + '“, ' + githubOwners_().join(', ') + ')', true, '', function () {
    var r = githubLeads_();
    var neu = r.items.filter(function (i) { return new Date(i.created_at) >= seit; });
    var zeilen = ['Offen mit Label: ' + r.total + ', davon neu in ' + CEO_WACHE.TAGE_RUECKBLICK + ' Tagen: ' + neu.length];
    var sortiert = r.items.slice().sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
    begrenzt_(sortiert.map(function (i) { return githubZeile_(i, jetzt); }), 15).forEach(function (z) { zeilen.push(z); });
    return zeilen.concat(githubHinweise_(r));
  }));
  return abschnitte.join('\n\n');
}

function runMittwochPipeline() {
  laufen_('runMittwochPipeline', function () {
    var jetzt = new Date();
    anDaniel_('Mittwoch-Pipeline: Lead-Daten', 'Zusammenstellung, ' + datumLang_(jetzt) + '. Nur Zählungen und Summen, keine Priorisierung.\n\n' + mittwochText_(jetzt));
  });
}
