// Tests für die reinen Hilfsfunktionen des Gutschein-Generators (ohne Google-Dienste).
// Ausführen: node --test 'gas-gutschein/tests/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({});
for (const f of ['Config.js', 'Lib.js', 'Qr.js']) vm.runInContext(readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
const g = ctx;
const vorlage = readFileSync(path.join(dir, 'Gutschein.html'), 'utf8');
const sysBytes = () => [...randomBytes(32)];
const QR = g.QR_PNG_BASE64;

test('alle Skriptdateien sind gültiges JavaScript', () => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    assert.doesNotThrow(() => new vm.Script(readFileSync(path.join(dir, f), 'utf8'), { filename: f }), f);
  }
});

test('Zeichensatz: 31 Zeichen, nie 0 O 1 I L, keine Doppelten', () => {
  const z = g.NUMMER_ZEICHENSATZ_;
  assert.equal(z.length, 31);
  assert.equal(new Set(z).size, 31);
  assert.doesNotMatch(z, /[01OIL]/);
  assert.match(z, /^[2-9A-Z]+$/);
});

test('Code hat genau 6 Zeichen aus dem Zeichensatz (sichere Quelle, 2000 Stück)', () => {
  const re = new RegExp('^[' + g.NUMMER_ZEICHENSATZ_ + ']{6}$');
  for (let i = 0; i < 2000; i++) assert.match(g.zufallsCode_(sysBytes, 6), re);
});

test('Zufallsverteilung: alle 31 Zeichen kommen vor, keines dominiert', () => {
  const zaehler = {};
  for (let i = 0; i < 6000; i++) for (const c of g.zufallsCode_(sysBytes, 6)) zaehler[c] = (zaehler[c] || 0) + 1;
  assert.equal(Object.keys(zaehler).length, 31);
  const erwartet = (6000 * 6) / 31; // ≈ 1161
  for (const n of Object.values(zaehler)) assert.ok(n > erwartet * 0.8 && n < erwartet * 1.2, String(n));
});

test('Rejection Sampling: Bytes ≥ 248 werden verworfen, vorzeichenbehaftete Bytes funktionieren', () => {
  // 255 und 250 werden verworfen; -1 (=255) auch; 0→'2', 1→'3', 30→'Z', 31→'2'
  const quelle = [[255, 250, -1, 0, 1, 30, 31, 247]];
  const code = g.zufallsCode_(() => quelle[0], 5);
  assert.equal(code, '23Z2' + g.NUMMER_ZEICHENSATZ_[247 % 31]);
});

test('Quelle ohne brauchbare Bytes bricht ab statt endlos zu laufen', () => {
  assert.throws(() => g.zufallsCode_(() => [255, 255], 6), /Zufallsquelle/);
});

test('Nummer: Präfix TF-, nicht fortlaufend, nicht ableitbar', () => {
  const vorhanden = {};
  const nrn = [];
  for (let i = 0; i < 200; i++) {
    const n = g.neueNummer_('TF-', 6, vorhanden, sysBytes);
    assert.match(n, /^TF-[2-9A-HJKMNP-Z]{6}$/);
    vorhanden[n] = true;
    nrn.push(n);
  }
  assert.equal(new Set(nrn).size, 200);
  assert.ok(!nrn.some((n) => /^TF-0+\d$/.test(n)));
});

test('Kollision: bei Treffer im Log wird neu gewürfelt', () => {
  // erste Bytefolge ergibt TF-222222, zweite TF-333333
  const folgen = [[0, 0, 0, 0, 0, 0], [1, 1, 1, 1, 1, 1]];
  let i = 0;
  const n = g.neueNummer_('TF-', 6, { 'TF-222222': true }, () => folgen[i++]);
  assert.equal(n, 'TF-333333');
  assert.equal(i, 2);
});

test('Kollision: dauerhafte Treffer geben eine klare Fehlermeldung (100 Versuche)', () => {
  let aufrufe = 0;
  assert.throws(() => g.neueNummer_('TF-', 6, { 'TF-222222': true }, () => { aufrufe++; return [0, 0, 0, 0, 0, 0]; }), /Keine freie/);
  assert.equal(aufrufe, 100);
});

test('Log auswerten: Nummern, LIVE-, TEST- und RESERVIERT-Sessions', () => {
  const l = g.logAuswerten_([
    ['TF-AAAAAA', 'cs_1', 'a@x.at', '06.12.2026', 'LIVE'],
    ['TF-BBBBBB', 'cs_2', 'b@x.at', '06.12.2026', 'TEST'],
    ['TF-CCCCCC', 'cs_3', 'c@x.at', '06.12.2026', 'RESERVIERT'],
    ['', '', '', '', ''],
  ]);
  assert.deepEqual([...Object.keys(l.nummern)].sort(), ['TF-AAAAAA', 'TF-BBBBBB', 'TF-CCCCCC']);
  assert.ok(l.live.cs_1 && !l.live.cs_2 && !l.live.cs_3);
  assert.ok(l.test.cs_2);
  assert.deepEqual({ ...l.reserviert.cs_3 }, { nummer: 'TF-CCCCCC', zeile: 4 });
});

test('Zellen aus Fremddaten werden nie zur Formel', () => {
  assert.equal(g.zelleSicher_('=HYPERLINK("x")'), "'=HYPERLINK(\"x\")");
  assert.equal(g.zelleSicher_('+43 1'), "'+43 1");
  assert.equal(g.zelleSicher_('anna@example.com'), 'anna@example.com');
});

test('Vorlage: alle Felder gefüllt, HTML wird escaped, keine Platzhalter übrig', () => {
  const html = g.vorlageFuellen_(vorlage, { fuer: 'Max <b>Muster</b>', von: 'Anna & Co', nummer: 'TF-7KQ4RX', datum: '6. Dezember 2026', gueltig_bis: '6. Juni 2027', qr_png: QR });
  assert.match(html, /Max &lt;b&gt;Muster&lt;\/b&gt;/);
  assert.match(html, /Anna &amp; Co/);
  assert.match(html, /TF-7KQ4RX/);
  assert.match(html, /Gültig bis:/);
  assert.doesNotMatch(html, /\{\{|<!--FELD/);
  assert.match(html, new RegExp('data:image/png;base64,' + QR.slice(0, 20)));
});

test('Vorlage: leere Für, Von und Gültig bis fallen komplett weg – nichts wird erfunden', () => {
  const html = g.vorlageFuellen_(vorlage, { fuer: '  ', von: '', nummer: 'TF-7KQ4RX', datum: '6. Dezember 2026', gueltig_bis: '', qr_png: QR });
  assert.doesNotMatch(html, /Für:|Von:|Gültig bis:/);
  assert.match(html, /Gutschein-Nr\.:/);
  assert.match(html, /Ausgestellt am:/);
});

test('Vorlage: Nummer und Datum sind Pflicht', () => {
  assert.throws(() => g.vorlageFuellen_(vorlage, { nummer: '', datum: 'x', qr_png: QR }), /Pflichtfeld/);
  assert.throws(() => g.vorlageFuellen_(vorlage, { nummer: 'TF-X', datum: '', qr_png: QR }), /Pflichtfeld/);
});

test('QR-Code ist ein PNG', () => {
  assert.equal(Buffer.from(QR, 'base64').subarray(1, 4).toString(), 'PNG');
});

test('Datum in Wiener Zeit inkl. Sommerzeit, Gültig bis', () => {
  // 2026-12-06 22:30 UTC = 23:30 Wien (UTC+1)
  assert.equal(g.datumLang_(g.wienDatumTeile_(Date.UTC(2026, 11, 6, 22, 30) / 1000)), '6. Dezember 2026');
  // 23:30 UTC am 6.12. = 00:30 am 7.12. in Wien
  assert.equal(g.datumKurz_(g.wienDatumTeile_(Date.UTC(2026, 11, 6, 23, 30) / 1000)), '07.12.2026');
  // Sommer: 2026-07-14 22:30 UTC = 00:30 am 15.7. (UTC+2)
  assert.equal(g.datumKurz_(g.wienDatumTeile_(Date.UTC(2026, 6, 14, 22, 30) / 1000)), '15.07.2026');
  // Umstellung 2026: 29.3. 01:00 UTC
  assert.equal(g.wienOffsetStunden_(Date.UTC(2026, 2, 29, 0, 59)), 1);
  assert.equal(g.wienOffsetStunden_(Date.UTC(2026, 2, 29, 1, 0)), 2);
  assert.equal(g.wienOffsetStunden_(Date.UTC(2026, 9, 25, 1, 0)), 1);
  const t = { j: 2026, m: 12, t: 6 };
  assert.equal(g.datumLang_(g.gueltigBisTeile_(t, '90')), '6. März 2027');
  assert.equal(g.gueltigBisTeile_(t, ''), null);
  assert.equal(g.gueltigBisTeile_(t, 'abc'), null);
  assert.equal(g.gueltigBisTeile_(t, '0'), null);
});

const session = (id, extra = {}) => ({
  id, status: 'complete', payment_status: 'paid', created: 1796000000, amount_total: 43000, currency: 'eur',
  customer_details: { email: 'anna@example.com', name: 'Anna Beispiel' },
  custom_fields: [{ key: 'fuer', type: 'text', text: { value: ' Max  Muster ' } }, { key: 'von', type: 'text', text: { value: null } }],
  ...extra,
});

test('Session → Gutschein: Zusatzfelder, Käufer, nur bezahlte', () => {
  const x = g.sessionZuGutschein_(session('cs_1'), g.GUTSCHEIN);
  assert.equal(x.fuer, 'Max Muster');
  assert.equal(x.von, '');
  assert.equal(x.email, 'anna@example.com');
  assert.equal(x.betragCent, 43000);
  assert.equal(g.sessionZuGutschein_(session('cs_2', { payment_status: 'unpaid' }), g.GUTSCHEIN), null);
  assert.equal(g.sessionZuGutschein_(session('cs_3', { payment_status: 'no_payment_required' }), g.GUTSCHEIN), null);
  assert.equal(g.sessionZuGutschein_(session('cs_4', { status: 'open' }), g.GUTSCHEIN), null);
  const ohne = g.sessionZuGutschein_(session('cs_5', { custom_fields: undefined }), g.GUTSCHEIN);
  assert.equal(ohne.fuer, '');
});

test('Dedupe: Erledigte raus, Doppelte raus, älteste zuerst', () => {
  const liste = [session('cs_c', { created: 30 }), session('cs_a', { created: 10 }), session('cs_a', { created: 10 }), session('cs_b', { created: 20 }), session('cs_x', { payment_status: 'unpaid' })];
  const neu = g.neueGutscheine_(liste, g.GUTSCHEIN, (id) => id === 'cs_b');
  assert.deepEqual([...neu.map((n) => n.sessionId)], ['cs_a', 'cs_c']);
});

test('Stripe-Abfrage: Payment Link, nur abgeschlossene, Seite, Startzeit', () => {
  const q = g.checkoutQuery_('plink_1', 1700000000, '');
  assert.equal(q, 'payment_link=plink_1&status=complete&limit=100&created%5Bgte%5D=1700000000');
  assert.match(g.checkoutQuery_('plink_1', 1, 'cs_9'), /&starting_after=cs_9$/);
  assert.equal(g.GUTSCHEIN.PAYMENT_LINK_ID, 'plink_1Ugs8LQbZKk8eFMu44Y9igdS');
});

test('Käufer-Mail: exakter Betreff und Text, TEST nur mit Präfix', () => {
  const text = [
    'Hallo,',
    '',
    'danke für deinen Kauf. Im Anhang findest du den Gutschein für THE FIRE 4x4 TRANSFORMATION BLUEPRINT (Basis) als PDF, zum Ausdrucken oder Weiterleiten.',
    '',
    'So wird er eingelöst: Den QR-Code im PDF scannen und ein kostenloses 20-Minuten-Erstgespräch buchen. Dort besprechen wir den Start.',
    '',
    'Fragen? Einfach auf diese Mail antworten.',
    '',
    'Daniel',
  ].join('\n');
  const gutsch = { email: 'anna@example.com', name: 'Anna Beispiel' };
  assert.equal(g.MAIL_TEXT_, text);
  assert.equal(g.mailText_(gutsch, 'TF-7KQ4RX', { test: false }), text);
  assert.equal(g.mailText_(gutsch, 'TF-7KQ4RX', { test: true }), text);
  assert.equal(g.mailBetreff_('TF-7KQ4RX', { test: false, ohneKaeufer: false }, gutsch), 'Dein Gutschein für THE FIRE 4x4 TRANSFORMATION BLUEPRINT');
  assert.equal(g.mailBetreff_('TF-7KQ4RX', { test: true, ohneKaeufer: false }, gutsch), '[TEST] Dein Gutschein für THE FIRE 4x4 TRANSFORMATION BLUEPRINT');
  assert.doesNotMatch(text, /Gültig bis|TF-/);
});

test('Empfänger: TEST nur Daniel, LIVE Käufer mit Kopie, LIVE ohne Käufer-Mail nur Daniel', () => {
  const gu = { email: 'anna@example.com' };
  assert.deepEqual({ ...g.empfaengerWaehlen_('TEST', gu, 'd@x.at') }, { to: 'd@x.at', cc: '', test: true, ohneKaeufer: false });
  assert.deepEqual({ ...g.empfaengerWaehlen_('LIVE', gu, 'd@x.at') }, { to: 'anna@example.com', cc: 'd@x.at', test: false, ohneKaeufer: false });
  assert.deepEqual({ ...g.empfaengerWaehlen_('LIVE', { email: '' }, 'd@x.at') }, { to: 'd@x.at', cc: '', test: false, ohneKaeufer: true });
  assert.equal(g.modus_Normalisieren_(''), 'TEST');
  assert.equal(g.modus_Normalisieren_('live'), 'LIVE');
  assert.equal(g.modus_Normalisieren_('LIVE '), 'LIVE');
  assert.equal(g.modus_Normalisieren_('yes'), 'TEST');
  assert.equal(g.istEmail_('a@b.at, c@d.at'), false);
});
