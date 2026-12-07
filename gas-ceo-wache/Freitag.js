/**
 * 5) FREITAG-WOCHENBILANZ (Freitag ~07:05): Zahlungen, veröffentlichter Content, Issue-Status der letzten 7 Tage.
 * „Zahlende“ werden je System gezählt und nicht zusammengeführt: Das Skript kennt keine Personen
 * und erfindet keine Schnittmenge. Banküberweisungen stehen nur in der Rechnungsliste (optional).
 */
function freitagText_(jetzt) {
  var seit = vorTagen_(CEO_WACHE.TAGE_RUECKBLICK, jetzt);
  var seitYmd = ymdWien_(seit);
  var heuteYmd = ymdWien_(jetzt);
  var abschnitte = [];

  var zahlen = [];
  zahlen.push(quelle_('ZAHLENDE KLIENTEN UND UMSATZ: Stripe', stripeAktiv_(), 'STRIPE_API_KEY fehlt', function () {
    var z = stripeZahlungen_(seit);
    return [z.zahlende + ' Zahlende, ' + z.anzahl + ' Zahlungen, ' + summeText_(z.summen) + ' (abzüglich Erstattungen)'];
  }));
  zahlen.push(quelle_('PayPal', paypalAktiv_(), 'PAYPAL_CLIENT_ID und PAYPAL_CLIENT_SECRET fehlen', function () {
    var z = paypalZahlungen_(seit);
    return [z.zahlende + ' Zahlende, ' + z.anzahl + ' Zahlungen, ' + summeText_(z.summen) + ' (brutto, vor Gebühren)'];
  }));
  zahlen.push(quelle_('Rechnungsliste (Überweisungen)', rechnungslisteAktiv_(), 'RECHNUNGSLISTE_SHEET_ID fehlt', function () {
    var s = rechnungsSummen_(rechnungslisteZeilen_(), seitYmd, heuteYmd);
    return [s.bezahlt + ' Rechnungen bezahlt, ' + euro_(s.summe) + '; noch offen: ' + s.offen + ' (' + euro_(s.offenSumme) + ')'];
  }));
  abschnitte.push(zahlen.join('\n\n') + '\n(Zahlende sind je System gezählt und nicht dedupliziert.)');

  abschnitte.push(quelle_('VERÖFFENTLICHTER CONTENT (Buffer, seit ' + seitYmd + ')', bufferAktiv_(), 'BUFFER_API_KEY fehlt', function () {
    var orgId = bufferOrgId_();
    var kanaele = bufferKanaele_(orgId);
    var namen = {};
    kanaele.forEach(function (k) { namen[k.id] = (k.service || '') + ' ' + (k.displayName || k.name || ''); });
    var posts = bufferGesendet_(orgId, seit.toISOString()).filter(function (p) {
      var z = postZeit_(p);
      return z && ymdWien_(new Date(z)) >= seitYmd && ymdWien_(new Date(z)) <= heuteYmd;
    });
    var proKanal = {};
    posts.forEach(function (p) { proKanal[p.channelId] = (proKanal[p.channelId] || 0) + 1; });
    var zeilen = ['Gesendet insgesamt: ' + posts.length + ', davon mit Video: ' + posts.filter(postHatVideo_).length];
    Object.keys(proKanal).forEach(function (id) { zeilen.push('  ' + (namen[id] || id).trim() + ': ' + proKanal[id]); });
    begrenzt_(posts.map(function (p) {
      return '• ' + datumKurz_(new Date(postZeit_(p))) + ' ' + (namen[p.channelId] || p.channelService) + (postHatVideo_(p) ? ' [Video]' : '') +
        ': ' + kuerzen_(p.text, 70) + (p.externalLink ? ' ' + p.externalLink : '');
    }), 20).forEach(function (z) { zeilen.push(z); });
    return zeilen;
  }));

  abschnitte.push(quelle_('ISSUE-STATUS GitHub (' + githubOwners_().join(', ') + ')', true, '', function () {
    var offen = githubAlle_('is:issue is:open');
    var neu = githubAlle_('is:issue created:>=' + seitYmd);
    var zu = githubAlle_('is:issue is:closed closed:>=' + seitYmd);
    var merged = githubAlle_('is:pr is:merged merged:>=' + seitYmd);
    var offenePr = githubAlle_('is:pr is:open');
    return ['Issues: ' + offen.total + ' offen, ' + neu.total + ' neu, ' + zu.total + ' geschlossen (seit ' + seitYmd + ')',
      'PRs: ' + offenePr.total + ' offen, ' + merged.total + ' gemergt (seit ' + seitYmd + ')'].concat(githubHinweise_(offen));
  }));

  abschnitte.push(quelle_('ISSUE-STATUS Linear ' + linearTeam_(), linearAktiv_(), 'LINEAR_API_KEY fehlt', function () {
    var offene = linearOffene_();
    var erledigt = linearErledigtSeit_(seit.toISOString());
    return ['Offen: ' + offene.length + ', erledigt seit ' + seitYmd + ': ' + erledigt.length];
  }));
  return abschnitte.join('\n\n');
}

function runFreitagWochenbilanz() {
  laufen_('runFreitagWochenbilanz', function () {
    var jetzt = new Date();
    anDaniel_('Freitag-Wochenbilanz KW ' + kalenderwoche_(ymdWien_(jetzt)), 'Zusammenstellung der letzten ' + CEO_WACHE.TAGE_RUECKBLICK + ' Tage bis ' + datumLang_(jetzt) +
      '. Nur gemessene Werte, nichts geschätzt.\n\n' + freitagText_(jetzt));
  });
}
