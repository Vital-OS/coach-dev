/**
 * Einziger Ausgang: eine Mail an Daniel selbst.
 *
 * Es wird nie an Klienten oder Dritte geschickt und nichts in Linear
 * oder in ein Repo geschrieben. Der Mailtext ist die einzige Stelle,
 * an der Titel und Link das Skript verlassen.
 */
function anDaniel_(betreff, text) {
  var an = danielEmail_();
  if (!an || an.indexOf('@') === -1) throw new Error('Ungültige DANIEL_EMAIL');
  MailApp.sendEmail({
    to: an,
    subject: '[Buchungs-Wache] ' + betreff,
    body: text + '\n\n—\nAutomatisch aus gas-buchungs-wache (coach-dev). Nur an Dich. Nichts in Linear oder ins Repo geschrieben.',
    name: 'Buchungs-Wache'
  });
}
