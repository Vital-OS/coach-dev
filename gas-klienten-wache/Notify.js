/**
 * Einziger Ausgang des Skripts: eine Nachricht an Daniel selbst.
 *
 * Harte Regel: Es wird nie an Klienten, Interessenten oder Dritte geschickt
 * und es werden keine Entwürfe in Daniels Postfach angelegt. Jeder Text, der
 * an jemand anderen gehen soll, steht nur als Vorschlag in der Mail an Daniel.
 * Daniel kopiert und verschickt selbst.
 */
function anDaniel_(betreff, text) {
  const an = danielEmail_();
  // Doppelte Absicherung: Empfänger ist ausschließlich DANIEL_EMAIL.
  if (!an || an.indexOf('@') === -1) throw new Error('Ungültige DANIEL_EMAIL');
  MailApp.sendEmail({
    to: an,
    subject: '[Klienten-Wache] ' + betreff,
    body: text + '\n\n—\nAutomatisch aus gas-klienten-wache (coach-dev). Nichts davon ging an jemand anderen.',
    name: 'Klienten-Wache',
    noReply: false
  });
  hinweisInSupabase_(betreff, text);
}

/** Optional: Hinweis zusätzlich in public.coach_hinweise ablegen (sql/0006_coach_hinweise.sql). */
function hinweisInSupabase_(betreff, text) {
  if (cfg_('HINWEISE_IN_SUPABASE', 'false') !== 'true') return;
  try {
    sbInsert_('coach_hinweise', { quelle: 'gas-klienten-wache', betreff: betreff, text: text });
  } catch (e) {
    console.warn('coach_hinweise nicht geschrieben: ' + e.message);
  }
}
