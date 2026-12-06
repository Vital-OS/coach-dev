create or replace function public.vos_dashboard_save(p_role text, p_expected bigint, p_payload jsonb)
returns table(revision bigint, updated_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  reg public.vos_dashboard_registry%rowtype;
begin
  if p_expected is null or p_expected < 0 then
    raise exception 'invalid_revision' using errcode = 'P0001';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;
  select * into reg from public.vos_dashboard_registry where role = p_role for update;
  if not found or not reg.enabled or reg.backend <> 'supabase' then
    raise exception 'not_enabled' using errcode = 'P0001';
  end if;
  if p_expected = 0 then
    insert into public.vos_dashboard_state(role, revision, payload)
    values (p_role, 1, p_payload)
    on conflict (role) do nothing
    returning public.vos_dashboard_state.revision, public.vos_dashboard_state.updated_at
    into revision, updated_at;
  else
    update public.vos_dashboard_state s
       set revision = s.revision + 1, payload = p_payload, updated_at = now()
     where s.role = p_role and s.revision = p_expected
    returning s.revision, s.updated_at into revision, updated_at;
  end if;
  if not found then
    raise exception 'conflict' using errcode = 'P0001';
  end if;
  return next;
end;
$$;
revoke all on function public.vos_dashboard_save(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.vos_dashboard_save(text, bigint, jsonb) to service_role;
