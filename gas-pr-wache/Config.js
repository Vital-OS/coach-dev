/**
 * PR-Wache – Einstellungen.
 *
 * Die zwei Routinen der PR-Agentin Nila West (früher Grok), jetzt in Daniels
 * Google-Konto. Alles Änderbare steht hier. Schlüssel und die Empfängeradresse
 * stehen nur in den Script Properties (Namen siehe README.md), nie im Code.
 *
 * Auf vitalos.at gehören Entspannung, Qigong, Yoga und Outdoor hin. Das ist
 * kein Wellness-Befund. Der HIT-Ton gilt nur für Quellen, deren Pfad oder Titel
 * HIT oder THE FIRE ist.
 */
var PRW = {
  VITALOS_URL: 'https://vitalos.at',
  GITHUB_REPO: 'nimmsel23/Vitaltrainer',
  GITHUB_PFADE: ['business/angebot', 'business/produkt', 'business/marketing', 'AGENTS.md'],

  LINEAR_URL: 'https://api.linear.app/graphql',
  LINEAR_WORKSPACE: 'Eldanioo',
  LINEAR_TEAM: 'ELD',
  LINEAR_PROJEKT: 'Content & Social Media',
  LINEAR_STATUS: 'Wartet auf Daniel',

  // Freies Flash-Modell (Stand Dezember 2026). Überschreibbar mit GEMINI_MODEL.
  GEMINI_MODELL: 'gemini-3.8-flash',

  KONTAKT: 'daniel@vitalos.at',
  PREISBLATT: '28.11.2026',
  PREISE: [
    { id: 'pt', name: 'PT', betrag: 120 },
    { id: '10er', name: '10er-Block', betrag: 1080 },
    { id: 'fire', name: 'THE FIRE Basis', betrag: 430 },
  ],

  NAMEN: ['Daniel', 'Nimmrichter', 'Nila'],
  STAEDTE: ['Wien', 'Graz', 'Linz', 'Salzburg', 'Innsbruck', 'Klagenfurt'],

  FIRE_NAME: 'THE FIRE 4x4 TRANSFORMATION BLUEPRINT',
  FIRE_TITEL: 'Präventiver Vitaltrainer',
  PREIS_PLATZHALTER: '[Preis nur nach Freigabe]',
  OWNER_ZEILE: 'Owner: Nila West',

  MAX_SEITEN: 6,
  MAX_DATEIEN: 30,
  MAX_VIDEOS: 5,
  TEXT_MAX: 8000,
  PROMPT_MAX: 1500,
  BEFUNDE_TAGE: 28,
  FEHLER_TAGE: 3,
  BEFUNDE_MAX: 180,

  STATUS_FALLBACK: 'Status „Wartet auf Daniel“ gibt es im Team nicht. Die Issues stehen im Backlog.',

  FIRE_REGELN: [
    'Voller Name, exakt: THE FIRE 4x4 TRANSFORMATION BLUEPRINT.',
    'Kein Ort, keine Stadt, keine Adresse.',
    'Kein WhatsApp.',
    'Keine Personennamen.',
    'Rolle: Präventiver Vitaltrainer. Nicht Personal Trainer.',
    'Kontakt nur über willhaben-Nachrichten. Keine E-Mail, keine Telefonnummer, kein Link.',
    'Preise nur als [Preis nur nach Freigabe]. Keine Euro-Beträge.',
    'Keine Heilversprechen.',
    'Keine Ernährungsberatung und kein Ernährungsberater.',
    'Sachlicher Ton.',
    'Keine Posts (kein Instagram, keine Story, kein Reel).',
    'Keine Gutscheine.',
    'Nichts wird veröffentlicht. Freigabe bleibt offen, bis sie erteilt ist.',
  ],
  FIRE_CHECK: [
    'Voller Name THE FIRE 4x4 TRANSFORMATION BLUEPRINT',
    'Kein Ort',
    'Kein WhatsApp',
    'Keine Personennamen',
    'Präventiver Vitaltrainer, nicht Personal Trainer',
    'Kontakt nur über willhaben-Nachrichten',
    'Preis nur als [Preis nur nach Freigabe]',
    'Keine Heilversprechen',
    'Keine Ernährungsberatung',
    'Sachlicher Ton',
    'Kein Post, kein Gutschein',
    'Freigabe, bevor irgendetwas öffentlich wird',
  ],
};
