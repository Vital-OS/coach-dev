-- Optional: Hinweise der Klienten-Wache zusätzlich in Supabase ablegen,
-- damit der Coach-Hub sie anzeigen kann. NICHT automatisch anwenden.
-- Liegt bewusst außerhalb von supabase/migrations, weil die GitHub-Anbindung
-- des Projekts vos diesen Ordner aus dem Branch dev liest.
-- Anwenden erst nach Daniels Ja (Supabase SQL-Editor oder als neue Migration).

create table if not exists public.coach_hinweise (
  id bigint generated always as identity primary key,
  quelle text not null,
  betreff text not null,
  text text not null,
  erledigt boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table public.coach_hinweise is
  'Hinweise der Klienten-Wache (gas-klienten-wache) an Daniel. Enthält Klientennamen; nur Coach und service_role.';

alter table public.coach_hinweise enable row level security;

-- Lesen und Abhaken nur für die Coach-Rolle (private.my_role aus Migration 0001).
create policy coach_hinweise_coach_select on public.coach_hinweise
  for select to authenticated using ((select private.my_role()) = 'coach');

create policy coach_hinweise_coach_update on public.coach_hinweise
  for update to authenticated using ((select private.my_role()) = 'coach') with check ((select private.my_role()) = 'coach');

revoke all on public.coach_hinweise from anon;
