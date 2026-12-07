/** Linear lesen (nur lesen). LINEAR_API_KEY liegt nur in den Script Properties. */
function linearAktiv_() {
  return !!cfg_('LINEAR_API_KEY', '');
}

function linearQuery_(query, variables) {
  const res = UrlFetchApp.fetch('https://api.linear.app/graphql', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: cfg_('LINEAR_API_KEY', '') },
    payload: JSON.stringify({ query: query, variables: variables || {} }),
    muteHttpExceptions: true
  });
  const json = JSON.parse(res.getContentText());
  if (json.errors) throw new Error('Linear: ' + JSON.stringify(json.errors).slice(0, 200));
  return json.data;
}

/** Offene Issues im Team (Default ELD), die länger als `tage` nicht angefasst wurden. */
function linearLiegengeblieben_(tage) {
  if (!linearAktiv_()) return [];
  const team = cfg_('LINEAR_TEAM_KEY', 'ELD');
  const grenze = new Date(Date.now() - tage * 86400000).toISOString();
  const data = linearQuery_(
    'query($team:String!,$vor:DateTimeOrDuration!){issues(first:50,filter:{team:{key:{eq:$team}},state:{type:{nin:["completed","canceled"]}},updatedAt:{lt:$vor}}){nodes{identifier title url updatedAt}}}',
    { team: team, vor: grenze }
  );
  return data.issues.nodes;
}
