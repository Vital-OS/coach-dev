/**
 * GitHub-Issues als Ablage für die THE-FIRE-Entwürfe.
 * Lesen immer, Schreiben nur außerhalb des Testlaufs.
 *
 * Repo: ISSUE_REPO (Standard nimmsel23/vos). Token: GITHUB_ISSUES_TOKEN, sonst GITHUB_TOKEN,
 * mit Recht „Issues: Lesen und Schreiben“ auf diesem Repo. Der Token steht nur im Header.
 * „Wartet auf Daniel“ heißt: Issue offen und Label owner-gate. Freigabe = Issue schließen.
 */

function issueRepo_() { return prop_('ISSUE_REPO') || PRW.ISSUE_REPO; }
function issueToken_() { return prop_('GITHUB_ISSUES_TOKEN') || prop_('GITHUB_TOKEN'); }
function statusName_() { return PRW.STATUS_WARTET; }

function githubApi_(methode, pfad, payload) {
  var token = issueToken_();
  if (!token) throw new Error('GITHUB_TOKEN fehlt');
  var opt = {
    method: methode,
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'coach-gas-pr-wache',
    },
  };
  if (payload) {
    opt.contentType = 'application/json';
    opt.payload = JSON.stringify(payload);
  }
  var res = http_('https://api.github.com' + pfad, opt);
  var json;
  try { json = res.text ? JSON.parse(res.text) : {}; } catch (e) { json = {}; }
  if (res.code < 200 || res.code >= 300) {
    var grund = json && json.message ? String(json.message).slice(0, 120) : 'keine Antwort';
    throw new Error('GitHub ' + methode + ' ' + pfad.split('?')[0] + ': HTTP ' + res.code + ' ' + grund);
  }
  return json;
}

/** Prüft, dass das Issue-Repo erreichbar ist, Issues hat und der Token schreiben darf. */
function githubIssueKontext_() {
  var repo = issueRepo_();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('ISSUE_REPO muss owner/name sein');
  var json = githubApi_('get', '/repos/' + repo);
  if (json.has_issues === false) throw new Error('Issues sind im Repo ' + repo + ' ausgeschaltet');
  var darf = !(json.permissions && json.permissions.push === false);
  return { repo: repo, privat: !!json.private, schreiben: darf };
}

function githubStatus_(issue) {
  if (issue.state === 'closed') return 'Erledigt';
  var labels = (issue.labels || []).map(function (l) { return typeof l === 'string' ? l : l.name; });
  return labels.indexOf(PRW.LABEL_WARTET) !== -1 ? PRW.STATUS_WARTET : 'Offen';
}

function elternNummer_(body) {
  var m = String(body || '').match(/^Teil von #(\d+)/m);
  return m ? Number(m[1]) : 0;
}

/** Die Entwurfs-Issues (Label pr-entwurf) als Knoten mit Kindern, neueste zuerst. Pull Requests zählen nicht. */
function githubFeuerIssues_() {
  var liste = githubApi_('get', '/repos/' + issueRepo_() + '/issues?' + [
    'labels=' + encodeURIComponent(PRW.LABEL_ENTWURF), 'state=all', 'per_page=100', 'sort=created', 'direction=desc',
  ].join('&'));
  var alle = (Array.isArray(liste) ? liste : []).filter(function (i) { return !i.pull_request; });
  var eltern = [];
  var kinder = {};
  alle.forEach(function (i) {
    var node = { id: i.number, title: i.title, url: i.html_url, description: i.body || '', state: { name: githubStatus_(i) } };
    var vater = elternNummer_(i.body);
    if (vater) {
      (kinder[vater] = kinder[vater] || []).push(node);
    } else if (i.title.indexOf('THE FIRE Entwürfe zur Freigabe') !== -1) {
      eltern.push(node);
    }
  });
  eltern.forEach(function (n) { n.children = { nodes: kinder[n.id] || [] }; });
  return eltern;
}

function githubIssueAnlegen_(titel, body, labels, testlauf) {
  if (testlauf) {
    console.log('[Testlauf] kein GitHub-Issue angelegt: ' + titel);
    return { id: 0, url: 'https://github.com/' + issueRepo_() + '/issues/0 (Testlauf)' };
  }
  var json = githubApi_('post', '/repos/' + issueRepo_() + '/issues', { title: titel, body: body, labels: labels });
  if (!json.number) throw new Error('GitHub hat das Issue nicht angelegt');
  return { id: json.number, url: json.html_url };
}

function githubKommentar_(nummer, body, testlauf) {
  if (testlauf) {
    console.log('[Testlauf] kein GitHub-Kommentar auf #' + nummer);
    return;
  }
  githubApi_('post', '/repos/' + issueRepo_() + '/issues/' + nummer + '/comments', { body: body });
}
