/** GitHub lesen (Suche über alle Repos eines Owners). Nur lesen. */
function githubTokenFuer_(owner) {
  var spezifisch = prop_('GITHUB_TOKEN_' + String(owner).toUpperCase().replace(/[^A-Z0-9]/g, '_'));
  return spezifisch || prop_('GITHUB_TOKEN');
}

function githubSuche_(owner, suchtext) {
  var token = githubTokenFuer_(owner);
  var headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = 'Bearer ' + token;
  var items = [];
  var total = 0;
  for (var seite = 1; seite <= CEO_WACHE.MAX_SEITEN; seite++) {
    var url = 'https://api.github.com/search/issues?' + queryString_({
      q: suchtext + ' user:' + owner, per_page: 100, page: seite, sort: 'updated', order: 'desc',
    });
    var json = httpJson_('GitHub ' + owner, url, { headers: headers });
    total = json.total_count;
    items = items.concat(json.items || []);
    if (items.length >= total || !(json.items || []).length) break;
  }
  return { total: total, items: items, mitToken: !!token };
}

/** Über alle Owner. Gibt {items, total, ohneToken:[owner]} zurück. Ein Owner mit Fehler bricht nicht alles ab. */
function githubAlle_(suchtext) {
  var items = [];
  var total = 0;
  var ohneToken = [];
  var fehler = [];
  githubOwners_().forEach(function (owner) {
    try {
      var r = githubSuche_(owner, suchtext);
      items = items.concat(r.items);
      total += r.total;
      if (!r.mitToken) ohneToken.push(owner);
    } catch (e) {
      fehler.push(maskieren_(e.message));
    }
  });
  if (!items.length && fehler.length) throw new Error(fehler.join(' | '));
  return { items: items, total: total, ohneToken: ohneToken, fehler: fehler };
}

function githubZeile_(i, jetzt) {
  var art = i.pull_request ? 'PR' : 'Issue';
  return '• ' + repoName_(i.repository_url) + '#' + i.number + ' ' + kuerzen_(i.title, 90) + ' [' + art + ', ' + i.user.login +
    ', zuletzt ' + datumKurz_(new Date(i.updated_at)) + ', ' + alterTage_(i.created_at, jetzt) + ' Tage alt] ' + i.html_url;
}

function githubHinweise_(r) {
  var h = [];
  if (r.ohneToken.length) h.push('Hinweis: ohne GITHUB_TOKEN für ' + r.ohneToken.join(', ') + ' nur öffentliche Repos sichtbar.');
  r.fehler.forEach(function (f) { h.push('Hinweis: ' + f); });
  return h;
}

/** Offene Issues mit dem Lead-Label (Standard „Interessent“) über alle Owner. */
function githubLeads_() {
  return githubAlle_('is:issue is:open label:"' + leadLabel_() + '"');
}

function leadLabel_() {
  return cfg_('LEAD_LABEL', CEO_WACHE.LEAD_LABEL);
}

/** JOURNAL_ISSUE als owner/repo#Nummer. Leer oder ungültig gibt null. */
function journalIssueZiel_() {
  var m = String(cfg_('JOURNAL_ISSUE', CEO_WACHE.JOURNAL_ISSUE)).trim().match(/^([\w.-]+\/[\w.-]+)#(\d+)$/);
  return m ? { repo: m[1], nummer: Number(m[2]), text: m[1] + '#' + m[2] } : null;
}

/**
 * Ein einzeiliger Kommentar auf dem Journal-Issue (GitHub). Der einzige Schreibzugriff der CEO-Wache
 * auf GitHub. Nur einmal je Kalendertag, nie im Testlauf. Ohne JOURNAL_ISSUE passiert nichts.
 * Token: GITHUB_ISSUES_TOKEN, sonst der Owner-Token, sonst GITHUB_TOKEN (Recht „Issues: Lesen und Schreiben“).
 */
function githubKommentar_(text, tag) {
  if (cfg_('JOURNAL_KOMMENTAR', 'true').toLowerCase() === 'false') return 'aus (JOURNAL_KOMMENTAR=false)';
  var ziel = journalIssueZiel_();
  if (!ziel) return 'übersprungen (JOURNAL_ISSUE nicht gesetzt)';
  if (istTestlauf_()) {
    console.log('[Testlauf] Kommentar auf ' + ziel.text + ' (nicht geschrieben): ' + text);
    return 'Testlauf';
  }
  if (prop_('journal_kommentar') === tag) return 'für ' + tag + ' schon geschrieben';
  var token = prop_('GITHUB_ISSUES_TOKEN') || githubTokenFuer_(ziel.repo.split('/')[0]);
  if (!token) return 'übersprungen (GITHUB_ISSUES_TOKEN oder GITHUB_TOKEN fehlt)';
  httpJson_('GitHub Kommentar ' + ziel.text, 'https://api.github.com/repos/' + ziel.repo + '/issues/' + ziel.nummer + '/comments', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    payload: JSON.stringify({ body: text }),
  });
  setProp_('journal_kommentar', tag);
  return 'geschrieben auf ' + ziel.text;
}
