/**
 * Stripe, PayPal, Calendly, Rechnungsliste: nur lesen, nur Zählungen und Summen.
 * Keine Namen oder E-Mail-Adressen in den Ergebnissen.
 */

/* ---------- Stripe (eingeschränkter Key: Charges lesen, Customers lesen) ---------- */

function stripeAktiv_() {
  return !!prop_('STRIPE_API_KEY');
}

function stripeListe_(pfad, params) {
  var alle = [];
  var after = null;
  for (var seite = 0; seite < CEO_WACHE.MAX_SEITEN; seite++) {
    var p = {};
    Object.keys(params).forEach(function (k) { p[k] = params[k]; });
    p.limit = 100;
    if (after) p.starting_after = after;
    var json = httpJson_('Stripe', 'https://api.stripe.com/v1/' + pfad + '?' + queryString_(p), {
      headers: { Authorization: 'Bearer ' + prop_('STRIPE_API_KEY') },
    });
    alle = alle.concat(json.data || []);
    if (!json.has_more || !json.data.length) break;
    after = json.data[json.data.length - 1].id;
  }
  return alle;
}

/** Bezahlte Charges seit `seit`: Anzahl, Zahlende (verschieden gezählt), Summe je Währung abzüglich Erstattungen. */
function stripeZahlungen_(seit) {
  var charges = stripeListe_('charges', { 'created[gte]': Math.floor(seit.getTime() / 1000) })
    .filter(function (c) { return c.paid && c.status === 'succeeded'; });
  var zahlende = {};
  var posten = charges.map(function (c) {
    zahlende[c.customer || String((c.billing_details && c.billing_details.email) || '').toLowerCase() || c.id] = true;
    return { betrag: (c.amount - (c.amount_refunded || 0)) / 100, waehrung: c.currency };
  });
  return { anzahl: charges.length, zahlende: Object.keys(zahlende).length, summen: summeJeWaehrung_(posten) };
}

function stripeNeueKunden_(seit) {
  return stripeListe_('customers', { 'created[gte]': Math.floor(seit.getTime() / 1000) }).length;
}

/* ---------- PayPal (REST-App: Transaction Search muss in der App aktiviert sein) ---------- */

function paypalAktiv_() {
  return !!(prop_('PAYPAL_CLIENT_ID') && prop_('PAYPAL_CLIENT_SECRET'));
}

function paypalBasis_() {
  return cfg_('PAYPAL_ENV', 'live').toLowerCase() === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
}

function paypalToken_() {
  var json = httpJson_('PayPal', paypalBasis_() + '/v1/oauth2/token', {
    method: 'post',
    payload: 'grant_type=client_credentials',
    contentType: 'application/x-www-form-urlencoded',
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(prop_('PAYPAL_CLIENT_ID') + ':' + prop_('PAYPAL_CLIENT_SECRET')) },
  });
  if (!json.access_token) throw new Error('PayPal: kein Zugriffstoken erhalten');
  return json.access_token;
}

/** Eingegangene Zahlungen (positiv, Status S, Ereigniscode T00xx) seit `seit`, höchstens 31 Tage. */
function paypalZahlungen_(seit) {
  var token = paypalToken_();
  var ende = new Date();
  var posten = [];
  var zahlende = {};
  for (var seite = 1; seite <= CEO_WACHE.MAX_SEITEN; seite++) {
    var url = paypalBasis_() + '/v1/reporting/transactions?' + queryString_({
      start_date: seit.toISOString().replace(/\.\d{3}Z$/, 'Z'),
      end_date: ende.toISOString().replace(/\.\d{3}Z$/, 'Z'),
      fields: 'transaction_info,payer_info', page_size: 100, page: seite,
    });
    var json = httpJson_('PayPal', url, { headers: { Authorization: 'Bearer ' + token } });
    (json.transaction_details || []).forEach(function (t) {
      var ti = t.transaction_info || {};
      var wert = Number((ti.transaction_amount || {}).value);
      if (ti.transaction_status !== 'S' || !(wert > 0) || !/^T00/.test(String(ti.transaction_event_code || ''))) return;
      var payer = (t.payer_info || {}).email_address || (t.payer_info || {}).account_id || ti.transaction_id;
      zahlende[String(payer).toLowerCase()] = true;
      posten.push({ betrag: wert, waehrung: (ti.transaction_amount || {}).currency_code });
    });
    if (seite >= (json.total_pages || 1)) break;
  }
  return { anzahl: posten.length, zahlende: Object.keys(zahlende).length, summen: summeJeWaehrung_(posten) };
}

/* ---------- Calendly (persönlicher Zugriffstoken) ---------- */

function calendlyAktiv_() {
  return !!prop_('CALENDLY_TOKEN');
}

function calendlyAbfrage_(url) {
  return httpJson_('Calendly', url, { headers: { Authorization: 'Bearer ' + prop_('CALENDLY_TOKEN') } });
}

/** Termine zwischen von und bis (aktiv). Gibt [{name, start, created}] zurück, ohne Teilnehmerdaten. */
function calendlyTermine_(von, bis) {
  var me = calendlyAbfrage_('https://api.calendly.com/users/me');
  var url = 'https://api.calendly.com/scheduled_events?' + queryString_({
    user: me.resource.uri, min_start_time: von.toISOString(), max_start_time: bis.toISOString(),
    status: 'active', count: 100, sort: 'start_time:asc',
  });
  var out = [];
  for (var seite = 0; url && seite < CEO_WACHE.MAX_SEITEN; seite++) {
    var json = calendlyAbfrage_(url);
    (json.collection || []).forEach(function (e) { out.push({ name: e.name, start: e.start_time, created: e.created_at }); });
    url = json.pagination && json.pagination.next_page;
  }
  return out;
}

/* ---------- Rechnungsliste aus gas-buero (optional, nur Zählung) ---------- */

function rechnungslisteAktiv_() {
  return !!prop_('RECHNUNGSLISTE_SHEET_ID');
}

function rechnungslisteZeilen_() {
  var blatt = SpreadsheetApp.openById(prop_('RECHNUNGSLISTE_SHEET_ID')).getSheets()[0];
  return blatt.getDataRange().getValues();
}
