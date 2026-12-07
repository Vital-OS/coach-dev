-- Privates Schema: von PostgREST nicht als RPC erreichbar
create schema private;
grant usage on schema private to anon, authenticated, service_role;

create or replace function private.my_role()
returns text
language sql stable security definer
set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function private.is_coach_of(p_client uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.coach_clients
    where coach_id = auth.uid()
      and client_id = p_client
      and status = 'active'
  )
$$;

grant execute on function private.my_role() to anon, authenticated, service_role;
grant execute on function private.is_coach_of(uuid) to anon, authenticated, service_role;

-- Policies auf die privaten Funktionen umhaengen
drop policy profiles_select_clients_for_coach on public.profiles;
create policy profiles_select_clients_for_coach on public.profiles
  for select using (private.is_coach_of(id));

drop policy profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id and role = private.my_role());

drop policy coach_clients_insert_by_coach on public.coach_clients;
create policy coach_clients_insert_by_coach on public.coach_clients
  for insert with check (auth.uid() = coach_id and private.my_role() = 'coach');

-- Oeffentliche Helfer entfernen: schliesst die PostgREST-RPC-Flaeche
drop function public.my_role();
drop function public.is_coach_of(uuid);

-- Trigger-Funktion braucht keinen direkten API-Aufruf
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Suchpfade fixieren (Lint 0011)
alter function public.set_updated_at() set search_path = pg_catalog;
alter function public.prevent_relationship_reassignment() set search_path = pg_catalog;
