/** GitHub lesen: Commits und Markdown unter org/DECISIONS/ und cto/, offene Issues mit Label owner-gate. Nur lesen. */

function githubHeaders_(roh) {
  var token = prop_('GITHUB_TOKEN');
  if (!token) throw new Error('GITHUB_TOKEN fehlt.');
  var headers = {
    Authorization: 'Bearer ' + token,
    Accept: roh ? 'application/vnd.github.raw' : 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'coach-gas-cto-wache',
  };
  return headers;
}

function commitDatum_(c) {
  var commit = c && c.commit;
  if (!commit) return '';
  return (commit.committer && commit.committer.date) || (commit.author && commit.author.date) || '';
}

function commitsListe_(repo, branch, seitIso, pfad) {
  var alle = [];
  for (var seite = 1; seite <= 2; seite++) {
    var url = 'https://api.github.com/repos/' + repo.voll + '/commits?' + queryString_({
      sha: branch,
      since: seitIso,
      path: pfad,
      per_page: 100,
      page: seite,
    });
    var json = httpJson_('GitHub Commits ' + pfad, url, { headers: githubHeaders_(false) });
    if (!Array.isArray(json)) {
      throw new Error('GitHub: ' + kuerzen_(maskieren_((json && json.message) || 'unerwartete Antwort'), 140));
    }
    if (!json.length) break;
    alle = alle.concat(json);
    if (json.length < 100) break;
  }
  return alle;
}

function commitDetail_(repo, sha) {
  var url = 'https://api.github.com/repos/' + repo.voll + '/commits/' + encodeURIComponent(sha);
  return httpJson_('GitHub Commit', url, { headers: githubHeaders_(false) });
}

function githubDateiText_(repo, pfad, sha) {
  var url = 'https://api.github.com/repos/' + repo.voll + '/contents/' + pfad.split('/').map(encodeURIComponent).join('/') + '?' + queryString_({ ref: sha });
  var text = httpAntwort_('GitHub Datei', url, { headers: githubHeaders_(true) });
  return String(text || '').slice(0, 8000);
}

/**
 * Liefert die Roh-Commits seit seitIso, Dateien schon gefiltert auf .md in den Wurzeln.
 * Titel kommen aus der ersten Überschrift, sobald der Text lesbar ist.
 */
function githubEntscheidungenSeit_(seitIso) {
  var repo = decisionsRepo_();
  var branch = decisionsBranch_();
  var nachSha = {};
  CTO_WACHE.WURZELN.forEach(function (wurzel) {
    var pfad = wurzel.replace(/\/$/, '');
    commitsListe_(repo, branch, seitIso, pfad).forEach(function (c) {
      if (c && c.sha) nachSha[c.sha] = c;
    });
  });
  var shas = Object.keys(nachSha);
  shas.sort(function (a, b) {
    return new Date(commitDatum_(nachSha[b])) - new Date(commitDatum_(nachSha[a]));
  });
  // Neueste zuerst. Commits ohne Entscheidungs-.md werden übersprungen und verdrängen keine Datei.
  // Sobald MAX_PUNKTE verschiedene Pfade da sind, sind ältere Pfade nur noch Platz 16 und fallen weg.
  var roh = [];
  var pfade = {};
  var abrufe = 0;
  for (var i = 0; i < shas.length; i++) {
    if (Object.keys(pfade).length >= CTO_WACHE.MAX_PUNKTE) break;
    if (abrufe >= CTO_WACHE.MAX_COMMIT_ABRUFE) {
      console.log('Hinweis: ' + (shas.length - i) + ' weitere Commits nicht gelesen (Grenze ' + CTO_WACHE.MAX_COMMIT_ABRUFE + ' Abrufe).');
      break;
    }
    abrufe++;
    var sha = shas[i];
    var kurz = nachSha[sha];
    var detail = commitDetail_(repo, sha);
    var dateien = (detail.files || []).map(function (f) {
      return { pfad: f.filename, status: f.status };
    }).filter(function (d) {
      return dateiGeaendert_(d.status) && istEntscheidungsPfad_(d.pfad);
    });
    if (!dateien.length) continue;
    dateien.forEach(function (d) { pfade[d.pfad] = 1; });
    roh.push({
      sha: sha,
      commitUrl: (detail.html_url || kurz.html_url || ''),
      datum: commitDatum_(detail) || commitDatum_(kurz),
      dateien: dateien,
      texte: {},
    });
  }
  var auswahl = entscheidungenSammeln_(roh, { seit: seitIso, repo: repo.voll, max: CTO_WACHE.MAX_PUNKTE });
  auswahl.forEach(function (e) {
    try {
      var text = githubDateiText_(repo, e.pfad, e.sha);
      var titel = ersteUeberschrift_(text);
      if (titel) e.titel = titel;
    } catch (err) {
      console.log('Titel nicht lesbar für ' + e.pfad + ': ' + maskieren_(err.message));
    }
  });
  return auswahl;
}

/** Kleiner Lesezugriff für einrichtungPruefen. Wirft bei Fehler. */
function githubErreichbar_() {
  var repo = decisionsRepo_();
  var url = 'https://api.github.com/repos/' + repo.voll;
  var json = httpJson_('GitHub Repo', url, { headers: githubHeaders_(false) });
  return { repo: repo.voll, privat: !!json.private, defaultBranch: json.default_branch || '' };
}

/** Offene Issues im Entscheidungs-Repo mit dem Owner-Label (Standard owner-gate). Pull Requests zählen nicht. */
function githubOwnerEntscheidungen_() {
  var repo = decisionsRepo_();
  var url = 'https://api.github.com/repos/' + repo.voll + '/issues?' + queryString_({
    labels: ownerLabel_(), state: 'open', per_page: 50, sort: 'created', direction: 'desc',
  });
  var json = httpJson_('GitHub Issues', url, { headers: githubHeaders_(false) });
  if (!Array.isArray(json)) {
    throw new Error('GitHub: ' + kuerzen_(maskieren_((json && json.message) || 'unerwartete Antwort'), 140));
  }
  return json.filter(function (i) { return !i.pull_request; }).map(function (i) {
    return { nummer: i.number, title: i.title || '', url: i.html_url || '' };
  });
}
