/** GitHub REST via UrlFetchApp – Issues anlegen, Dedupe über offene Issues. */
function ghFetch_(pfad, methode, payload) {
  var token = cfg_('GITHUB_TOKEN', '');
  if (!token) throw new Error('Script Property GITHUB_TOKEN fehlt.');
  var res = UrlFetchApp.fetch(SIGNAL.GITHUB_API + pfad, {
    method: methode,
    contentType: 'application/json',
    headers: {
      'Authorization': 'Bearer ' + token,
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'cto-signal-wache'
    },
    payload: payload ? JSON.stringify(payload) : undefined,
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var body = JSON.parse(res.getContentText() || '{}');
  if (code >= 400) throw new Error('GitHub ' + code + ' (' + pfad + '): ' + (body.message || ''));
  return body;
}

/** Offene cto-signal-Issues eines Repos, Titel als Map. */
function offeneSignalIssues_(repo) {
  var issues = ghFetch_('/repos/' + repo + '/issues?state=open&labels=' + encodeURIComponent(SIGNAL.ISSUE_LABEL) + '&per_page=50', 'get');
  var map = {};
  (issues || []).forEach(function (i) {
    if (!i.pull_request) map[i.title] = i.number; // PRs zählen nicht als Issues.
  });
  return map;
}

/** Label sicherstellen (anlegen, falls im Repo unbekannt). */
function labelSicherstellen_(repo) {
  try {
    ghFetch_('/repos/' + repo + '/labels', 'post', {
      name: SIGNAL.ISSUE_LABEL,
      color: 'd73a4a',
      description: 'Automatisch aus [CTO-SIGNAL]-Mails (CTO-Signal-Wache)'
    });
  } catch (e) { /* existiert schon – egal */ }
}

/** Legt ein Issue an; gibt die Nummer zurück. */
function issueAnlegen_(repo, titel, body) {
  labelSicherstellen_(repo);
  var issue = ghFetch_('/repos/' + repo + '/issues', 'post', {
    title: titel, body: body, labels: [SIGNAL.ISSUE_LABEL]
  });
  return issue.number;
}

/** Kommentar an ein bestehendes Issue. */
function issueKommentieren_(repo, nummer, text) {
  ghFetch_('/repos/' + repo + '/issues/' + nummer + '/comments', 'post', { body: text });
}
