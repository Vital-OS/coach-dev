create table public.gutscheine (
  id uuid primary key default gen_random_uuid(),
  gutscheinnummer text unique not null,
  kaufdatum date,
  kaeufer_name text,
  kaeufer_email text,
  beschenkter_name text,
  beschenkter_email text,
  betrag numeric(10,2),
  waehrung text default 'EUR',
  bezahlt boolean default false,
  paypal_referenz text,
  eingeloest_am date,
  notiz text,
  created_at timestamptz default now()
);

comment on table public.gutscheine is 'THE FIRE Gutscheinliste. Kundendaten; nur service_role, keine öffentlichen Policies.';

alter table public.gutscheine enable row level security;

revoke all on table public.gutscheine from anon, authenticated, public;

grant all on table public.gutscheine to service_role;
