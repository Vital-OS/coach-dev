// Testlauf beider Abläufe gegen nachgebaute Google-Dienste (keine echten Konten).
// Prüft, dass im Testlauf nichts geschrieben oder verschickt wird.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function umgebung() {
  const schreib = [];
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const ordner = (name, kinder = {}, files = []) => ({
    getName: () => name,
    getFoldersByName: (n) => iter(kinder[n] ? [kinder[n]] : []),
    getFolders: () => iter(Object.values(kinder)),
    getFilesByName: (n) => iter((files || []).filter((f) => !n || f.getName?.() === n)),
    getFiles: () => iter(files),
    createFolder: (n) => { schreib.push('createFolder ' + n); const k = ordner(n); kinder[n] = k; return k; },
    createFile: () => { schreib.push('createFile'); return { getUrl: () => 'https://drive.google.com/file/d/neu/view', setName() { return this; } }; },
  });
  const lose = { getName: () => 'beleg.pdf', getMimeType: () => 'application/pdf', getDateCreated: () => new Date(2026, 10, 30), getUrl: () => 'https://drive.google.com/file/d/lose1/view', moveTo: () => schreib.push('moveTo') };
  const bh = ordner('02 Buchhaltung', { Ausgangsrechnungen: ordner('Ausgangsrechnungen'), Eingangsbelege: ordner('Eingangsbelege') }, [lose]);
  const root = ordner('Büro', { '02 Buchhaltung': bh });
  const mail = (subject, body) => ({ getSubject: () => subject, getPlainBody: () => body, getDate: () => new Date(2026, 10, 30), getFrom: () => 'Bank <x@bank.at>', getAttachments: () => [] });
  const thread = (m) => ({ getId: () => 't1', getLabels: () => [], getMessages: () => [m], addLabel: () => schreib.push('addLabel') });
  const ctx = {
    console: { log: (s) => process.env.SHOW && process.stdout.write(s + '\n'), error: (s) => process.env.SHOW && process.stdout.write('ERR ' + s + '\n') },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => ({ IBAN: 'AT611904300234573201', RECHNUNG_NAME: 'Daniel Nimmrichter' })[k] ?? null,
      setProperty: (k, v) => schreib.push('setProperty ' + k),
    }) },
    DriveApp: { getFolderById: () => root, getFileById: () => ({ setTrashed: () => schreib.push('trash'), moveTo() {} }) },
    GmailApp: {
      search: (q) => q.includes('stripe') ? [thread(mail('Zahlungseingang', 'Betrag: EUR 420,00\nName: Max Muster\nE-Mail: max@example.com\nTHE FIRE'))]
        : q.includes('svs') ? [thread(mail('SVS Beitragsvorschreibung', 'Der Betrag ist fällig am 28.02.2099.'))] : [],
      getUserLabelByName: () => null,
      createLabel: () => schreib.push('createLabel'),
      createDraft: () => schreib.push('createDraft'),
    },
    HtmlService: { createTemplateFromFile: () => ({ evaluate: () => ({ getContent: () => '<html></html>' }) }) },
    Utilities: { newBlob: () => ({ getAs: () => ({ setName() { return this; } }) }) },
    CalendarApp: { getDefaultCalendar: () => ({ getEventsForDay: () => [], getEvents: () => [], createAllDayEvent: () => schreib.push('createEvent') }) },
    MailApp: { sendEmail: () => schreib.push('sendEmail') },
    UrlFetchApp: { fetch: () => schreib.push('fetch') },
    MimeType: {},
    Session: { getEffectiveUser: () => ({ getEmail: () => 'me@example.com' }) },
    SpreadsheetApp: { create: () => schreib.push('createSheet') },
  };
  vm.createContext(ctx);
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js'))) vm.runInContext(readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
  return { ctx, schreib };
}

test('Testlauf Zahlungen & Rechnungen schreibt nichts', () => {
  const { ctx, schreib } = umgebung();
  ctx.testlaufZahlungen();
  assert.deepEqual(schreib, []);
});

test('Testlauf Büro-Check schreibt nichts', () => {
  const { ctx, schreib } = umgebung();
  ctx.testlaufBueroCheck();
  assert.deepEqual(schreib, []);
});

test('Gewerbe-Hinweis und Ausgabenliste im Testlauf ohne Schreibzugriff', () => {
  const { ctx, schreib } = umgebung();
  const logs = [];
  ctx.console.log = (s) => logs.push(String(s));
  ctx.testlaufZahlungen();
  ctx.testlaufBueroCheck();
  assert.deepEqual(schreib, []);
  assert.ok(logs.some((s) => s.includes('Gewerbe jetzt anmelden') && s.includes('nicht verschickt')));
  assert.ok(logs.some((s) => s.includes('nicht als gesendet markiert')));
});

test('Ausgabenliste im scharfen Lauf: eine Zeile, kein Duplikat, bestehende Zeilen unverändert', () => {
  const { ctx, schreib } = umgebung();
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const vorhandene = [
    Array.from(ctx.AUSGABEN_SPALTEN),
    [new Date(2026, 0, 1), '', 'alt.pdf', 'https://drive.google.com/file/d/alt/view', '12,00', 'Software', 'nicht überschreiben'],
  ];
  const sheet = {
    appendRow: (werte) => { schreib.push('appendRow'); vorhandene.push(werte.slice()); return sheet; },
    setFrozenRows: () => schreib.push('setFrozenRows'),
    getDataRange: () => ({ getValues: () => vorhandene }),
  };
  const jahrFiles = [{ getName: () => 'Ausgabenliste 2026' }];
  const jahrOrdner = {
    getName: () => '2026',
    getFoldersByName: () => iter([]),
    getFolders: () => iter([]),
    getFilesByName: (n) => iter(jahrFiles.filter((f) => f.getName() === n)),
    getFiles: () => iter(jahrFiles),
  };
  const orig = ctx.jahresordner_;
  ctx.jahresordner_ = (art, jahr, anlegen) => {
    if (art === ctx.BUERO.ORDNER_EINGANG && Number(jahr) === 2026) return jahrOrdner;
    return orig(art, jahr, anlegen);
  };
  ctx.SpreadsheetApp.open = () => ({ getSheets: () => [sheet] });
  ctx.SpreadsheetApp.create = (name) => { schreib.push('createSheet ' + name); throw new Error('Sheet sollte schon existieren: ' + name); };

  const log = { testlauf: false, info: () => {}, punkt: () => {} };
  const eintrag = {
    datum: new Date(2026, 10, 30),
    absender: 'Shop',
    dateiname: 'beleg.pdf',
    link: 'https://drive.google.com/file/d/neu1/view',
  };
  const vorher = vorhandene.length;
  ctx.ausgabeZeileAnlegen_(2026, eintrag, true, log);
  assert.equal(vorhandene.length, vorher, 'DRY_RUN darf nicht schreiben');
  ctx.ausgabeZeileAnlegen_(2026, eintrag, false, log);
  assert.equal(vorhandene.length, vorher + 1);
  assert.deepEqual(Array.from(vorhandene[vorher]).slice(4), ['', '', '']);
  assert.equal(vorhandene[vorher][3], eintrag.link);
  ctx.ausgabeZeileAnlegen_(2026, eintrag, false, log);
  assert.equal(vorhandene.length, vorher + 1, 'gleiches Link darf keine zweite Zeile erzeugen');
  ctx.ausgabeZeileAnlegen_(2026, { ...eintrag, link: 'https://drive.google.com/file/d/neu1/view?usp=sharing' }, false, log);
  assert.equal(vorhandene.length, vorher + 1, 'gleiche Datei-ID darf keine zweite Zeile erzeugen');
  ctx.ausgabeZeileAnlegen_(2026, { ...eintrag, link: 'https://drive.google.com/file/d/alt/view' }, false, log);
  assert.equal(vorhandene.length, vorher + 1, 'bereits vorhandene Datei nicht erneut eintragen');
  assert.equal(vorhandene[1][4], '12,00');
  assert.equal(vorhandene[1][6], 'nicht überschreiben');
});

test('Gewerbe-Hinweis im scharfen Lauf nur einmal, Property wird gesetzt', () => {
  const { ctx, schreib } = umgebung();
  const props = {};
  ctx.PropertiesService.getScriptProperties = () => ({
    getProperty: (k) => props[k] ?? null,
    setProperty: (k, v) => { props[k] = v; schreib.push('setProperty ' + k + '=' + v); },
  });
  const gesendet = [];
  ctx.senden_ = (text, betreff, testlauf) => { gesendet.push({ text, betreff, testlauf }); };
  const liste = {
    rows: [{ nummer: '2026-001', status: 'bezahlt', datum: new Date(2026, 11, 6) }],
  };
  ctx.gewerbeHinweisPruefen_(liste, true);
  assert.equal(gesendet.length, 1);
  assert.equal(gesendet[0].testlauf, true);
  assert.equal(gesendet[0].text, 'Gewerbe jetzt anmelden\nErste bezahlte Rechnung: 2026-001, 06.12.2026');
  assert.equal(props.GEWERBE_HINWEIS_GESENDET, undefined);
  ctx.gewerbeHinweisPruefen_(liste, false);
  assert.equal(gesendet.length, 2);
  assert.equal(gesendet[0].text, gesendet[1].text);
  assert.equal(props.GEWERBE_HINWEIS_GESENDET, 'true');
  ctx.gewerbeHinweisPruefen_(liste, false);
  assert.equal(gesendet.length, 2, 'kein zweiter Versand');
  props.GEWERBE_HINWEIS_GESENDET = undefined;
  props.GEWERBE_HINWEIS_AUS = 'true';
  ctx.gewerbeHinweisPruefen_(liste, false);
  assert.equal(gesendet.length, 2, 'AUS unterbindet den Versand');
});

test('Vorhandener Gmail-Beleg bekommt eine Zeile, Label erst danach, kein Duplikat', () => {
  const { ctx, schreib } = umgebung();
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  const d = new Date(2026, 10, 30);
  const von = 'Shop GmbH';
  const name = ctx.dateinameSicher_(ctx.ymd_(d) + '_' + von + '_rechnung.pdf');
  const vorhandeneDatei = {
    getName: () => name,
    getUrl: () => 'https://drive.google.com/file/d/schon-da/view',
  };
  const reihenfolge = [];
  const zeilen = [Array.from(ctx.AUSGABEN_SPALTEN)];
  const sheet = {
    appendRow: (werte) => {
      reihenfolge.push('appendRow');
      schreib.push('appendRow');
      zeilen.push(werte.slice());
      return sheet;
    },
    setFrozenRows: () => schreib.push('setFrozenRows'),
    getDataRange: () => ({ getValues: () => zeilen }),
  };
  const listeDatei = { getName: () => 'Ausgabenliste 2026' };
  const jahrOrdner = {
    getFilesByName: (n) => iter(n === name ? [vorhandeneDatei] : n === 'Ausgabenliste 2026' ? [listeDatei] : []),
    createFile: () => { schreib.push('createFile'); throw new Error('Datei existiert schon'); },
  };
  ctx.jahresordner_ = (art, jahr) => {
    if (art === ctx.BUERO.ORDNER_EINGANG && Number(jahr) === 2026) return jahrOrdner;
    throw new Error('unerwarteter Ordner ' + art + ' ' + jahr);
  };
  ctx.SpreadsheetApp.open = () => ({ getSheets: () => [sheet] });
  const label = { getName: () => ctx.BUERO.LABEL_BELEG };
  ctx.GmailApp.getUserLabelByName = (n) => (n === ctx.BUERO.LABEL_BELEG ? label : null);
  const msg = {
    getDate: () => d,
    getFrom: () => von + ' <shop@example.com>',
    getAttachments: () => [{ getName: () => 'rechnung.pdf', getContentType: () => 'application/pdf', copyBlob: () => ({}) }],
  };
  const thread = {
    getLabels: () => [],
    getMessages: () => [msg],
    addLabel: () => { reihenfolge.push('addLabel'); schreib.push('addLabel'); },
  };
  ctx.GmailApp.search = (q) => (q === ctx.BUERO.BELEGE_QUERY ? [thread] : []);
  const log = { testlauf: false, info: () => {}, punkt: () => {} };

  ctx.belegeAusGmail_(d, log);
  assert.equal(zeilen.length, 2);
  assert.equal(zeilen[1][2], name);
  assert.equal(zeilen[1][3], 'https://drive.google.com/file/d/schon-da/view');
  assert.deepEqual(Array.from(zeilen[1]).slice(4), ['', '', '']);
  assert.equal(schreib.includes('createFile'), false);
  assert.ok(reihenfolge.indexOf('appendRow') >= 0);
  assert.ok(reihenfolge.indexOf('addLabel') > reihenfolge.indexOf('appendRow'));

  ctx.belegeAusGmail_(d, log);
  assert.equal(zeilen.length, 2, 'gleiche Datei-ID darf keine zweite Zeile erzeugen');
  assert.equal(reihenfolge.filter((s) => s === 'addLabel').length, 2);
});
