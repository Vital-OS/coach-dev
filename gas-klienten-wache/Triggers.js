/**
 * Trigger einmalig per Hand anlegen: im Editor `installTriggers` ausführen.
 * Entfernen: `removeTriggers`. Zeiten gelten in Europe/Vienna.
 */
const TRIGGER_ = [
  { fn: 'runAntwortWache', art: 'minuten', wert: 30 },
  { fn: 'runWorkoutAlert', art: 'stunden', wert: 1 },
  { fn: 'runLogBriefing', art: 'taeglich', stunde: 7 },
  { fn: 'runNachfassWecker', art: 'taeglich', stunde: 18 },
  { fn: 'runTerminVorbereitung', art: 'taeglich', stunde: 19 },
  { fn: 'runWochenendAbschluss', art: 'woche', tag: ScriptApp.WeekDay.SATURDAY, stunde: 10 },
  { fn: 'runDienstagsLieferung', art: 'woche', tag: ScriptApp.WeekDay.TUESDAY, stunde: 9 }
];

function installTriggers() {
  danielEmail_(); // bricht ab, wenn DANIEL_EMAIL fehlt
  removeTriggers();
  TRIGGER_.forEach(t => {
    const b = ScriptApp.newTrigger(t.fn).timeBased().inTimezone('Europe/Vienna');
    if (t.art === 'minuten') b.everyMinutes(t.wert).create();
    else if (t.art === 'stunden') b.everyHours(t.wert).create();
    else if (t.art === 'taeglich') b.everyDays(1).atHour(t.stunde).create();
    else b.onWeekDay(t.tag).atHour(t.stunde).create();
  });
  console.log('Trigger angelegt: ' + TRIGGER_.map(t => t.fn).join(', '));
}

function removeTriggers() {
  const namen = TRIGGER_.map(t => t.fn);
  ScriptApp.getProjectTriggers()
    .filter(t => namen.indexOf(t.getHandlerFunction()) !== -1)
    .forEach(t => ScriptApp.deleteTrigger(t));
}

/** Probelauf ohne Trigger: schickt Daniel eine Testmail. */
function testMailAnDaniel() {
  anDaniel_('Test', 'Wenn Du das liest, funktioniert der Versand an Dich.');
}
