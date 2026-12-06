/**
 * Linear, Workspace Eldanioo, Team ELD. Lesen immer, Schreiben nur außerhalb des Testlaufs.
 */

function linearQuery_(query, variables) {
  var key = prop_('LINEAR_API_KEY');
  if (!key) throw new Error('LINEAR_API_KEY fehlt');
  var res = http_(PRW.LINEAR_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: key },
    payload: JSON.stringify({ query: query, variables: variables || {} }),
  });
  var json;
  try { json = JSON.parse(res.text); } catch (e) { throw new Error('Linear antwortet nicht als JSON'); }
  if (res.code !== 200 || (json.errors && json.errors.length)) {
    throw new Error('Linear: ' + (json.errors ? JSON.stringify(json.errors).slice(0, 180) : 'HTTP ' + res.code));
  }
  return json.data || {};
}

function linearKontext_() {
  var data = linearQuery_(
    'query($team:String!,$projekt:String!){ organization { name } teams(filter:{key:{eq:$team}}){ nodes { id key } } workflowStates(filter:{team:{key:{eq:$team}}}){ nodes { id name type } } projects(filter:{name:{eq:$projekt}}){ nodes { id name } } }',
    { team: teamKey_(), projekt: projektName_() }
  );
  var org = (data.organization && data.organization.name) || '';
  if (org.toLowerCase() !== PRW.LINEAR_WORKSPACE.toLowerCase()) {
    throw new Error('Linear-Workspace ist „' + org + '“, erwartet ' + PRW.LINEAR_WORKSPACE);
  }
  var team = ((data.teams || {}).nodes || [])[0];
  if (!team) throw new Error('Linear-Team ' + teamKey_() + ' nicht gefunden');
  var projekt = ((data.projects || {}).nodes || [])[0];
  if (!projekt) throw new Error('Linear-Projekt „' + projektName_() + '“ nicht gefunden');
  var wahl = statusWaehlen_((data.workflowStates || {}).nodes || [], statusName_());
  return { team: team, projekt: projekt, state: wahl.state, fallback: wahl.fallback };
}

function linearFeuerIssues_() {
  var data = linearQuery_(
    'query($team:String!,$such:String!){ issues(first:20, filter:{ team:{key:{eq:$team}}, title:{contains:$such} }){ nodes { id identifier title url description state { name } children { nodes { id identifier title url state { name } } } } } }',
    { team: teamKey_(), such: 'THE FIRE Entwürfe zur Freigabe' }
  );
  return ((data.issues || {}).nodes) || [];
}

function linearSchreiben_(query, variables, testlauf, art) {
  if (testlauf) {
    console.log('[Testlauf] kein Linear-Schreiben (' + art + ')');
    return { testlauf: true, id: 'test-' + art, identifier: 'TEST', url: 'https://linear.app/test/' + encodeURIComponent(art) };
  }
  return linearQuery_(query, variables);
}

function linearIssueAnlegen_(eingabe, testlauf) {
  var data = linearSchreiben_(
    'mutation($input:IssueCreateInput!){ issueCreate(input:$input){ success issue { id identifier url } } }',
    { input: eingabe },
    testlauf,
    eingabe.title || 'issue'
  );
  if (testlauf) return { id: data.id, identifier: data.identifier, url: data.url };
  var issue = ((data.issueCreate || {}).issue) || {};
  if (!issue.id) throw new Error('Linear hat das Issue nicht angelegt');
  return issue;
}

function linearKommentar_(issueId, body, testlauf) {
  linearSchreiben_(
    'mutation($id:String!,$body:String!){ commentCreate(input:{issueId:$id, body:$body}){ success } }',
    { id: issueId, body: body },
    testlauf,
    'Kommentar'
  );
}
