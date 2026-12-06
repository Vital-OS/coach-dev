/**
 * Lesen: vitalos.at, YouTube, optionales Google-Profil, Repo nimmsel23/Vitaltrainer.
 * Nichts wird geschrieben. Kein Buffer, kein willhaben, kein Profil-Update.
 */

function vitalosHolen_() {
  var basis = normUrl_(prop_('VITALOS_URL') || PRW.VITALOS_URL);
  var startUrl = basis;
  var start = http_(startUrl);
  if (start.code !== 200) throw new Error('vitalos.at nicht lesbar (' + start.code + ')');
  var plan = seitenPlan_(basis, start.text);
  var seiten = [];
  plan.forEach(function (url) {
    var res = url === startUrl ? start : http_(url);
    if (res.code !== 200) {
      console.log('Seite übersprungen ' + url + ' (' + res.code + ')');
      return;
    }
    seiten.push({
      id: url,
      text: htmlZuText_(res.text).slice(0, PRW.TEXT_MAX),
      oeffentlich: true,
      hit: istHitQuelle_(url),
      impressum: /impressum/i.test(url),
    });
  });
  return seiten;
}

function gbpHolen_() {
  var url = prop_('GBP_TEXT_URL');
  var manuell = prop_('GBP_TEXT');
  if (!url && !manuell) {
    console.log('Google Business Profile nicht scriptbar');
    return [];
  }
  var out = [];
  if (manuell) {
    out.push({ id: 'gbp:manuell', text: manuell.slice(0, PRW.TEXT_MAX), oeffentlich: true, hit: false, impressum: false });
  }
  if (url) {
    var res = http_(url);
    if (res.code === 200) {
      out.push({ id: url, text: htmlZuText_(res.text).slice(0, PRW.TEXT_MAX), oeffentlich: true, hit: istHitQuelle_(url), impressum: false });
    } else {
      console.log('GBP_TEXT_URL nicht lesbar (' + res.code + ')');
    }
  }
  return out;
}

function youtubeApi_(channel, key) {
  var kanal = http_('https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=' + encodeURIComponent(channel) + '&key=' + encodeURIComponent(key));
  if (kanal.code !== 200) throw new Error('YouTube channels HTTP ' + kanal.code);
  var playlist = ((((JSON.parse(kanal.text).items || [])[0] || {}).contentDetails || {}).relatedPlaylists || {}).uploads;
  if (!playlist) return [];
  var liste = http_('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=' + PRW.MAX_VIDEOS + '&playlistId=' + encodeURIComponent(playlist) + '&key=' + encodeURIComponent(key));
  if (liste.code !== 200) throw new Error('YouTube playlist HTTP ' + liste.code);
  return ((JSON.parse(liste.text).items) || []).map(function (item) {
    var sn = item.snippet || {};
    var id = (sn.resourceId && sn.resourceId.videoId) || '';
    return { id: id, titel: sn.title || '', text: sn.description || '' };
  });
}

function youtubeHolen_() {
  var channel = prop_('YOUTUBE_CHANNEL_ID');
  if (!channel) {
    console.log('YouTube nicht eingerichtet (YOUTUBE_CHANNEL_ID)');
    return [];
  }
  var key = prop_('YOUTUBE_API_KEY');
  if (key) {
    try { return youtubeApi_(channel, key); }
    catch (e) { console.log('YouTube Data API fehlgeschlagen, RSS: ' + e.message); }
  }
  var res = http_('https://www.youtube.com/feeds/videos.xml?channel_id=' + encodeURIComponent(channel));
  if (res.code !== 200) {
    console.log('YouTube-RSS nicht lesbar (' + res.code + ')');
    return [];
  }
  return youtubeRssLesen_(res.text).slice(0, PRW.MAX_VIDEOS);
}

function githubFetch_(url) {
  var token = prop_('GITHUB_TOKEN');
  return http_(url, {
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'coach-gas-pr-wache',
    },
  });
}

function githubSammeln_(pfad, budget, tiefe) {
  if (budget.n <= 0 || tiefe > 2) return [];
  var url = 'https://api.github.com/repos/' + githubRepo_() + '/contents/' + pfad;
  var res = githubFetch_(url);
  if (res.code !== 200) {
    console.log('GitHub ' + pfad + ' nicht lesbar (' + res.code + ')');
    return [];
  }
  var data;
  try { data = JSON.parse(res.text); } catch (e) { return []; }
  var eintraege = Array.isArray(data) ? data : [data];
  var out = [];
  eintraege.forEach(function (e) {
    if (budget.n <= 0 || !e) return;
    if (e.type === 'dir' && e.path) {
      out = out.concat(githubSammeln_(e.path, budget, tiefe + 1));
      return;
    }
    if (e.type !== 'file' || !e.download_url) return;
    var roh = http_(e.download_url, { headers: { Authorization: 'Bearer ' + prop_('GITHUB_TOKEN'), 'User-Agent': 'coach-gas-pr-wache' } });
    if (roh.code !== 200) return;
    budget.n -= 1;
    out.push({ pfad: e.path || pfad, text: roh.text.slice(0, PRW.TEXT_MAX) });
  });
  return out;
}

function githubHolen_() {
  if (!prop_('GITHUB_TOKEN')) {
    console.log('GITHUB_TOKEN fehlt');
    return [];
  }
  var budget = { n: PRW.MAX_DATEIEN };
  var out = [];
  PRW.GITHUB_PFADE.forEach(function (pfad) {
    out = out.concat(githubSammeln_(pfad, budget, 0));
  });
  return out;
}

function quellenLesen_() {
  var alle = [];
  vitalosHolen_().forEach(function (s) { alle.push(s); });
  gbpHolen_().forEach(function (s) { alle.push(s); });
  youtubeHolen_().forEach(function (v) {
    alle.push({
      id: 'youtube:' + (v.titel || v.id),
      text: (v.titel || '') + '\n' + (v.text || ''),
      oeffentlich: true,
      hit: istHitQuelle_(v.titel || ''),
      impressum: false,
    });
  });
  githubHolen_().forEach(function (f) {
    alle.push({
      id: f.pfad,
      text: f.text,
      oeffentlich: false,
      hit: istHitQuelle_(f.pfad),
      impressum: false,
    });
  });
  return alle;
}
