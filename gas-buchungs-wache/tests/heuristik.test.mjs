// Heuristik der Buchungs-Wache, ohne Google-Dienste und ohne Linear.
// Ausführen: node --test 'gas-buchungs-wache/tests/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({});
for (const f of ['Config.js', 'Heuristik.js']) {
  vm.runInContext(readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
}
const g = ctx;
const heute = new Date(2026, 2, 6);

function issue(title, description, labels) {
  return {
    title,
    description: description || '',
    labels: { nodes: (labels || []).map((name) => ({ name })) },
  };
}

test('alle Skriptdateien sind gültiges JavaScript', () => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    assert.doesNotThrow(() => new vm.Script(readFileSync(path.join(dir, f), 'utf8'), { filename: f }), f);
  }
});

test('THE-FIRE-Buchungen treffen', () => {
  const faelle = [
    issue('Neue Buchung THE FIRE 4x4', 'Start: 12.01.2026'),
    issue('Anna', 'ist gebucht für den Block'),
    issue('Neuer Klient', 'meldet sich diese Woche'),
    issue('Neue Klientin 4×4', ''),
    issue('Intake ohne Stichwort im Text', '', ['Buchung']),
    issue('Block', 'FIRE Start nächste Woche'),
  ];
  for (const fall of faelle) {
    const u = g.istFeuerBuchung_(fall);
    assert.equal(u.treffer, true, fall.title + ' / ' + fall.description + ' — ' + u.grund);
  }
});

test('technische ELD-Issues treffen nicht', () => {
  const faelle = [
    issue('Firestore rules deploy', 'Start des Watchers'),
    issue('Firebase hosting für Coach', 'restart nach dem Release'),
    issue('CTO: Inbox-Bot restart', 'Pipeline hängt'),
    issue('CFO Monatsabschluss', 'Zahlen liegen im Sheet'),
    issue('COO Enrichment-Watcher', 'Start des Daemons'),
    issue('ClientForge refactor', 'neuer Endpoint für den Hub'),
    issue('Firefox startet nicht', 'nur lokal'),
    issue('Startup-Probe failed', ''),
    issue('on fire', 'Incident, kein Produkt'),
    issue('the Firestore rules', 'Index für Sessions'),
    issue('Deploy', 'the Firebase hosting target prüfen'),
    issue('Abbuchung Steuer', 'Beleg liegt im Ordner'),
    issue('neuer Klientenordner', 'Vorlage aus Vitaltrainer kopieren'),
  ];
  for (const fall of faelle) {
    const u = g.istFeuerBuchung_(fall);
    assert.equal(u.treffer, false, fall.title + ' hätte nicht treffen dürfen (' + u.grund + ')');
  }
});

test('Label lässt sich im Config-Block abschalten', () => {
  const regeln = { ...g.BUCHUNG, label: '' };
  const u = g.istFeuerBuchung_(issue('Intake', 'Technik', ['Buchung']), regeln);
  assert.equal(u.treffer, false);
});

test('Startdatum nur neben Start, Beginn oder ab', () => {
  assert.equal(g.startDatum_('Buchung THE FIRE', 'Start: 12.01.2026', heute), '12.01.2026');
  assert.equal(g.startDatum_('Neuer Klient', 'Beginn 6. März 2026', heute), '06.03.2026');
  assert.equal(g.startDatum_('4x4', 'ab 2026-04-03 geht es los', heute), '03.04.2026');
  assert.equal(g.startDatum_('4x4', 'Start am 3. April', heute), '03.04.2026');
  assert.equal(g.startDatum_('Buchung', 'Geburtstag 01.02.1990, sonst nichts', heute), '');
  assert.equal(g.startDatum_('Firestore', 'Start des Deploys, kein Datum', heute), '');
  assert.equal(g.startDatum_('Buchung', '3.4.2026 Start: 12.01.2026', heute), '12.01.2026');
  assert.equal(g.startDatum_('Buchung', '12.01.2026 Start', heute), '12.01.2026');
  assert.equal(g.startDatum_('Buchung', '01.02.2026 liegt vor dem Start: 6. März 2026', heute), '06.03.2026');
});

test('Mailtext nennt Kennung, Titel, Link, Start und den Ordner-Hinweis', () => {
  const text = g.mailtextBuchung_(
    { identifier: 'ELD-42', title: 'Buchung THE FIRE', url: 'https://linear.app/eldanioo/issue/ELD-42' },
    '12.01.2026'
  );
  assert.match(text, /ELD-42/);
  assert.match(text, /Buchung THE FIRE/);
  assert.match(text, /https:\/\/linear\.app\/eldanioo\/issue\/ELD-42/);
  assert.match(text, /Start: 12\.01\.2026/);
  assert.match(text, /Trainingsprotokoll/);
  assert.match(text, /Klienten-Handout/);
  assert.match(text, /nimmsel23\/Vitaltrainer/);
  assert.equal(text.includes('Beschreibung'), false);
});
