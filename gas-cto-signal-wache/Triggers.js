/** Trigger: alle 10 Minuten die Signal-Mails verarbeiten. */
function triggerEinrichten() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runSignalWache') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('runSignalWache').timeBased().everyMinutes(10).create();
}

function triggerEntfernen() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runSignalWache') ScriptApp.deleteTrigger(t);
  });
}
