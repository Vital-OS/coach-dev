/**
 * Buffer lesen (GraphQL, https://api.buffer.com, Key „Bearer“). Buffer kennt nur Beiträge,
 * die über Buffer laufen. Direkt in Instagram oder LinkedIn gepostete Videos sieht das Skript nicht.
 */
function bufferAktiv_() {
  return !!prop_('BUFFER_API_KEY');
}

function bufferAbfrage_(query, variables) {
  var json = httpJson_('Buffer', 'https://api.buffer.com', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + prop_('BUFFER_API_KEY') },
    payload: JSON.stringify({ query: query, variables: variables || {} }),
  });
  if (json.errors) throw new Error('Buffer: ' + kuerzen_(maskieren_(JSON.stringify(json.errors)), 160));
  return json.data;
}

function bufferOrgId_() {
  var fest = prop_('BUFFER_ORG_ID');
  if (fest) return fest;
  var data = bufferAbfrage_('query{account{organizations{id name}}}');
  var orgs = (data.account && data.account.organizations) || [];
  if (!orgs.length) throw new Error('Buffer: keine Organisation im Konto gefunden');
  if (orgs.length > 1) console.warn('Buffer: mehrere Organisationen, die erste wird genommen. BUFFER_ORG_ID setzt eine feste.');
  return orgs[0].id;
}

function bufferKanaele_(orgId) {
  var data = bufferAbfrage_('query($input:ChannelsInput!){channels(input:$input){id name displayName service isDisconnected}}',
    { input: { organizationId: orgId } });
  return data.channels || [];
}

/** Gesendete Posts, die seit `startIso` erstellt oder terminiert wurden (Buffer-Filter startDate). */
function bufferGesendet_(orgId, startIso, kanalIds) {
  var posts = [];
  var after = null;
  var filter = { status: ['sent'], startDate: startIso };
  if (kanalIds && kanalIds.length) filter.channelIds = kanalIds;
  for (var seite = 0; seite < CEO_WACHE.MAX_SEITEN; seite++) {
    var data = bufferAbfrage_(
      'query($input:PostsInput!,$after:String){posts(first:50,after:$after,input:$input){edges{node{id status sentAt dueAt channelId channelService text externalLink assets{type}}}pageInfo{endCursor hasNextPage}}}',
      { input: { organizationId: orgId, filter: filter }, after: after });
    var p = data.posts;
    posts = posts.concat((p.edges || []).map(function (e) { return e.node; }));
    if (!p.pageInfo.hasNextPage) break;
    after = p.pageInfo.endCursor;
  }
  return posts;
}
