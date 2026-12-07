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
    getFilesByName: () => iter([]),
    getFiles: () => iter(files),
    createFolder: (n) => { schreib.push('createFolder ' + n); return ordner(n); },
    createFile: () => { schreib.push('createFile'); return { getUrl: () => 'x', setName() { return this; } }; },
  });
  const lose = { getName: () => 'beleg.pdf', getMimeType: () => 'application/pdf', getDateCreated: () => new Date(2026, 10, 30), moveTo: () => schreib.push('moveTo') };
  const bh = ordner('02 Buchhaltung', { Ausgangsrechnungen: ordner('Ausgangsrechnungen'), Eingangsbelege: ordner('Eingangsbelege') }, [lose]);
  const root = ordner('Büro', { '02 Buchhaltung': bh });
  const mail = (subject, body) => ({ getSubject: () => subject, getPlainBody: () => body, getDate: () => new Date(2026, 10, 30), getFrom: () => 'Bank <x@bank.at>', getAttachments: () => [] });
  const thread = (m) => ({ getId: () => 't1', getLabels: () => [], getMessages: () => [m], addLabel: () => schreib.push('addLabel') });
  const ctx = {
    console: { log: (s) => process.env.SHOW && process.stdout.write(s + '\n'), error: (s) => process.env.SHOW && process.stdout.write('ERR ' + s + '\n') },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => ({ IBAN: 'AT611904300234573201', RECHNUNG_NAME: 'Daniel Nimmrichter' })[k] ?? null }) },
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
