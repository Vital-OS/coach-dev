/** Linear lesen: offene Issues mit dem Owner-Entscheidungs-Label. Nur lesen. */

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

/** Offene Issues im Team mit dem Label. null, wenn kein Schlüssel gesetzt ist. */
function linearOwnerEntscheidungen_() {
  if (!linearAktiv_()) return null;
  var q = 'query($team:String!,$label:String!){issues(first:50,filter:{team:{key:{eq:$team}},state:{type:{nin:["completed","canceled"]}},labels:{some:{name:{eqIgnoreCase:$label}}}}){nodes{identifier title url}}}';
  var data = linearAbfrage_(q, { team: linearTeam_(), label: linearOwnerLabel_() });
  return (data && data.issues && data.issues.nodes) || [];
}

function linearErreichbar_() {
  var data = linearAbfrage_('query { viewer { id } }', {});
  return !!(data && data.viewer && data.viewer.id);
}
