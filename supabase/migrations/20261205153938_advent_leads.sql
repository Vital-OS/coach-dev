create table public.advent_leads (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'prototyp2' check (source in ('prototyp1','prototyp2','advent')),
  name text not null check (length(trim(name)) between 1 and 120),
  email text not null check (email = lower(trim(email)) and position('@' in email) > 1),
  ziel text,
  kind text not null default 'lead' check (kind in ('lead','voucher','booking')),
  created_at timestamptz not null default now()
);
alter table public.advent_leads enable row level security;
revoke all on public.advent_leads from public, anon, authenticated;
grant insert, select on public.advent_leads to service_role;
comment on table public.advent_leads is 'Advent-Vitalpaket-Leads (Angebot, unabhängig von THE FIRE). Nur service_role; keine öffentlichen Policies.';
