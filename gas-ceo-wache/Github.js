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
