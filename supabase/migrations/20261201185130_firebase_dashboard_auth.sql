-- Org access only. Firebase remains the current login; native Supabase Auth stays supported.
-- No data import, membership grant or backend switch occurs in this migration.
create table public.vos_dashboard_firebase_members (
  user_id text primary key check (length(user_id) between 1 and 128)
);
alter table public.vos_dashboard_firebase_members enable row level security;
revoke all on public.vos_dashboard_firebase_members from public, anon, authenticated;
grant select on public.vos_dashboard_firebase_members to authenticated;
create policy vos_firebase_member_self on public.vos_dashboard_firebase_members
for select to authenticated using (
  user_id = (select auth.jwt()->>'sub')
  and (select auth.jwt()->>'iss') = 'https://securetoken.google.com/vitalos-prod'
  and (select auth.jwt()->>'aud') = 'vitalos-prod'
  and (select auth.jwt()->>'email_verified') = 'true'
  and (select auth.jwt()->'firebase'->>'sign_in_provider') = 'google.com'
);
-- Firebase UIDs are text, not UUIDs. Never invoke auth.uid() on a Firebase token.
alter policy vos_member_self on public.vos_dashboard_members to authenticated using (
  user_id::text = (select auth.jwt()->>'sub')
  and (select auth.jwt()->>'iss') = 'https://flujtgatnpqhfgxfdzxx.supabase.co/auth/v1'
);
create view public.vos_dashboard_principal with (security_invoker = true) as
  select user_id::text as subject, 'supabase'::text as provider from public.vos_dashboard_members
  union all
  select user_id as subject, 'firebase'::text as provider from public.vos_dashboard_firebase_members;
revoke all on public.vos_dashboard_principal from public, anon, authenticated;
grant select on public.vos_dashboard_principal to authenticated;
alter policy vos_registry_read on public.vos_dashboard_registry to authenticated using (
  exists (select 1 from public.vos_dashboard_principal)
);
alter policy vos_state_read on public.vos_dashboard_state to authenticated using (
  exists (select 1 from public.vos_dashboard_principal)
  and exists (select 1 from public.vos_dashboard_registry r
    where r.role = vos_dashboard_state.role and r.enabled and r.backend = 'supabase')
);
