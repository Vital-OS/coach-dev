-- 1:1 Profile zu auth.users; role schuetzt Coach-Rechte
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user','coach')),
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Coach <-> Klient Zuordnung mit Lebenszyklus
create table public.coach_clients (
  coach_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','active','ended')),
  created_at timestamptz not null default now(),
  primary key (coach_id, client_id),
  check (coach_id <> client_id)
);
create index coach_clients_client_id_idx on public.coach_clients(client_id);

-- Hilfsfunktionen als security definer: verhindern RLS-Rekursion beim Abfragen der eigenen Tabellen
create or replace function public.my_role()
returns text
language sql stable security definer
set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.is_coach_of(p_client uuid)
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

-- Profil automatisch bei Registrierung anlegen
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, new.raw_user_meta_data ->> 'display_name');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- updated_at serverseitig pflegen
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Parteien einer Coach-Beziehung duerfen nicht umgelabelt werden
create or replace function public.prevent_relationship_reassignment()
returns trigger
language plpgsql
as $$
begin
  if new.coach_id <> old.coach_id or new.client_id <> old.client_id then
    raise exception 'coach_id and client_id cannot be changed';
  end if;
  return new;
end;
$$;

create trigger coach_clients_immutable_parties
  before update on public.coach_clients
  for each row execute function public.prevent_relationship_reassignment();

-- RLS aktivieren
alter table public.profiles enable row level security;
alter table public.coach_clients enable row level security;

-- profiles: eigenes Profil lesen/aendern; Coaches lesen Profile aktiver Klienten;
-- Rolle kann per API nicht geaendert werden (my_role prueft gegen den alten Stand)
create policy profiles_insert_own on public.profiles
  for insert with check (auth.uid() = id and role = 'user');

create policy profiles_select_own on public.profiles
  for select using (auth.uid() = id);

create policy profiles_select_clients_for_coach on public.profiles
  for select using (public.is_coach_of(id));

create policy profiles_update_own on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id and role = public.my_role());

-- coach_clients: beide Parteien lesen ihre Beziehung; nur Coaches legen sie an;
-- Status-Updates fuer beide Seiten (Klient akzeptiert/beendet, Coach verwaltet)
create policy coach_clients_select_own on public.coach_clients
  for select using (auth.uid() = coach_id or auth.uid() = client_id);

create policy coach_clients_insert_by_coach on public.coach_clients
  for insert with check (auth.uid() = coach_id and public.my_role() = 'coach');

create policy coach_clients_update_by_coach on public.coach_clients
  for update using (auth.uid() = coach_id)
  with check (auth.uid() = coach_id);

create policy coach_clients_update_by_client on public.coach_clients
  for update using (auth.uid() = client_id)
  with check (auth.uid() = client_id and status in ('active','ended'));

create policy coach_clients_delete_by_coach on public.coach_clients
  for delete using (auth.uid() = coach_id);
