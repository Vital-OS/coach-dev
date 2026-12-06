/** Linear lesen. Einziger Schreibzugriff: ein Kommentar auf JOURNAL_ISSUE (Journal-Check). */
function linearAktiv_() {
  return !!prop_('LINEAR_API_KEY');
}

function linearAbfrage_(query, variables) {
  var json = httpJson_('Linear', 'https://api.linear.app/graphql', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: prop_('LINEAR_API_KEY') },
    payload: JSON.stringify({ query: query, variables: variables || {} }),
  });
  if (json.errors) throw new Error('Linear: ' + kuerzen_(maskieren_(JSON.stringify(json.errors)), 160));
  return json.data;
}

function linearTeam_() {
  return cfg_('LINEAR_TEAM_KEY', CEO_WACHE.LINEAR_TEAM);
}

/** Seitenweise lesen. `deklaration` nennt die GraphQL-Variablen (ohne $after), `filterText` ist der issues-Filter. */
function linearIssues_(deklaration, filterText, variables) {
  var alle = [];
  var after = null;
  var q = 'query(' + deklaration + ',$after:String){issues(first:100,after:$after,filter:' + filterText +
    '){nodes{identifier title url priorityLabel dueDate createdAt updatedAt completedAt state{name type}}pageInfo{hasNextPage endCursor}}}';
  for (var seite = 0; seite < CEO_WACHE.MAX_SEITEN; seite++) {
    var vars = { after: after };
    Object.keys(variables || {}).forEach(function (k) { vars[k] = variables[k]; });
    var data = linearAbfrage_(q, vars);
    alle = alle.concat(data.issues.nodes);
    if (!data.issues.pageInfo.hasNextPage) break;
    after = data.issues.pageInfo.endCursor;
  }
  return alle;
}

/** Alle offenen Issues im Team (nicht erledigt, nicht abgebrochen). */
function linearOffene_() {
  return linearIssues_('$team:String!', '{team:{key:{eq:$team}},state:{type:{nin:["completed","canceled"]}}}', { team: linearTeam_() });
}

/** Im Zeitraum erledigte Issues. */
function linearErledigtSeit_(isoSeit) {
  return linearIssues_('$team:String!,$seit:DateTimeOrDuration', '{team:{key:{eq:$team}},completedAt:{gte:$seit}}',
    { team: linearTeam_(), seit: isoSeit });
}

/** Offene Issues mit dem Lead-Label (Standard „Interessent“). */
function linearLeads_() {
  return linearIssues_('$team:String!,$label:String!',
    '{team:{key:{eq:$team}},state:{type:{nin:["completed","canceled"]}},labels:{some:{name:{eqIgnoreCase:$label}}}}',
    { team: linearTeam_(), label: cfg_('LINEAR_LEAD_LABEL', CEO_WACHE.LINEAR_LEAD_LABEL) });
}

function linearIssueZeile_(i) {
  var teile = [i.identifier + ' ' + kuerzen_(i.title, 90)];
  var meta = [];
  if (i.state && i.state.name) meta.push(i.state.name);
  if (i.priorityLabel && i.priorityLabel !== 'No priority') meta.push(i.priorityLabel);
  if (i.dueDate) meta.push('fällig ' + i.dueDate.slice(8, 10) + '.' + i.dueDate.slice(5, 7) + '.');
  if (meta.length) teile.push('[' + meta.join(', ') + ']');
  teile.push(i.url);
  return '• ' + teile.join(' ');
}

/** Ein einzeiliger Kommentar auf dem Journal-Issue. Nur einmal je Kalendertag, nie im Testlauf. */
function linearKommentar_(text, tag) {
  if (cfg_('LINEAR_KOMMENTAR', 'true').toLowerCase() === 'false') return 'aus (LINEAR_KOMMENTAR=false)';
  if (!linearAktiv_()) return 'übersprungen (LINEAR_API_KEY fehlt)';
  var ident = cfg_('JOURNAL_ISSUE', CEO_WACHE.JOURNAL_ISSUE);
  if (istTestlauf_()) {
    console.log('[Testlauf] Kommentar auf ' + ident + ' (nicht geschrieben): ' + text);
    return 'Testlauf';
  }
  if (prop_('journal_kommentar') === tag) return 'für ' + tag + ' schon geschrieben';
  var data = linearAbfrage_('query($id:String!){issue(id:$id){id}}', { id: ident });
  if (!data.issue || !data.issue.id) throw new Error('Linear: Issue ' + ident + ' nicht gefunden');
  var res = linearAbfrage_('mutation($input:CommentCreateInput!){commentCreate(input:$input){success}}',
    { input: { issueId: data.issue.id, body: text } });
  if (!res.commentCreate || !res.commentCreate.success) throw new Error('Linear: Kommentar auf ' + ident + ' nicht gespeichert');
  setProp_('journal_kommentar', tag);
  return 'geschrieben';
}
