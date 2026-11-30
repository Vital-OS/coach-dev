-- Migration 0003: Klientenschmiede-CRM (produktiv angewendet 2026-11-29)
-- Operative Klientenakten ohne Klienten-Login; Zugriff nur fuer Rolle 'coach'.

-- Stammakte: ein Klient = eine Zeile
create table public.crm_clients (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'lead'
    check (status in ('lead','active','paused','archived')),
  full_name text not null,
  email text,
  phone text,
  source text,
  fire_enrollment_id uuid references public.the_fire_enrollments(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index crm_clients_status_idx on public.crm_clients(status);
create index crm_clients_fire_enrollment_idx on public.crm_clients(fire_enrollment_id);

-- Gesundheitsdaten getrennt vom Stammsatz (Art. 9 DSGVO)
create table public.crm_anamnesis (
  client_id uuid primary key references public.crm_clients(id) on delete cascade,
  goals text,
  restrictions text,
  medical text,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Verlauf: Notizen, Einheiten, Meilensteine, Vertraege
create table public.crm_notes (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.crm_clients(id) on delete cascade,
  kind text not null default 'note'
    check (kind in ('note','session','milestone','contract')),
  body text not null,
  occurred_at timestamptz not null default now()
);
create index crm_notes_client_occurred_idx on public.crm_notes(client_id, occurred_at desc);

-- updated_at serverseitig pflegen (Funktion aus Migration 0001)
create trigger crm_clients_set_updated_at
  before update on public.crm_clients
  for each row execute function public.set_updated_at();
create trigger crm_anamnesis_set_updated_at
  before update on public.crm_anamnesis
  for each row execute function public.set_updated_at();

-- RLS: nur Coach-Rolle, sonst nichts
alter table public.crm_clients enable row level security;
alter table public.crm_anamnesis enable row level security;
alter table public.crm_notes enable row level security;

create policy crm_clients_coach_all on public.crm_clients
  for all to authenticated
  using ((select private.my_role()) = 'coach')
  with check ((select private.my_role()) = 'coach');

create policy crm_anamnesis_coach_all on public.crm_anamnesis
  for all to authenticated
  using ((select private.my_role()) = 'coach')
  with check ((select private.my_role()) = 'coach');

create policy crm_notes_coach_all on public.crm_notes
  for all to authenticated
  using ((select private.my_role()) = 'coach')
  with check ((select private.my_role()) = 'coach');
