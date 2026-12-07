/**
 * CTO-Signal-Wache – Einstellungen.
 *
 * Verarbeitet [CTO-SIGNAL]-Mails des Zapier-Wächters zu GitHub-Issues:
 * pro Repo + Kategorie genau EIN offenes Issue (Dedupe), neue Vorkommen
 * werden als Kommentar angehängt. Geheimes (Tokens) steht in den
 * Script Properties (siehe README.md), nicht hier.
 */
var SIGNAL = {
  // Gmail: alles mit Tag, was noch nicht verarbeitet wurde.
  MAIL_QUERY: 'subject:"[CTO-SIGNAL]" newer_than:2d -label:cto-signal-verarbeitet',
  MAX_THREADS: 25,
  LABEL_ERLEDIGT: 'cto/signal-verarbeitet',

  // GitHub
  GITHUB_API: 'https://api.github.com',
  ISSUE_LABEL: 'cto-signal',
  TITEL_CI: '[cto-signal] CI rot: ',
  TITEL_DIGEST: '[cto-signal] Dependabot: ',

  // Fallback, wenn ein Repo nicht beschreibbar ist.
  REPO_FALLBACK: 'nimmsel23/vos',

  // Telegram nur bei Produktionsbezug (Owner-Gate), nie für Routine.
  BRANCH_PRODUKTION: ['(master)', '(main)'],

  // Testlauf: Script Property DRY_RUN ist standardmäßig an.
};
