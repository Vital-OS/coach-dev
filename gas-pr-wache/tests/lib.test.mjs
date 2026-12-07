// Reine Hilfen der PR-Wache, ohne Google-Dienste.
// Ausführen: node --test 'gas-pr-wache/tests/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ URL });
const aus = (v) => JSON.parse(JSON.stringify(v));
for (const f of ['Config.js', 'Lib.js']) {
  vm.runInContext(readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
}
const g = ctx;

const gut = [
  'THE FIRE 4x4 TRANSFORMATION BLUEPRINT',
  'Präventiver Vitaltrainer.',
  'Sachlicher Rahmen über vier Wochen.',
  '[Preis nur nach Freigabe]',
  'Kontakt nur über willhaben-Nachrichten.',
].join('\n');

test('alle Skriptdateien sind gültiges JavaScript', () => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    assert.doesNotThrow(() => new vm.Script(readFileSync(path.join(dir, f), 'utf8'), { filename: f }), f);
  }
});

test('der Code veröffentlicht nichts und enthält keine Schlüssel', () => {
  const src = readdirSync(dir).filter((n) => n.endsWith('.js')).map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');
  assert.doesNotMatch(src, /ghp_|AIza|lin_api_|sk_live|sk-ant/i);
  assert.doesNotMatch(src, /buffer\.com|mybusiness|willhaben\.at/i);
  assert.doesNotMatch(src, /method:\s*'put'|method:\s*"PUT"/i);
  assert.match(src, /Owner: Nila West/);
  assert.match(src, /nicht eingerichtet/);
});

test('Preise aus dem Preisblatt und abweichende Beträge', () => {
  assert.deepEqual(aus(g.preiseFinden_('Einzelstunde 120 € und Block 1.080 €').map((p) => p.betrag)), [120, 1080]);
  assert.equal(g.preiseFinden_('€ 430')[0].bekannt, true);
  assert.equal(g.preiseFinden_('120,00 Euro')[0].betrag, 120);
  assert.equal(g.preiseFinden_('nur 90 €')[0].bekannt, false);
  assert.equal(g.preiseFinden_('vier Wochen, kein Betrag').length, 0);
});

test('öffentliche Preise brauchen eine Entscheidung, Repo-Preise nur bei Abweichung', () => {
  const oeffentlich = g.konsistenzBefunde_({ id: 'https://vitalos.at/', text: 'PT 120 € und sonst 90 €', oeffentlich: true, hit: false, impressum: false });
  assert.deepEqual(aus(oeffentlich.map((b) => b.regel).sort()), ['preis_falsch', 'preis_oeffentlich']);
  const repo = g.konsistenzBefunde_({ id: 'business/angebot/preise.md', text: 'PT 120 €', oeffentlich: false, hit: false, impressum: false });
  assert.equal(repo.length, 0);
  const repoFalsch = g.konsistenzBefunde_({ id: 'business/angebot/preise.md', text: 'Sonderpreis 99 €', oeffentlich: false, hit: false, impressum: false });
  assert.equal(repoFalsch[0].regel, 'preis_repo');
});

test('Kontakt, Ernährungsberater und Heilversprechen', () => {
  const text = 'Schreib an info@example.com. Ernährungsberaterin. Das heilt.';
  const regeln = g.konsistenzBefunde_({ id: 'seite', text, oeffentlich: true, hit: false, impressum: false }).map((b) => b.regel);
  assert.ok(regeln.includes('kontakt'));
  assert.ok(regeln.includes('ernaehrungsberater'));
  assert.ok(regeln.includes('heilversprechen'));
  const ok = g.konsistenzBefunde_({
    id: 'seite',
    text: 'Ernährungstrainer, Mail daniel@vitalos.at, Yoga und Qigong und Outdoor.',
    oeffentlich: true,
    hit: false,
    impressum: false,
  });
  assert.equal(ok.length, 0);
});

test('Yoga auf vitalos.at ist kein Befund, im THE-FIRE-Text schon', () => {
  const seite = g.konsistenzBefunde_({ id: 'https://vitalos.at/', text: 'Yoga, Qigong, Entspannung, Outdoor.', oeffentlich: true, hit: false, impressum: false });
  assert.equal(seite.length, 0);
  const fire = g.konsistenzBefunde_({ id: 'business/angebot/the-fire.md', text: 'Yoga am Abend.', oeffentlich: false, hit: true, impressum: false });
  assert.equal(fire[0].regel, 'hit_ton');
  assert.equal(g.istHitQuelle_('https://vitalos.at/angebot'), false);
  assert.equal(g.istHitQuelle_('business/produkt/the-fire.md'), true);
});

test('Impressum: Gewerbe, Adresse, Einkommen, Kontakt', () => {
  const voll = 'Gewerbe Trainingskonzepte. Beispielstraße 1, 1010 Wien. Kleinunternehmer. daniel@vitalos.at';
  assert.equal(g.impressumLuecken_(voll, 'https://vitalos.at/impressum').length, 0);
  const leer = g.impressumLuecken_('nur ein Satz', 'https://vitalos.at/impressum').map((b) => b.regel).sort();
  assert.deepEqual(aus(leer), ['impressum_adresse', 'impressum_einkommen', 'impressum_gewerbe', 'impressum_kontakt']);
  const ohne = g.konsistenzPruefen_([{ id: 'https://vitalos.at/', text: 'Start', oeffentlich: true, hit: false, impressum: false }]);
  assert.ok(ohne.some((b) => b.regel === 'impressum_fehlt'));
});

test('Ort nur bei Widerspruch', () => {
  const quellen = [
    { impressum: true, oeffentlich: true, text: 'Beispielstraße 1, 1010 Wien' },
    { impressum: false, oeffentlich: false, text: 'Training in Graz' },
  ];
  assert.equal(g.ortBefunde_(quellen)[0].regel, 'ort');
  quellen[1].text = 'Training in Wien';
  assert.equal(g.ortBefunde_(quellen).length, 0);
});

test('abgelehnte Befunde bleiben stumm, unveränderte höchstens alle 4 Wochen', () => {
  const befund = { id: 'b_1' };
  assert.equal(g.befundFaellig_({ status: 'abgelehnt', gemeldetAm: '2020-01-01' }, '2026-12-09', 28), false);
  assert.equal(g.befundFaellig_({ status: 'gemeldet', gemeldetAm: '2026-12-01' }, '2026-12-09', 28), false);
  assert.equal(g.befundFaellig_({ status: 'gemeldet', gemeldetAm: '2026-11-01' }, '2026-12-09', 28), true);
  const gefiltert = g.befundFiltern_([befund, { id: 'b_2' }], { b_2: { status: 'gemeldet', gemeldetAm: '2026-12-08' } }, { b_1: true }, '2026-12-09');
  assert.deepEqual(gefiltert, []);
});

test('Fehlermail höchstens alle 3 Tage, ISO-Woche', () => {
  const tag = 86400000;
  assert.equal(g.fehlerMailFaellig_(0, 1000, 3), true);
  assert.equal(g.fehlerMailFaellig_(1000, 1000 + 2 * tag, 3), false);
  assert.equal(g.fehlerMailFaellig_(1000, 1000 + 3 * tag, 3), true);
  assert.deepEqual(aus(g.isoKwAusDatum_('2026-01-01')), { jahr: 2026, kw: 1 });
  assert.equal(g.isoKwAusDatum_('2026-12-09').kw, 50);
  assert.equal(g.fireTitel_(50), 'KW50 THE FIRE Entwürfe zur Freigabe');
  assert.equal(g.fireMailKey_(2026, 50), 'FIRE_MAIL_2026-50');
});

test('Seitenplan bleibt auf der Domain und gedeckelt', () => {
  const html = '<a href="/impressum">I</a><a href="/angebot">A</a><a href="https://other.example/x">X</a><a href="mailto:a@b.c">M</a>'
    + '<a href="/p1">1</a><a href="/p2">2</a><a href="/p3">3</a><a href="/p4">4</a><a href="/yoga">Y</a>';
  const plan = g.seitenPlan_('https://vitalos.at', html);
  assert.ok(plan.includes('https://vitalos.at/'));
  assert.ok(plan.includes('https://vitalos.at/impressum'));
  assert.ok(plan.includes('https://vitalos.at/angebot'));
  assert.equal(plan.some((u) => u.includes('other.example')), false);
  assert.ok(plan.length <= 6);
  assert.equal(g.htmlZuText_('<style>a{}</style><p>Yoga &amp; Qigong</p>'), 'Yoga & Qigong');
});

test('YouTube-RSS liefert Titel und Beschreibung', () => {
  const xml = '<feed><entry><yt:videoId>v1</yt:videoId><title>Krafttraining Einheit</title><media:description>Kurze Einheit.</media:description></entry></feed>';
  assert.deepEqual(aus(g.youtubeRssLesen_(xml)), [{ id: 'v1', titel: 'Krafttraining Einheit', text: 'Kurze Einheit.' }]);
});

test('Gemini-Wellness über Yoga wird verworfen', () => {
  assert.equal(g.geminiBefundNehmen_({ regel: 'wellness', quelle: 'https://vitalos.at/', text: 'Yoga wirkt wie Wellness', hit: false }), false);
  assert.equal(g.geminiBefundNehmen_({ regel: 'preis', quelle: 'https://vitalos.at/', auszug: '90 €', text: 'Preis falsch', hit: false }), true);
});

test('THE-FIRE-Text: sauber besteht, jeder Verstoß fällt', () => {
  assert.deepEqual(aus(g.fireVerstoesse_(gut)), []);
  const faelle = {
    name: gut.replace('THE FIRE 4x4 TRANSFORMATION BLUEPRINT', 'THE FIRE'),
    ort: gut + '\nWien',
    whatsapp: gut + '\nWhatsApp',
    person: gut + '\nDaniel',
    personal_trainer: gut + '\nPersonal Trainer',
    vitaltrainer: gut.replace('Präventiver Vitaltrainer.', ''),
    kontakt: gut + '\ninfo@example.com',
    willhaben: gut.replace('willhaben-Nachrichten', 'Nachrichten'),
    preis: gut + '\n430 €',
    preis_platzhalter: gut.replace('[Preis nur nach Freigabe]', ''),
    heil: gut + '\nDas heilt.',
    ernaehrung: gut + '\nErnährungsberatung',
    ton: gut + '\nDas ist unglaublich.',
    post: gut + '\nInstagram-Post',
    gutschein: gut + '\nGutschein',
  };
  for (const [code, text] of Object.entries(faelle)) {
    assert.ok(g.fireVerstoesse_(text).includes(code), code);
  }
  assert.ok(g.fireVerstoesse_(gut + '\nErika', ['Erika']).includes('person'));
});

test('kaputte Varianten werden verworfen und nachgezogen', () => {
  let runde = 0;
  const gutV = (n) => ({ text: gut + '\nSatz ' + n });
  const ergebnis = g.variantenSammeln_((hinweis) => {
    runde += 1;
    if (runde === 1) {
      assert.equal(hinweis, '');
      return [{ text: gut + '\nWien' }, { text: gut + '\nWhatsApp' }];
    }
    assert.match(hinweis, /ort/);
    return [gutV(1), gutV(2), gutV(3)];
  }, 3, []);
  assert.equal(ergebnis.length, 3);
  assert.equal(ergebnis.some((v) => /Wien|WhatsApp/.test(v.text)), false);
});

test('Prompt-Quelle ohne Namen, Ort und Betrag', () => {
  const roh = g.quelleFuerPrompt_('Daniel Nimmrichter, Wien, daniel@vitalos.at, 430 €, +43 660 1234567 und 0664/1234567');
  assert.equal(/Daniel|Nimmrichter|Wien|@|€|\+43|0664/.test(roh), false);
  assert.match(roh, /\[Preis nur nach Freigabe\]/);
  assert.match(roh, /\[Telefon\]/);
});

test('Pakete, Issue-Text und Entscheidung', () => {
  const videos = [1, 2, 3, 4, 5, 6].map((n) => ({ id: 'v' + n, titel: 'Video ' + n }));
  const plan = g.firePakete_(videos, 5);
  assert.equal(plan.pakete.length, 7);
  assert.equal(plan.uebersprungen.length, 1);
  const issue = g.fireUnterissue_('willhaben-Anzeige', [{ text: gut }, { text: gut + '\nA' }, { text: gut + '\nB' }], '');
  assert.equal(issue.startsWith('Owner: Nila West'), true);
  assert.match(issue, /Freigabe-Checkliste/);
  assert.match(issue, /THE FIRE 4x4 TRANSFORMATION BLUEPRINT/);
  const hash = g.fireHash_([{ pfad: 'a', text: '1' }], [{ id: 'v', titel: 't', text: 'd' }]);
  assert.equal(g.fireEntscheidAusIssues_([{ id: 'jetzt' }], false, [], hash).art, 'mail_links');
  assert.equal(g.fireEntscheidAusIssues_([{ id: 'jetzt' }], true, [], hash).art, 'ruhe');
  assert.equal(g.fireEntscheidAusIssues_([], false, [{ wartet: true, hash }], hash).art, 'kommentar');
  assert.equal(g.fireEntscheidAusIssues_([], false, [{ wartet: true, hash: 'andere' }], hash).art, 'neu');
  assert.equal(g.statusWaehlen_([{ id: '1', name: 'Wartet auf Daniel', type: 'unstarted' }], 'Wartet auf Daniel').fallback, false);
  assert.equal(g.statusWaehlen_([{ id: 'b', name: 'Backlog', type: 'backlog' }], 'Wartet auf Daniel').fallback, true);
  assert.equal(g.statusWaehlen_([{ id: 'b', name: 'Backlog', type: 'backlog' }], 'Wartet auf Daniel').state.id, 'b');
});
