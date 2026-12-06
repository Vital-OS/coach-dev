create or replace function public.the_fire_4x4_list_blueprints()
returns table (recipient text, enabled boolean, days jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    null;
  elsif auth.uid() is not null and private.my_role() = 'coach' then
    null;
  else
    raise exception 'THE FIRE 4x4: dieses Konto hat keinen Coach-Zugriff.'
      using errcode = '42501';
  end if;
  return query
  select b.recipient, b.enabled, b.days
  from public.the_fire_blueprints as b
  order by b.recipient;
end;
$$;
