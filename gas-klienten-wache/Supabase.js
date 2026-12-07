/**
 * Lesen aus dem Supabase-Projekt vos (crm_clients, crm_notes, crm_anamnesis,
 * the_fire_enrollments). SUPABASE_SECRET_KEY ist ein Server-Schlüssel und liegt
 * nur in den Script Properties.
 */
function sbAktiv_() {
  return !!(cfg_('SUPABASE_URL', '') && cfg_('SUPABASE_SECRET_KEY', ''));
}

function sbFetch_(method, pfad, payload) {
  const url = cfg_('SUPABASE_URL', '').replace(/\/$/, '') + '/rest/v1/' + pfad;
  const key = cfg_('SUPABASE_SECRET_KEY', '');
  const res = UrlFetchApp.fetch(url, {
    method: method,
    contentType: 'application/json',
    headers: { apikey: key, Authorization: 'Bearer ' + key, Prefer: 'return=minimal' },
    payload: payload ? JSON.stringify(payload) : undefined,
    muteHttpExceptions: true
  });
  const code = res.getResponseCode();
  if (code >= 300) throw new Error('Supabase ' + code + ': ' + res.getContentText().slice(0, 200));
  const body = res.getContentText();
  return body ? JSON.parse(body) : null;
}

function sbSelect_(tabelle, query) {
  if (!sbAktiv_()) return [];
  return sbFetch_('get', tabelle + (query || '')) || [];
}

function sbInsert_(tabelle, zeile) {
  if (!sbAktiv_()) return;
  sbFetch_('post', tabelle, zeile);
}

/** Aktive Klientenakten mit THE-FIRE-Bezug, Anamnese- und Notizstand. */
function aktiveKlienten_() {
  const klienten = sbSelect_('crm_clients', '?select=id,full_name,email,phone,status,fire_enrollment_id&status=eq.active');
  if (!klienten.length) return [];
  const ids = klienten.map(k => k.id).join(',');
  const anamnese = sbSelect_('crm_anamnesis', '?select=client_id,goals&client_id=in.(' + ids + ')');
  const notizen = sbSelect_('crm_notes', '?select=client_id,kind,body,occurred_at&client_id=in.(' + ids + ')&order=occurred_at.desc&limit=500');
  const fireIds = klienten.map(k => k.fire_enrollment_id).filter(Boolean);
  const fire = fireIds.length
    ? sbSelect_('the_fire_enrollments', '?select=id,actual_start_date,scheduled_start_at,purchase_kind&id=in.(' + fireIds.join(',') + ')')
    : [];
  return klienten.map(k => {
    const n = notizen.filter(x => x.client_id === k.id);
    return {
      id: k.id,
      name: k.full_name,
      email: k.email,
      phone: k.phone,
      anamnese: anamnese.some(a => a.client_id === k.id),
      letzteSession: n.find(x => x.kind === 'session') || null,
      einverstaendnis: n.some(x => x.kind === 'contract'),
      fire: fire.find(f => f.id === k.fire_enrollment_id) || null
    };
  });
}

function fireStart_(fire) {
  if (!fire) return null;
  if (fire.actual_start_date) return new Date(fire.actual_start_date + 'T00:00:00');
  if (fire.scheduled_start_at) return new Date(fire.scheduled_start_at);
  return null;
}
