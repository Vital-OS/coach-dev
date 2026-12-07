// Tests für die reinen Hilfsfunktionen der Büro-Automatik (ohne Google-Dienste).
// Ausführen: node --test 'gas-buero/tests/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({});
for (const f of ['Config.js', 'Lib.js', 'QrCode.js']) vm.runInContext(readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
const g = ctx;

test('alle Skriptdateien sind gültiges JavaScript', () => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    assert.doesNotThrow(() => new vm.Script(readFileSync(path.join(dir, f), 'utf8'), { filename: f }), f);
  }
});

test('Rechnungsnummern laufen pro Jahr fortlaufend', () => {
  assert.equal(g.naechsteRechnungsnummer_(2026, []), '2026-001');
  assert.equal(g.naechsteRechnungsnummer_(2026, ['2026-001', '2026-007', '2025-099', '', 'MUSTER']), '2026-008');
  assert.equal(g.naechsteRechnungsnummer_(2027, ['2026-012']), '2027-001');
});

test('Beträge in deutschen und englischen Formaten', () => {
  assert.equal(g.betragAusText_('Zahlungseingang\nBetrag: EUR 420,00\nAuftraggeber: Max'), 420);
  assert.equal(g.betragAusText_('Gutschrift über 1.234,56 € erhalten'), 1234.56);
  assert.equal(g.betragAusText_('You received a payment of €90.00'), 90);
  assert.equal(g.betragAusText_('Amount paid: €1,250.00'), 1250);
  assert.equal(g.betragAusText_('Keine Zahl hier'), null);
});

test('Rechnungsnummer und Kontakt aus Mailtext', () => {
  assert.equal(g.rechnungsnummerAusText_('Verwendungszweck: Rechnung 2026-004'), '2026-004');
  const k = g.kontaktAusText_('Name: Erika Musterfrau\nInvitee Email: erika@example.com');
  assert.equal(k.name, 'Erika Musterfrau');
  assert.equal(k.email, 'erika@example.com');
});

test('Leistung und Fälligkeit', () => {
  const l = g.leistungErkennen_('Buchung THE FIRE 4x4', g.BUERO.LEISTUNGEN, g.BUERO.LEISTUNG_STANDARD);
  assert.equal(l.paket, true);
  const s = g.leistungErkennen_('Einzelstunde', g.BUERO.LEISTUNGEN, g.BUERO.LEISTUNG_STANDARD);
  assert.equal(s.paket, false);
  const d = new Date(2026, 11, 1);
  assert.equal(g.ymd_(g.faelligkeit_(d, true, 7)), '2026-12-01');
  assert.equal(g.ymd_(g.faelligkeit_(d, false, 7)), '2026-12-08');
});

test('überfällig erst nach mehr als 7 Tagen', () => {
  const heute = new Date(2026, 11, 20);
  const rows = [
    { nummer: '2026-001', status: 'offen', faellig: new Date(2026, 11, 13) }, // 7 Tage: noch nicht
    { nummer: '2026-002', status: 'offen', faellig: new Date(2026, 11, 12) }, // 8 Tage: melden
    { nummer: '2026-003', status: 'bezahlt', faellig: new Date(2026, 10, 1) },
  ];
  assert.deepEqual(g.ueberfaellige_(rows, heute, 7).map((r) => r.nummer), ['2026-002']);
});

test('erster Sonntag und Quartals-Sonntag', () => {
  assert.equal(g.istErsterSonntag_(new Date(2026, 11, 6)), true); // So 6.12.2026
  assert.equal(g.istErsterSonntag_(new Date(2026, 11, 13)), false);
  assert.equal(g.istQuartalsSonntag_(new Date(2026, 11, 6)), false);
  assert.equal(g.istQuartalsSonntag_(new Date(2027, 0, 3)), true); // So 3.1.2027
  assert.equal(g.kuJahr_(new Date(2027, 0, 3)), 2026);
});

test('Kleinunternehmer-Grenze warnt ab 70 %', () => {
  const rows = [{ betrag: 30000, status: 'bezahlt' }, { betrag: 8500, status: 'offen' }, { betrag: 9000, status: 'storniert' }];
  const u = g.umsatzSumme_(rows);
  assert.equal(u, 38500);
  assert.equal(g.kuAuswertung_(u, 55000, 0.7).warnen, true);
  assert.equal(g.kuAuswertung_(38000, 55000, 0.7).warnen, false);
});

test('Frist aus Behördenmail', () => {
  const heute = new Date(2026, 11, 1);
  const t = 'Ihre Beitragsvorschreibung vom 20.11.2026. Der Betrag ist fällig am 28.02.2027.';
  assert.equal(g.ymd_(g.fristAusText_(t, heute)), '2027-02-28');
  assert.equal(g.ymd_(g.fristAusText_('Abgabe bis 15. Februar 2027', heute)), '2027-02-15');
  assert.equal(g.fristAusText_('Bescheid vom 03.11.2026', heute), null);
});

test('EPC-QR-Payload und QR-Bild', () => {
  const p = g.epcPayload_({ bic: '', name: 'Daniel Nimmrichter', iban: 'AT61 1904 3002 3457 3201', betrag: 90, zweck: 'Rechnung 2026-001' });
  assert.deepEqual(p.split('\n'), ['BCD', '002', '1', 'SCT', '', 'Daniel Nimmrichter', 'AT611904300234573201', 'EUR90.00', '', '', 'Rechnung 2026-001']);
  g.qrcode.stringToBytes = g.qrcode.stringToBytesFuncs['UTF-8'];
  const qr = g.qrcode(0, 'M');
  qr.addData(p, 'Byte');
  qr.make();
  assert.match(qr.createDataURL(4, 8), /^data:image\/gif;base64,/);
});

test('Euro-Format', () => {
  assert.equal(g.formatEuro_(1234.5), '1.234,50 €');
  assert.equal(g.formatEuro_(90), '90,00 €');
});
