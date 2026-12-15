// Beide Routinen gegen nachgebaute Google-Dienste. Im Testlauf wird nichts verschickt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const REPO_TEXT = 'Personal Training 120 €\nKontakt daniel@vitalos.at\nTraining in Wien\n';
const AGENTS_TEXT = 'Kontakt daniel@vitalos.at\n';
const VIDEO_XML = '<feed><entry><yt:videoId>v1</yt:videoId><title>Krafttraining Einheit</title><media:description>Kurze Einheit.</media:description></entry></feed>';
const IMPRESSUM = '<p>Gewerbe: Trainingskonzepte. Beispielstraße 1, 1010 Wien. Kleinunternehmer. daniel@vitalos.at</p>';
const START_SCHMUTZIG = '<a href="/impressum">Impressum</a><a href="/angebot">Angebot</a><a href="https://other.example/x">extern</a>'
  + '<p>Yoga, Qigong, Entspannung und Outdoor.</p><p>Ernährungsberater info@vitalos.at Einzelstunde 90 € +43 660 1234567</p>';
const START_SAUBER = '<a href="/impressum">Impressum</a><a href="/angebot">Angebot</a><p>Krafttraining und Yoga.</p>';
const ANGEBOT = '<p>Yoga am Morgen.</p>';

function gut(n) {
  return {
    titel: 'THE FIRE 4x4 TRANSFORMATION BLUEPRINT',
    text: [
      'THE FIRE 4x4 TRANSFORMATION BLUEPRINT',
      'Präventiver Vitaltrainer.',
      'Sachlicher Rahmen, Fassung ' + n + '.',
      '[Preis nur nach Freigabe]',
      'Kontakt nur über willhaben-Nachrichten.',
    ].join('\n'),
    kapitel: '',
    tags: 'Krafttraining',
  };
}

function umgebung(opts = {}) {
  const schreib = [];
  const logs = [];
  const mails = [];
  const mutationen = [];
  const fetches = [];
  const prompts = [];
  const bridge = {};
  let fireRunde = 0;
  const store = {
    DANIEL_EMAIL: 'daniel@example.com',
    GEMINI_API_KEY: 'test-gemini',
    GITHUB_TOKEN: 'test-github',
    YOUTUBE_CHANNEL_ID: 'UC_TEST',
    ...(opts.props || {}),
  };
  const antwort = (code, text) => ({ getResponseCode: () => code, getContentText: () => text });
  const gemini = (obj) => antwort(200, JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }));
  function issueListe() {
    const videos = bridge.youtubeRssLesen_(VIDEO_XML);
    const dateien = [
      { pfad: 'business/angebot/the-fire.md', text: REPO_TEXT },
      { pfad: 'AGENTS.md', text: AGENTS_TEXT },
    ];
    const hash = bridge.fireHash_(dateien, videos);
    const titel = bridge.fireTitel_(bridge.isoKwAusDatum_('2026-12-09').kw);
    if (opts.linear === 'diese-woche') {
      return [
        { number: 9, title: titel, html_url: 'https://github.com/nimmsel23/vos/issues/9', body: 'Owner: Nila West\n\nQuelle: ' + hash, state: 'open', labels: [{ name: 'pr-entwurf' }] },
        { number: 10, title: 'willhaben-Anzeige', html_url: 'https://github.com/nimmsel23/vos/issues/10', body: 'Teil von #9\n\nText', state: 'open', labels: [{ name: 'pr-entwurf' }, { name: 'owner-gate' }] },
      ];
    }
    if (opts.linear === 'offen') {
      return [{
        number: 3, title: 'KW49 THE FIRE Entwürfe zur Freigabe',
        html_url: 'https://github.com/nimmsel23/vos/issues/3',
        body: 'Owner: Nila West\n\nQuelle: ' + hash,
        state: 'open', labels: [{ name: 'pr-entwurf' }, { name: 'owner-gate' }],
      }, { number: 4, title: 'ist ein PR', html_url: 'x', body: '', state: 'open', labels: [], pull_request: {} }];
    }
    return [];
  }

  const ctx = {
    console: {
      log: (s) => logs.push(String(s)),
      error: (s) => logs.push('ERR ' + s),
    },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setProperty: (k, v) => { store[k] = String(v); schreib.push('prop:' + k); },
    }) },
    Utilities: { formatDate: () => '2026-12-09' },
    MailApp: { sendEmail: (arg) => { mails.push(arg); schreib.push('mail'); } },
    UrlFetchApp: { fetch: (url, opt) => {
      const u = String(url);
      const payload = opt && opt.payload ? String(opt.payload) : '';
      fetches.push(u);
      if (u.includes('generativelanguage.googleapis.com')) {
        prompts.push(payload);
        if (opts.gemini === 'wurf') return antwort(500, 'nope');
        if (payload.includes('"varianten"') || payload.includes('varianten')) {
          fireRunde += 1;
          if (opts.gemini === 'erst-schlecht' && fireRunde === 1) {
            return gemini({ varianten: [{ text: 'Daniel wohnt in Wien und schreibt per WhatsApp. Personal Trainer. 430 €. Das heilt. Ernährungsberatung. Gutschein. Instagram-Post.' }] });
          }
          return gemini({ varianten: [gut(1), gut(2), gut(3)] });
        }
        return gemini({ befunde: [{ regel: 'wellness', quelle: 'https://vitalos.at/', auszug: 'Yoga', text: 'Yoga wirkt wie Wellness', hit: false }] });
      }
      if (u.includes('api.github.com/repos/nimmsel23/vos')) {
        const auth = opt && opt.headers && opt.headers.Authorization;
        if (opts.issueToken !== 'aus' && auth !== 'Bearer ' + (store.GITHUB_ISSUES_TOKEN || store.GITHUB_TOKEN)) return antwort(401, JSON.stringify({ message: 'Bad credentials' }));
        if (u.endsWith('/issues') && opt.method === 'post') {
          schreib.push('issueCreate');
          mutationen.push({ art: 'issue', url: u, ...JSON.parse(payload) });
          const n = mutationen.length + 20;
          return antwort(201, JSON.stringify({ number: n, html_url: 'https://github.com/nimmsel23/vos/issues/' + n }));
        }
        if (u.endsWith('/comments') && opt.method === 'post') {
          schreib.push('commentCreate');
          mutationen.push({ art: 'kommentar', url: u, ...JSON.parse(payload) });
          return antwort(201, JSON.stringify({ id: 1 }));
        }
        if (u.includes('/issues?')) return antwort(200, JSON.stringify(issueListe()));
        return antwort(200, JSON.stringify({ private: true, has_issues: opts.issuesAus !== true, permissions: { push: opts.nurLesen !== true } }));
      }
      if (u === 'https://vitalos.at/' || u === 'https://vitalos.at') {
        return antwort(200, opts.seite === 'sauber' ? START_SAUBER : START_SCHMUTZIG);
      }
      if (u.includes('vitalos.at') && u.includes('/impressum')) return antwort(200, IMPRESSUM);
      if (u.includes('/contents/business/angebot')) {
        return antwort(200, JSON.stringify([{ type: 'file', path: 'business/angebot/the-fire.md', download_url: 'https://raw.githubusercontent.com/nimmsel23/Vitaltrainer/main/business/angebot/the-fire.md' }]));
      }
      if (u.includes('/contents/business/produkt') || u.includes('/contents/business/marketing')) return antwort(200, '[]');
      if (u.includes('/contents/AGENTS.md')) {
        return antwort(200, JSON.stringify({ type: 'file', path: 'AGENTS.md', download_url: 'https://raw.githubusercontent.com/nimmsel23/Vitaltrainer/main/AGENTS.md' }));
      }
      if (u.includes('raw.githubusercontent.com') && u.endsWith('/the-fire.md')) return antwort(200, REPO_TEXT);
      if (u.includes('raw.githubusercontent.com') && u.endsWith('/AGENTS.md')) return antwort(200, AGENTS_TEXT);
      if (u.includes('feeds/videos.xml')) return antwort(200, VIDEO_XML);
      if (u.includes('vitalos.at') && u.includes('/angebot')) return antwort(200, ANGEBOT);
      return antwort(404, '');
    } },
    ScriptApp: {
      getProjectTriggers: () => [],
      deleteTrigger: () => schreib.push('deleteTrigger'),
      newTrigger: (fn) => ({ timeBased: () => {
        const b = { onWeekDay: () => b, atHour: () => b, inTimezone: () => b, create: () => schreib.push('trigger:' + fn) };
        return b;
      } }),
      WeekDay: { WEDNESDAY: 'WEDNESDAY', FRIDAY: 'FRIDAY' },
    },
    URL,
    SpreadsheetApp: { openById: () => ({ getSheets: () => [{
      getDataRange: () => ({ getValues: () => opts.sheetRows || [] }),
      appendRow: (row) => schreib.push('appendRow:' + row[0]),
      getRange: () => ({ setValue: (v) => schreib.push('setValue:' + v) }),
    }] }) },
  };
  vm.createContext(ctx);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js')).sort()) {
    vm.runInContext(readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
  }
  bridge.fireHash_ = ctx.fireHash_;
  bridge.fireTitel_ = ctx.fireTitel_;
  bridge.isoKwAusDatum_ = ctx.isoKwAusDatum_;
  bridge.youtubeRssLesen_ = ctx.youtubeRssLesen_;
  return { ctx, schreib, logs, mails, mutationen, fetches, prompts, store };
}

function nurLesen(schreib) {
  return schreib.filter((s) => s === 'mail' || s === 'issueCreate' || s === 'commentCreate' || s.startsWith('appendRow'));
}

test('Testlauf schreibt keine Mail, kein Issue und keine Tabelle', () => {
  const { ctx, schreib, logs } = umgebung();
  assert.equal(ctx.istTestlauf_(), true);
  ctx.testlaufAlle();
  assert.deepEqual(nurLesen(schreib), []);
  assert.equal(schreib.some((s) => s.startsWith('prop:')), false);
  assert.ok(logs.some((l) => l.includes('Google Business Profile nicht scriptbar')));
  assert.ok(logs.some((l) => l.includes('[Testlauf]')));
  assert.equal(logs.some((l) => l.includes('Yoga wirkt wie Wellness')), false);
});

test('DRY_RUN ist nur bei false scharf', () => {
  const scharf = umgebung({ props: { DRY_RUN: 'false' } });
  assert.equal(scharf.ctx.istTestlauf_(), false);
  const gross = umgebung({ props: { DRY_RUN: 'FALSE' } });
  assert.equal(gross.ctx.istTestlauf_(), false);
  const an = umgebung({ props: { DRY_RUN: 'true' } });
  assert.equal(an.ctx.istTestlauf_(), true);
});

test('ohne Gemini-Key: nicht eingerichtet, keine Mail', () => {
  const { ctx, schreib, logs, fetches } = umgebung({ props: { GEMINI_API_KEY: '', DRY_RUN: 'false' } });
  ctx.runKonsistenzCheck();
  ctx.runFireEntwuerfe();
  assert.ok(logs.filter((l) => l === 'nicht eingerichtet').length >= 2);
  assert.deepEqual(nurLesen(schreib), []);
  assert.equal(fetches.length, 0);
});

test('DRY_RUN setzt keinen Tagesstempel, der scharfe Lauf danach läuft noch', () => {
  const env = umgebung();
  env.ctx.runKonsistenzCheck();
  env.ctx.runFireEntwuerfe();
  assert.equal(env.schreib.some((s) => s.startsWith('prop:LAUF_')), false);
  const nachTest = env.fetches.length;
  assert.ok(nachTest > 0);
  env.ctx.runKonsistenzCheck();
  assert.ok(env.fetches.length > nachTest);
  env.store.DRY_RUN = 'false';
  const vorScharf = env.fetches.length;
  env.ctx.runKonsistenzCheck();
  assert.ok(env.fetches.length > vorScharf);
  assert.ok(env.schreib.includes('prop:LAUF_runKonsistenzCheck'));
  const n = env.fetches.length;
  env.ctx.runKonsistenzCheck();
  assert.equal(env.fetches.length, n);
  assert.ok(env.logs.some((l) => l.includes('heute schon gelaufen')));
});

test('Gemini bekommt keinen Seiten-Rohtext mit Mail, Telefon oder Betrag', () => {
  const env = umgebung({ props: { DRY_RUN: 'false' } });
  env.ctx.runKonsistenzCheck();
  const konsistenz = env.prompts.filter((p) => p.includes('befunde') && !p.includes('"varianten"'));
  assert.ok(konsistenz.length >= 1);
  const text = konsistenz.join('\n');
  assert.equal(text.includes('info@vitalos.at'), false);
  assert.equal(text.includes('+43 660 1234567'), false);
  assert.equal(text.includes('90 €'), false);
  assert.match(text, /\[Kontakt\]/);
});

test('scharfer Konsistenz-Lauf mailt nur Daniel und merkt sich die Befunde', () => {
  const env = umgebung({ props: { DRY_RUN: 'false' } });
  env.ctx.runKonsistenzCheck();
  assert.equal(env.mails.length, 1);
  assert.equal(env.mails[0].to, 'daniel@example.com');
  assert.equal(env.mails[0].cc, undefined);
  assert.equal(env.mails[0].bcc, undefined);
  assert.match(env.mails[0].body, /Ernährungsberater/);
  assert.match(env.mails[0].body, /90 €/);
  assert.match(env.mails[0].body, /info@vitalos.at/);
  assert.doesNotMatch(env.mails[0].body, /Wellness/);
  assert.doesNotMatch(env.mails[0].body, /Yoga/);
  assert.equal(env.schreib.filter((s) => s === 'issueCreate').length, 0);
  const store = JSON.parse(env.store.BEFUNDE_JSON);
  assert.ok(Object.values(store).every((e) => e.status === 'gemeldet' && e.gemeldetAm === '2026-12-09'));
});

test('abgelehnt und jünger als 4 Wochen wird nicht wieder gemeldet', () => {
  const env = umgebung({ props: { DRY_RUN: 'false' } });
  const text = env.ctx.htmlZuText_(START_SCHMUTZIG);
  const liste = env.ctx.konsistenzBefunde_({ id: 'https://vitalos.at/', text, oeffentlich: true, hit: false, impressum: false });
  assert.ok(liste.length >= 2);
  const store = {};
  liste.forEach((b) => { store[b.id] = { status: 'gemeldet', gemeldetAm: '2026-12-01' }; });
  store[liste[0].id] = { status: 'abgelehnt', gemeldetAm: '2026-11-01' };
  const alt = liste.find((b) => b.id !== liste[0].id);
  store[alt.id].gemeldetAm = '2026-11-01';
  env.store.BEFUNDE_JSON = JSON.stringify(store);
  env.ctx.laufKonsistenz_(false, true, new Date());
  assert.equal(env.mails.length, 1);
  assert.equal(env.mails[0].body.includes(liste[0].auszug), false);
  assert.match(env.mails[0].body, new RegExp(alt.auszug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('Befund aus der Tabelle mit Status abgelehnt bleibt stumm', () => {
  const probe = umgebung();
  const text = probe.ctx.htmlZuText_(START_SCHMUTZIG);
  const liste = probe.ctx.konsistenzBefunde_({ id: 'https://vitalos.at/', text, oeffentlich: true, hit: false, impressum: false });
  const env = umgebung({
    props: { DRY_RUN: 'false', BEFUNDE_SHEET_ID: 'sheet1' },
    sheetRows: liste.map((b) => [b.id, b.regel, b.quelle, b.auszug, 'abgelehnt', '2026-01-01']),
  });
  env.ctx.laufKonsistenz_(false, true, new Date());
  assert.equal(env.mails.length, 0);
  assert.ok(env.logs.some((l) => l.includes('nichts zu entscheiden')));
});

test('Fehlermail höchstens einmal in 3 Tagen', () => {
  const env = umgebung({ props: { DRY_RUN: 'false' }, seite: 'sauber', gemini: 'wurf' });
  env.ctx.laufKonsistenz_(false, true, new Date());
  env.ctx.laufKonsistenz_(false, true, new Date());
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].subject, /Fehler runKonsistenzCheck/);
  assert.equal(env.mails[0].to, 'daniel@example.com');
  assert.ok(env.logs.some((l) => l.includes('Fehlermail unterdrückt')));
});

test('THE FIRE im Testlauf legt keine Issues an', () => {
  const env = umgebung({ gemini: 'erst-schlecht' });
  env.ctx.laufFire_(true, true, new Date());
  assert.deepEqual(nurLesen(env.schreib), []);
  assert.ok(env.logs.some((l) => l.includes('Owner: Nila West')));
  assert.equal(env.logs.some((l) => l.includes('Daniel wohnt in Wien')), false);
});

test('scharfer THE-FIRE-Lauf legt Parent und Unterissues an und mailt die Links', () => {
  const env = umgebung({ props: { DRY_RUN: 'false' }, gemini: 'erst-schlecht' });
  env.ctx.laufFire_(false, true, new Date());
  assert.equal(env.mails.length, 1);
  assert.equal(env.mails[0].to, 'daniel@example.com');
  const issues = env.mutationen.filter((m) => m.art === 'issue');
  assert.equal(issues.length, 4);
  assert.equal(issues[0].title, 'KW50 THE FIRE Entwürfe zur Freigabe');
  assert.deepEqual(issues[0].labels, ['pr-entwurf']);
  const titel = issues.map((m) => m.title);
  assert.ok(titel.includes('willhaben-Anzeige'));
  assert.ok(titel.includes('Google-Profilbeschreibung'));
  assert.ok(titel.some((t) => t.startsWith('YouTube:')));
  issues.slice(1).forEach((m) => {
    assert.match(m.body, /^Teil von #21\n\nOwner: Nila West/);
    assert.deepEqual(m.labels, ['pr-entwurf', 'owner-gate']);
    assert.equal(m.body.includes('Daniel wohnt in Wien'), false);
  });
  assert.match(issues[0].body, /Quelle:/);
  assert.match(issues[0].body, /nicht geschrieben/);
  const kommentar = env.mutationen.find((m) => m.art === 'kommentar');
  assert.match(kommentar.url, /\/issues\/21\/comments$/);
  assert.match(kommentar.body, /- \[ \] #22/);
  assert.match(env.mails[0].body, /github\.com\/nimmsel23\/vos\/issues\/21/);
  assert.doesNotMatch(env.mails[0].body, /linear/i);
  assert.equal(env.fetches.some((u) => u.includes('linear')), false);
});

test('Token ohne Schreibrecht legt nichts an und meldet den Fehler einmal', () => {
  const env = umgebung({ props: { DRY_RUN: 'false' }, nurLesen: true });
  env.ctx.laufFire_(false, true, new Date());
  assert.equal(env.schreib.filter((s) => s === 'issueCreate').length, 0);
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].body, /keine Issues anlegen/);
  assert.doesNotMatch(env.mails[0].body, /test-github/);
});

test('ISSUE_REPO und GITHUB_ISSUES_TOKEN sind überschreibbar, der Token steht nur im Header', () => {
  const env = umgebung({ props: { ISSUE_REPO: 'nimmsel23/anders' } });
  assert.equal(env.ctx.issueRepo_(), 'nimmsel23/anders');
  const eigen = umgebung({ props: { GITHUB_ISSUES_TOKEN: 'nur-issues' } });
  assert.equal(eigen.ctx.issueToken_(), 'nur-issues');
  assert.equal(umgebung().ctx.issueRepo_(), 'nimmsel23/vos');
});

test('offene Entwürfe ohne Quellenänderung: Kommentar, keine neuen Entwürfe, keine Mail', () => {
  const env = umgebung({ props: { DRY_RUN: 'false' }, linear: 'offen' });
  env.ctx.laufFire_(false, true, new Date());
  assert.equal(env.mails.length, 0);
  assert.equal(env.schreib.filter((s) => s === 'issueCreate').length, 0);
  assert.equal(env.schreib.filter((s) => s === 'commentCreate').length, 1);
  assert.match(env.mutationen[0].body, /Keine neuen Varianten/);
  assert.match(env.mutationen[0].url, /\/issues\/3\/comments$/);
});

test('Entwürfe dieser Woche werden nur verlinkt, und danach nicht noch einmal', () => {
  const env = umgebung({ props: { DRY_RUN: 'false' }, linear: 'diese-woche' });
  env.ctx.laufFire_(false, true, new Date());
  assert.equal(env.mails.length, 1);
  assert.match(env.mails[0].body, /issues\/9\b/);
  assert.match(env.mails[0].body, /issues\/10\b/);
  assert.equal(env.schreib.filter((s) => s === 'issueCreate').length, 0);
  env.ctx.laufFire_(false, true, new Date());
  assert.equal(env.mails.length, 1);
  assert.ok(env.logs.some((l) => l.includes('schon gemeldet')));
});

test('ohne GitHub-Token: kein Entwurf, keine Mail, kein Linear', () => {
  const env = umgebung({ props: { DRY_RUN: 'false', GITHUB_TOKEN: '' } });
  env.ctx.laufFire_(false, true, new Date());
  assert.ok(env.logs.some((l) => l.includes('GITHUB_TOKEN fehlt')));
  assert.deepEqual(nurLesen(env.schreib), []);
});

test('Einrichtung und Trigger legen nichts an, solange man sie nicht ausführt', () => {
  const env = umgebung();
  env.ctx.einrichtungPruefen();
  assert.ok(env.logs.some((l) => l.includes('Alle Pflicht-Properties gesetzt')));
  assert.ok(env.logs.some((l) => l.includes('GitHub-Issues ok: nimmsel23/vos (privat), Schreibrecht ja')));
  assert.ok(env.logs.some((l) => l.includes('GitHub Quell-Repo')));
  assert.equal(env.logs.some((l) => /linear/i.test(l)), false);
  assert.deepEqual(nurLesen(env.schreib), []);
  env.ctx.triggerEinrichten();
  assert.deepEqual(env.schreib.filter((s) => s.startsWith('trigger:')), ['trigger:runKonsistenzCheck', 'trigger:runFireEntwuerfe']);
  const ohne = umgebung({ props: { DANIEL_EMAIL: '' } });
  assert.throws(() => ohne.ctx.triggerEinrichten(), /DANIEL_EMAIL/);
  assert.equal(ohne.schreib.some((s) => s.startsWith('trigger:')), false);
});
