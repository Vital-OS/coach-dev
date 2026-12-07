import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

// GAS-Dateien als Text laden und evalen (reine Funktionen, keine Services).
const gas = ['Config.js', 'Basis.js', 'Parser.js'].map(f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n');
// PropertiesService/Utilities-Mocks nur für Laden-Zeit (werden hier nicht gebraucht).
globalThis.PropertiesService = { getScriptProperties: () => ({ getProperty: () => null }) };
globalThis.Utilities = { formatDate: () => '' };
(0, eval)(gas); // indirekter eval → globaler Scope, wie im GAS-Runtime

test('CI-rot-Zeile mit Klammern im Workflow-Namen', () => {
  const z = parseCiZeile_('* nimmsel23/vos > Org-Bot (PR anlegen & mergen) (main) - https://github.com/nimmsel23/vos/actions/runs/1');
  assert.equal(z.repo, 'nimmsel23/vos');
  assert.equal(z.workflow, 'Org-Bot (PR anlegen & mergen)');
  assert.equal(z.branch, 'main');
});

test('PR-Zeile parsen', () => {
  const z = parsePrZeile_('* Vital-OS/coach-dev #146: feat(gas): Clasp-Push auf master für alle gas-* Ordner (vitalos-org-bot[bot]) - https://github.com/Vital-OS/coach-dev/pull/146');
  assert.equal(z.repo, 'Vital-OS/coach-dev');
  assert.equal(z.nummer, 146);
  assert.equal(z.autor, 'vitalos-org-bot[bot]');
});

test('echte Mail: 25 CI-rot, 0 neue PRs', () => {
  const body = 'CI rot (letzte Stunde):\n' +
    '* nimmsel23/vos &gt; Org-Bot (PR anlegen &amp; mergen) (main) - https://github.com/nimmsel23/vos/actions/runs/1\n' +
    '* Vital-OS/journal-dev &gt; check (dev) - https://github.com/Vital-OS/journal-dev/actions/runs/2\n\n' +
    'Neue Pull Requests: keine';
  const r = parseSignalMail_('[CTO-SIGNAL] 25 CI-rot, 0 neue PRs', body);
  assert.equal(r.ciRot.length, 2);
  assert.equal(r.ciRot[0].repo, 'nimmsel23/vos');
  assert.equal(r.ciRot[0].workflow, 'Org-Bot (PR anlegen & mergen)');
  assert.equal(r.ciRot[1].repo, 'Vital-OS/journal-dev');
  assert.equal(r.neuePRs.length, 0);
  assert.ok(!r.digest);
});

test('echte Mail: 2 CI-rot, 3 neue PRs', () => {
  const body = 'CI rot (letzte Stunde):\n' +
    '* Vital-OS/coach-dev &gt; Org-Bot (PR anlegen &amp; mergen) (codex/gas-gutschein-vorlage) - https://github.com/Vital-OS/coach-dev/actions/runs/9\n\n' +
    'Neue Pull Requests:\n' +
    '* Vital-OS/coach-dev #146: feat(gas): Clasp-Push (vitalos-org-bot[bot]) - https://github.com/Vital-OS/coach-dev/pull/146\n' +
    '* Vital-OS/6pack-dev #12: fix (codex) - https://github.com/Vital-OS/6pack-dev/pull/12\n';
  const r = parseSignalMail_('[CTO-SIGNAL] 2 CI-rot, 3 neue PRs', body);
  assert.equal(r.ciRot.length, 1);
  assert.equal(r.ciRot[0].branch, 'codex/gas-gutschein-vorlage');
  assert.equal(r.neuePRs.length, 2);
});

test('PR-only-Mail erzeugt keine Issues', () => {
  const body = 'Neue Pull Requests:\n* Vital-OS/coach-dev #140: Buchungs-Wache (nimmsel23) - https://github.com/Vital-OS/coach-dev/pull/140\n';
  const r = parseSignalMail_('[CTO-SIGNAL] 0 CI-rot, 1 neue PRs', body);
  assert.equal(r.ciRot.length, 0);
  assert.equal(r.neuePRs.length, 1);
  assert.equal(r.sonstigeRepos.length, 0);
});

test('unbekanntes Format (Digest) → Repo-Extraktion', () => {
  const r = parseSignalMail_('[CTO-SIGNAL] Dependabot-Digest', 'Offene Updates:\n- Vital-OS/fuel-dev: 3\n- Vital-OS/fitness-dev: 1\n');
  assert.ok(r.digest);
  assert.ok(r.sonstigeRepos.includes('Vital-OS/fuel-dev'));
  assert.ok(r.sonstigeRepos.includes('Vital-OS/fitness-dev'));
});

test('Produktions-Gate: master/main ja, sonst nein', () => {
  const branches = ['(master)', '(main)'];
  assert.ok(trifftProduktion_({ branch: 'master' }, branches));
  assert.ok(trifftProduktion_({ branch: 'MAIN' }, branches));
  assert.ok(!trifftProduktion_({ branch: 'dev' }, branches));
  assert.ok(!trifftProduktion_({ branch: 'codex/gas-gutschein-vorlage' }, branches));
});
