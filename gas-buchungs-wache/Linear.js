/**
 * Linear lesen (nur lesen). LINEAR_API_KEY liegt nur in den Script Properties.
 * Es gibt keinen Schreibpfad: keine Mutation, kein Kommentar, kein Label.
 */

function linearQuery_(query, variables) {
  var res = UrlFetchApp.fetch('https://api.linear.app/graphql', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: linearKey_() },
    payload: JSON.stringify({ query: query, variables: variables || {} }),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  var json = JSON.parse(res.getContentText() || '{}');
  if (code >= 300) throw new Error('Linear HTTP ' + code);
  if (json.errors) throw new Error('Linear: ' + JSON.stringify(json.errors).slice(0, 200));
  return json.data;
}

/**
 * Issues im Team, die nach `seitIso` angelegt wurden, älteste zuerst.
 * Linear sortiert absteigend (neueste zuerst). Wir lesen jede Seite.
 * Ist der Stapel größer als BUCHUNG.maxSeiten, werfen wir — der Aufrufer
 * hat dann noch nichts verschickt und den Cursor nicht bewegt.
 */
function linearNeueIssues_(seitIso) {
  var nodes = [];
  var after = null;
  var maxSeiten = BUCHUNG.maxSeiten || 40;
  var query = 'query($team:ID!,$seit:DateTimeOrDuration!,$after:String){' +
    'issues(first:50,after:$after,orderBy:createdAt,filter:{team:{id:{eq:$team}},createdAt:{gt:$seit}}){' +
    'nodes{identifier title description url createdAt labels{nodes{name}}}' +
    'pageInfo{hasNextPage endCursor}}}';
  for (var page = 0; page < maxSeiten; page++) {
    var data = linearQuery_(query, { team: teamId_(), seit: seitIso, after: after });
    var issues = data.issues;
    for (var i = 0; i < issues.nodes.length; i++) nodes.push(issues.nodes[i]);
    if (!issues.pageInfo.hasNextPage) {
      nodes.sort(function (a, b) {
        if (a.createdAt < b.createdAt) return -1;
        if (a.createdAt > b.createdAt) return 1;
        return 0;
      });
      return nodes;
    }
    after = issues.pageInfo.endCursor;
  }
  throw new Error(
    'Linear-Rückschau unvollständig: mehr als ' + (maxSeiten * 50) +
    ' Issues seit dem Cursor. Cursor bleibt stehen, keine Mail. ' +
    'BUCHUNG_CURSOR enger setzen oder maxSeiten in Config.js erhöhen.'
  );
}
