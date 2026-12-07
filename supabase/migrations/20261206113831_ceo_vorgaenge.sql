-- Chefbüro: nur das, was der CEO selbst erzeugt (Entscheidungen, Aufträge an Rollen).
-- Stände kommen live aus der vos-Zentrale; hier liegt keine Kopie davon.
create table public.ceo_vorgaenge (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('entscheidung', 'auftrag')),
  titel      text not null check (length(trim(titel)) between 1 and 160),
  body       text not null default '' check (length(body) <= 20000),
  an_rolle   text check (an_rolle in ('coo','cmo','cso','cpo','cto','cfo','cro')),
  status     text not null default 'offen'
             check (status in ('offen','in_arbeit','erledigt','verworfen')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ceo_vorgaenge_auftrag_hat_rolle
    check (kind <> 'auftrag' or an_rolle is not null)
);

alter table public.ceo_vorgaenge enable row level security;

comment on table public.ceo_vorgaenge is
  'Chefbüro: Entscheidungen und Aufträge des CEO. Nur service_role (coach-api). Keine Kopie von Rollenständen.';

revoke all on public.ceo_vorgaenge from public, anon, authenticated;
grant all on public.ceo_vorgaenge to service_role;
