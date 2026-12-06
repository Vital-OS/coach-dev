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
 * Höchstens ein paar Seiten — ein Stundenlauf erzeugt keine Massen.
 */
function linearNeueIssues_(seitIso) {
  var nodes = [];
  var after = null;
  var query = 'query($team:ID!,$seit:DateTimeOrDuration!,$after:String){' +
    'issues(first:50,after:$after,orderBy:createdAt,filter:{team:{id:{eq:$team}},createdAt:{gt:$seit}}){' +
    'nodes{identifier title description url createdAt labels{nodes{name}}}' +
    'pageInfo{hasNextPage endCursor}}}';
  for (var page = 0; page < 4; page++) {
    var data = linearQuery_(query, { team: teamId_(), seit: seitIso, after: after });
    var issues = data.issues;
    for (var i = 0; i < issues.nodes.length; i++) nodes.push(issues.nodes[i]);
    if (!issues.pageInfo.hasNextPage) break;
    after = issues.pageInfo.endCursor;
  }
  nodes.sort(function (a, b) {
    if (a.createdAt < b.createdAt) return -1;
    if (a.createdAt > b.createdAt) return 1;
    return 0;
  });
  return nodes;
}
