// Ablauf-Tests gegen nachgebaute Google-Dienste: TEST-/LIVE-Modus, Dedupe, Log, Fehlerfälle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['Config.js', 'Lib.js', 'Qr.js', 'Basis.js', 'Stripe.js', 'Gutschein.js', 'Setup.js'];

function umgebung({ props = {}, sessions = [], konto = 'nimmdaniel@gmail.com', stripeStatus = 200, zufall } = {}) {
  const st = { props: { ...props }, mails: [], sheets: [], fetches: [], sessions, pdfs: [], spur: [] };
  const sheetData = []; // Zeilen inkl. Kopf
  const sheet = {
    getParent: () => ({ getUrl: () => 'u' }),
    getLastRow: () => sheetData.length,
    appendRow: (r) => sheetData.push(r),
    getRange: (zeile, spalte, n, m) => ({
      getValue: () => (sheetData[zeile - 1] || [])[spalte - 1] || '',
      getValues: () => sheetData.slice(zeile - 1, zeile - 1 + n).map((r) => r.slice(spalte - 1, spalte - 1 + m).concat(Array(m).fill('')).slice(0, m)),
      setValue: (v) => {
        if (!sheetData[zeile - 1]) sheetData[zeile - 1] = [];
        sheetData[zeile - 1][spalte - 1] = v;
      },
    }),
  };
  st.sheetData = sheetData;
  const ctx = vm.createContext({
    console: { log() {}, error() {} },
    Date, Math, JSON, Object, Array, Error, parseInt, Number, String, RegExp, encodeURIComponent,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in st.props ? st.props[k] : null), setProperty: (k, v) => { st.props[k] = v; } }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => konto }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() { st.spur.push('release'); } }) },
    SpreadsheetApp: {
      openById: () => ({ getSheets: () => [sheet], getUrl: () => 'u', getId: () => 'sid' }),
      create: () => ({ getSheets: () => [sheet], getUrl: () => 'u', getId: () => 'sid-neu' }),
      flush: () => { st.spur.push('flush'); },
    },
    UrlFetchApp: {
      fetch: (url, opt) => {
        st.fetches.push({ url, opt });
        return { getResponseCode: () => stripeStatus, getContentText: () => JSON.stringify(stripeStatus === 200 ? { data: st.sessions, has_more: false } : { error: { message: 'Invalid API Key' } }) };
      },
    },
    HtmlService: { createTemplateFromFile: (n) => ({ getRawContent: () => readFileSync(path.join(dir, n + '.html'), 'utf8') }) },
    Utilities: {
      getUuid: () => randomUUID(),
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_a, s) => (zufall ? zufall() : [...createHash('sha256').update(String(s)).digest()].map((b) => (b > 127 ? b - 256 : b))),
      newBlob: (html, _t, name) => {
        const blob = { html, name, getAs() { return { setName(n) { st.pdfs.push({ html, name: n }); return { name: n }; } }; } };
        return blob;
      },
    },
    MailApp: {
      getRemainingDailyQuota: () => 100,
      sendEmail: (to, subject, body, opt) => st.mails.push({ to, subject, body, opt }),
    },
    ScriptApp: { getProjectTriggers: () => [] },
  });
  for (const f of FILES) vm.runInContext(readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
  return { ctx, st };
}

const s = (id, extra = {}) => ({
  id, status: 'complete', payment_status: 'paid', created: 1796000000, amount_total: 43000, currency: 'eur',
  customer_details: { email: `${id}@kaeufer.example`, name: 'Anna Beispiel' },
  custom_fields: [{ key: 'fuer', type: 'text', text: { value: 'Max Muster' } }, { key: 'von', type: 'text', text: { value: 'Anna' } }],
  ...extra,
});
const BASIS = { STRIPE_API_KEY: 'rk_test_geheim', DANIEL_EMAIL: 'daniel@example.com' };
const NR = /^TF-[2-9A-HJKMNP-Z]{6}$/;

test('TEST (Standard, MODE nicht gesetzt): Mail nur an Daniel, nie an den Käufer; einmal pro Kauf', () => {
  const { ctx, st } = umgebung({ props: BASIS, sessions: [s('cs_1'), s('cs_2')] });
  ctx.runGutscheine();
  assert.equal(st.mails.length, 2);
  for (const m of st.mails) {
    assert.equal(m.to, 'daniel@example.com');
    assert.equal(m.opt.cc, undefined);
    assert.equal(m.subject, '[TEST] ' + ctx.MAIL_BETREFF_);
    assert.equal(m.body, ctx.MAIL_TEXT_);
    assert.equal(m.opt.attachments.length, 1);
  }
  assert.ok(!st.mails.some((m) => /kaeufer\.example/.test(m.to)));
  assert.doesNotMatch(st.mails[0].body, /Gültig bis/);
  // Log: Kopf + 2 TEST-Zeilen, Nummern zufällig und verschieden, keine Frist
  assert.deepEqual([...st.sheetData[0]], ['Nummer', 'Stripe-Session', 'Käufer-Mail', 'Datum', 'Status', 'Gültig bis']);
  assert.equal(st.sheetData.length, 3);
  assert.match(st.sheetData[1][0], NR);
  assert.notEqual(st.sheetData[1][0], st.sheetData[2][0]);
  assert.equal(st.sheetData[1][4], 'TEST');
  assert.equal(st.sheetData[1][5], '');
  assert.equal(st.sheetData[2][5], '');
  // zweiter Lauf: nichts mehr
  ctx.runGutscheine();
  assert.equal(st.mails.length, 2);
  assert.equal(st.sheetData.length, 3);
  assert.equal(st.props.GUTSCHEIN_SHEET_ID, 'sid-neu');
});

test('LIVE: Käufer bekommt den Gutschein, Kopie an Daniel, Log LIVE, kein Doppelversand', () => {
  const { ctx, st } = umgebung({ props: { ...BASIS, MODE: 'LIVE' }, sessions: [s('cs_1')] });
  ctx.runGutscheine();
  assert.equal(st.mails.length, 1);
  const m = st.mails[0];
  assert.equal(m.to, 'cs_1@kaeufer.example');
  assert.equal(m.opt.cc, 'daniel@example.com');
  assert.equal(m.subject, ctx.MAIL_BETREFF_);
  assert.equal(m.body, ctx.MAIL_TEXT_);
  assert.match(m.opt.attachments[0].name, /^Gutschein-TF-[2-9A-HJKMNP-Z]{6}\.pdf$/);
  assert.equal(st.sheetData.length, 2);
  assert.equal(st.sheetData[1][4], 'LIVE');
  assert.equal(st.sheetData[1][1], 'cs_1');
  assert.equal(st.sheetData[1][2], 'cs_1@kaeufer.example');
  assert.equal(st.sheetData[1][5], '');
  // PDF enthält Für/Von aus Stripe und dieselbe Nummer wie Log und Mail
  assert.match(st.pdfs[0].html, /Max Muster/);
  assert.ok(st.pdfs[0].html.includes(st.sheetData[1][0]));
  assert.doesNotMatch(st.pdfs[0].html, /Gültig bis/); // GUELTIG_TAGE nicht gesetzt
  ctx.runGutscheine();
  assert.equal(st.mails.length, 1);
});

test('Wechsel TEST → LIVE: bereits getestete Käufe gehen jetzt live raus, mit neuer Nummer, alte bleibt im Log', () => {
  const { ctx, st } = umgebung({ props: BASIS, sessions: [s('cs_1')] });
  ctx.runGutscheine();
  const testNr = st.sheetData[1][0];
  st.props.MODE = 'LIVE';
  ctx.runGutscheine();
  assert.equal(st.mails.length, 2);
  assert.equal(st.mails[1].to, 'cs_1@kaeufer.example');
  assert.equal(st.sheetData.length, 3);
  assert.notEqual(st.sheetData[2][0], testNr);
});

test('Gültigkeit: leer und 0 lassen PDF-Zeile und Log-Spalte leer; eine positive Zahl bleibt', () => {
  const leer = umgebung({ props: { ...BASIS, MODE: 'LIVE', GUELTIG_TAGE: '' }, sessions: [s('cs_1')] });
  leer.ctx.runGutscheine();
  assert.doesNotMatch(leer.st.pdfs[0].html, /Gültig bis/);
  assert.equal(leer.st.sheetData[1][5], '');

  const nullTage = umgebung({ props: { ...BASIS, MODE: 'LIVE', GUELTIG_TAGE: '0' }, sessions: [s('cs_1')] });
  nullTage.ctx.runGutscheine();
  assert.doesNotMatch(nullTage.st.pdfs[0].html, /Gültig bis/);
  assert.equal(nullTage.st.sheetData[1][5], '');

  const { ctx, st } = umgebung({ props: { ...BASIS, MODE: 'LIVE', GUELTIG_TAGE: '365' }, sessions: [s('cs_1')] });
  ctx.runGutscheine();
  const bis = ctx.datumKurz_(ctx.gueltigBisTeile_(ctx.wienDatumTeile_(s('cs_1').created), '365'));
  assert.match(st.pdfs[0].html, /Gültig bis:/);
  assert.ok(st.pdfs[0].html.includes(ctx.datumLang_(ctx.gueltigBisTeile_(ctx.wienDatumTeile_(s('cs_1').created), '365'))));
  assert.equal(st.sheetData[1][5], bis);
});

test('Kollision im echten Ablauf: Zufallsquelle liefert erst eine vergebene, dann eine freie Nummer', () => {
  // Folge: 0 → TF-222222 (erste Session), dann nochmal 0 (Kollision), dann 1 → TF-333333
  const folgen = [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [1, 1, 1, 1, 1, 1]];
  let i = 0;
  const { ctx, st } = umgebung({ props: { ...BASIS, MODE: 'LIVE' }, sessions: [s('cs_1', { created: 1 }), s('cs_2', { created: 2 })], zufall: () => folgen[i++] });
  ctx.runGutscheine();
  assert.equal(st.sheetData[1][0], 'TF-222222');
  assert.equal(st.sheetData[2][0], 'TF-333333');
});

test('Versandfehler in LIVE: Nummer bleibt reserviert, Wiederholung nutzt dieselbe und verschickt dann genau einmal', () => {
  const { ctx, st } = umgebung({ props: { ...BASIS, MODE: 'LIVE' }, sessions: [s('cs_1')] });
  const original = ctx.MailApp.sendEmail;
  ctx.MailApp.sendEmail = () => { throw new Error('Mail kaputt'); };
  assert.throws(() => ctx.runGutscheine(), /fehlgeschlagen/);
  assert.equal(st.sheetData[1][4], 'RESERVIERT');
  const nr = st.sheetData[1][0];
  ctx.MailApp.sendEmail = original;
  ctx.runGutscheine();
  assert.equal(st.mails.length, 1);
  assert.ok(st.pdfs[0].html.includes(nr));
  assert.equal(st.mails[0].subject, ctx.MAIL_BETREFF_);
  assert.equal(st.mails[0].body, ctx.MAIL_TEXT_);
  assert.equal(st.sheetData.length, 2);
  assert.equal(st.sheetData[1][4], 'LIVE');
});

test('LIVE ohne Käufer-Mail: nur Daniel, mit Hinweis', () => {
  const { ctx, st } = umgebung({ props: { ...BASIS, MODE: 'LIVE' }, sessions: [s('cs_1', { customer_details: { email: null, name: null } })] });
  ctx.runGutscheine();
  assert.equal(st.mails[0].to, 'daniel@example.com');
  assert.match(st.mails[0].subject, /ohne Käufer-E-Mail/);
});

test('LIVE unter falschem Google-Konto: Abbruch, nichts verschickt, nichts geloggt', () => {
  const { ctx, st } = umgebung({ props: { ...BASIS, MODE: 'LIVE' }, sessions: [s('cs_1')], konto: 'nimmsel23@gmail.com' });
  assert.throws(() => ctx.runGutscheine(), /nicht unter nimmdaniel@gmail\.com|nicht unter/);
  assert.equal(st.mails.length, 0);
  assert.equal(st.fetches.length, 0);
});

test('Nicht bezahlte Sessions und fehlende Properties', () => {
  const a = umgebung({ props: { ...BASIS, MODE: 'LIVE' }, sessions: [s('cs_1', { payment_status: 'unpaid' })] });
  a.ctx.runGutscheine();
  assert.equal(a.st.mails.length, 0);
  const b = umgebung({ props: { STRIPE_API_KEY: 'x' }, sessions: [s('cs_1')] });
  assert.throws(() => b.ctx.runGutscheine(), /DANIEL_EMAIL/);
  const c = umgebung({ props: { DANIEL_EMAIL: 'd@example.com' }, sessions: [s('cs_1')] });
  assert.throws(() => c.ctx.runGutscheine(), /STRIPE_API_KEY/);
  assert.equal(c.st.mails.length, 0);
});

test('Stripe-Fehler: klare Meldung ohne Key; Anfrage mit Bearer-Header, nur lesend, richtiger Link', () => {
  const { ctx, st } = umgebung({ props: BASIS, stripeStatus: 401 });
  assert.throws(() => ctx.runGutscheine(), (e) => /Stripe-Fehler 401: Invalid API Key/.test(e.message) && !/rk_test_geheim/.test(e.message));
  const f = st.fetches[0];
  assert.equal(f.opt.method, 'get');
  assert.equal(f.opt.headers.Authorization, 'Bearer rk_test_geheim');
  assert.match(f.url, /^https:\/\/api\.stripe\.com\/v1\/checkout\/sessions\?payment_link=plink_1Ugs8LQbZKk8eFMu44Y9igdS&status=complete/);
});

test('nach dem Lock: Session steht schon im Log → keine zweite Mail; Flush liegt vor der Lock-Freigabe', () => {
  const { ctx, st } = umgebung({ props: { ...BASIS, MODE: 'LIVE' }, sessions: [s('cs_1')] });
  const origLesen = ctx.logLesen_;
  let lesungen = 0;
  ctx.logLesen_ = (sheet) => {
    const log = origLesen(sheet);
    lesungen += 1;
    // Erster Lesezugriff (vor der Auswahl) ist leer. Der Prüfgang nach dem Lock sieht die Session.
    if (lesungen >= 2) log.live.cs_1 = true;
    return log;
  };
  ctx.runGutscheine();
  assert.ok(lesungen >= 2);
  assert.equal(st.mails.length, 0);
  assert.equal(st.sheetData.filter((z) => z[1] === 'cs_1').length, 0);
  const frei = st.spur.lastIndexOf('release');
  assert.ok(frei > 0);
  assert.ok(st.spur.slice(0, frei).includes('flush'));
  assert.equal(st.spur.indexOf('release'), frei);
});

test('LIVE-Schreibvorgang: Flush der Log-Zeile, bevor das Lock frei wird', () => {
  const { ctx, st } = umgebung({ props: { ...BASIS, MODE: 'LIVE' }, sessions: [s('cs_1')] });
  ctx.runGutscheine();
  const frei = st.spur.lastIndexOf('release');
  const flushes = st.spur.map((e, i) => (e === 'flush' ? i : -1)).filter((i) => i >= 0 && i < frei);
  assert.ok(flushes.length >= 2); // RESERVIERT und LIVE, plus der Flush in finally
  assert.equal(st.sheetData[1][4], 'LIVE');
  assert.equal(st.spur[frei], 'release');
  assert.ok(st.spur.slice(frei + 1).every((e) => e !== 'flush'));
});

test('einrichtungPruefen: leeres oder 0 GUELTIG_TAGE ist keine Warnung', () => {
  for (const wert of [undefined, '', '0']) {
    const props = { ...BASIS };
    if (wert !== undefined) props.GUELTIG_TAGE = wert;
    const lines = [];
    const { ctx } = umgebung({ props });
    ctx.console.log = (s) => lines.push(String(s));
    ctx.einrichtungPruefen();
    assert.equal(lines.find((l) => l.startsWith('GUELTIG_TAGE')), 'GUELTIG_TAGE: leer (Standard: keine Gültigkeit)');
    assert.doesNotMatch(lines.join('\n'), /FEHLT|ACHTUNG|Warnung/);
  }
});

test('testGutschein: nur an Daniel, unabhängig von MODE, ohne Log und ohne Stripe', () => {
  const { ctx, st } = umgebung({ props: { DANIEL_EMAIL: 'daniel@example.com', MODE: 'LIVE' } });
  ctx.testGutschein();
  assert.equal(st.mails.length, 1);
  assert.equal(st.mails[0].to, 'daniel@example.com');
  assert.match(st.mails[0].subject, /^\[TEST\]/);
  assert.equal(st.sheetData.length, 0);
  assert.equal(st.fetches.length, 0);
  assert.match(st.pdfs[0].html, /Max Muster/);
});
