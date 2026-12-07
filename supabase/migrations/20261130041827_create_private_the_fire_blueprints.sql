create table public.the_fire_blueprints (
  recipient text primary key check (recipient <> '' and recipient = lower(trim(recipient))),
  enabled boolean not null default true,
  days jsonb not null default '[{"focus":"Brust & Core","exercises":[]},{"focus":"Rücken & Core","exercises":[]},{"focus":"Beine & Core","exercises":[]},{"focus":"Schultern & Core","exercises":[]}]'::jsonb,
  check (jsonb_typeof(days) = 'array' and jsonb_array_length(days) = 4)
);
alter table public.the_fire_blueprints enable row level security;
revoke all on public.the_fire_blueprints from public, anon, authenticated;
grant select (days) on public.the_fire_blueprints to anon;
create policy "Read one assigned blueprint through private Sites gateway"
on public.the_fire_blueprints for select to anon using (
  enabled and recipient = ((select current_setting('request.headers', true))::jsonb ->> 'x-blueprint-recipient')
  and encode(sha256(convert_to(((select current_setting('request.headers', true))::jsonb ->> 'x-blueprint-gateway'), 'UTF8')), 'hex')
      = '189c0b356a76e793e94738b85ba34ec0cef7e452ab4664b53e2859d998d0ba03'
);
