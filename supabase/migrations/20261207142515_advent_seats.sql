-- Advent-Vitalpaket: Dezember-Kapazität als eine pflegbare Zeile. Die
-- /api/seats-Funktion von prototyp2 liest sie live; nur service_role kommt ran.
create table public.advent_seats (
  id integer primary key default 1 check (id = 1),
  total integer not null default 5 check (total between 1 and 20),
  taken integer not null default 0 check (taken >= 0 and taken <= total),
  updated_at timestamptz not null default now()
);
insert into public.advent_seats (id) values (1);
alter table public.advent_seats enable row level security;
revoke all on public.advent_seats from public, anon, authenticated;
grant select, update on public.advent_seats to service_role;
comment on table public.advent_seats is 'Advent-Vitalpaket: Dezember-Kapazität (eine Zeile, total/taken). /api/seats von prototyp2 liest live, Updates nur service_role.';
