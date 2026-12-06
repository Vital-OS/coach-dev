/**
 * Büro-Automatik – Einstellungen.
 *
 * Alles, was du ohne Programmierkenntnisse ändern willst, steht hier oben als
 * einfache Konstante. Geheimes (IBAN, Tokens, API-Keys) steht NICHT hier,
 * sondern in den Script Properties (siehe README.md).
 */
var BUERO = {
  // Drive-Ordner „Büro Vitaltraining“
  ROOT_FOLDER_ID: '1THoFGtoQVLYpmN2r6bR_xqa7CxljFFeM',
  ORDNER_BUCHHALTUNG: '02 Buchhaltung',
  ORDNER_AUSGANG: 'Ausgangsrechnungen',
  ORDNER_EINGANG: 'Eingangsbelege',

  // Rechnungen
  RECHNUNGSLISTE_NAME: 'Rechnungsliste', // + Jahr, z. B. „Rechnungsliste 2026“
  AUSGABENLISTE_NAME: 'Ausgabenliste', // + Jahr, z. B. „Ausgabenliste 2026“
  ZAHLUNGSZIEL_TAGE: 7, // Einzelstunden: zahlbar innerhalb von 7 Tagen
  UEBERFAELLIG_AB_TAGEN: 7, // Meldung, wenn eine offene Rechnung so viele Tage über der Fälligkeit liegt
  KU_HINWEIS: 'Umsatzsteuerbefreit – Kleinunternehmer gem. § 6 Abs. 1 Z 27 UStG',
  GEWERBE_ZEILE: 'Erstellung von Trainingskonzepten für gesundheitsbewusste Personen',

  // Leistungen: erste passende Zeile gewinnt. paket = Vorauszahlung.
  LEISTUNGEN: [
    { muster: 'THE FIRE', text: 'THE FIRE 4x4 (4 Wochen, 16 Einheiten, davon 4 begleitet)', paket: true },
    { muster: '10er', text: '10er-Block Personal Training', paket: true },
    { muster: 'Gutschein', text: 'Gutschein THE FIRE 4x4', paket: true },
  ],
  LEISTUNG_STANDARD: { text: 'Personal Training, 60 Minuten', paket: false },

  // Gmail-Suchen (Gmail-Suchsyntax). Bereits verarbeitete Mails erkennt das
  // Skript zusätzlich an seinen Labels, Wiederholungen sind also harmlos.
  ZAHLUNGEN_QUERY:
    'newer_than:7d -from:me -in:drafts (subject:(Zahlungseingang OR Gutschrift OR Zahlung OR "payment received" OR "Zahlung erhalten" OR "new payment") OR from:(stripe.com OR calendly.com))',
  FRISTEN_QUERY:
    'newer_than:8d -from:me (from:(svs.at OR bmf.gv.at OR finanzonline.bmf.gv.at) OR subject:(SVS OR Finanzamt OR FinanzOnline OR Vorschreibung OR Beitragsvorschreibung OR Einkommensteuerbescheid))',
  BELEGE_QUERY:
    'newer_than:35d has:attachment -from:me (Rechnung OR Beleg OR Invoice OR Receipt OR Quittung)',
  MAX_THREADS: 30,

  // Labels, mit denen das Skript Mails als erledigt markiert
  LABEL_ZAHLUNG: 'buero/zahlung-verarbeitet',
  LABEL_FRIST: 'buero/frist-erfasst',
  LABEL_BELEG: 'buero/beleg-abgelegt',

  // Wöchentlicher Büro-Check
  VORLAUF_TAGE: 14, // so weit schaut der Check nach vorne
  LINEAR_TEAM: 'ELD',
  LINEAR_PROJEKT: 'Org & Büro',
  FRIST_PRAEFIX: 'Frist: ', // Titel der Kalendereinträge
  FRIST_ERINNERUNG_TAGE: 7, // Erinnerung eine Woche vorher

  // Kleinunternehmer-Grenze
  KU_GRENZE_EUR: 55000,
  KU_WARNEN_AB: 0.7, // 70 %
};
