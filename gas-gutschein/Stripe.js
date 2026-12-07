/**
 * Stripe: nur lesen (Checkout Sessions des Gutschein-Payment-Links).
 * Der Key steht in der Script Property STRIPE_API_KEY (eingeschränkter Key, nur
 * „Checkout Sessions: Lesen“) und wird nie geloggt.
 */
function stripeGet_(pfad, query) {
  var key = prop_('STRIPE_API_KEY');
  if (!key) throw new Error('Script Property STRIPE_API_KEY fehlt.');
  var res = UrlFetchApp.fetch('https://api.stripe.com/v1' + pfad + (query ? '?' + query : ''), {
    method: 'get',
    headers: { Authorization: 'Bearer ' + key },
    muteHttpExceptions: true,
  });
  var code = res.getResponseCode();
  var body = res.getContentText();
  if (code !== 200) {
    var msg = '';
    try { msg = JSON.parse(body).error.message; } catch (e) { msg = String(body).slice(0, 120); }
    throw new Error('Stripe-Fehler ' + code + ': ' + msg);
  }
  return JSON.parse(body);
}

/** Abgeschlossene Checkout Sessions des Gutschein-Links der letzten LOOKBACK_TAGE Tage. */
function stripeSessions_(jetztSek) {
  var ab = jetztSek - GUTSCHEIN.LOOKBACK_TAGE * 86400;
  var alle = [];
  var danach = '';
  for (var seite = 0; seite < GUTSCHEIN.MAX_SEITEN; seite++) {
    var antwort = stripeGet_('/checkout/sessions', checkoutQuery_(GUTSCHEIN.PAYMENT_LINK_ID, ab, danach));
    var daten = antwort.data || [];
    alle = alle.concat(daten);
    if (!antwort.has_more || !daten.length) break;
    danach = daten[daten.length - 1].id;
  }
  return alle;
}
