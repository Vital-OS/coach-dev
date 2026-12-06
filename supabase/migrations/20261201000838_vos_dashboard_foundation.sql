create table public.vos_dashboard_registry (
 role text primary key check (role in ('ceo','coo','cmo','cso','cfo','cpo','cto','cro','research','org','pm','business')),
 source_path text not null,
 route text not null unique,
 backend text not null default 'firebase' check (backend in ('firebase','supabase')),
 enabled boolean not null default false
);
create table public.vos_dashboard_members (
 user_id uuid primary key references auth.users(id) on delete cascade
);
create table public.vos_dashboard_state (
 role text primary key references public.vos_dashboard_registry(role),
 revision bigint not null default 0 check (revision >= 0),
 payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=262144),
 updated_at timestamptz not null default now()
);
alter table public.vos_dashboard_registry enable row level security;
alter table public.vos_dashboard_members enable row level security;
alter table public.vos_dashboard_state enable row level security;
revoke all on public.vos_dashboard_registry,public.vos_dashboard_members,public.vos_dashboard_state from public,anon,authenticated;
grant select on public.vos_dashboard_members,public.vos_dashboard_registry,public.vos_dashboard_state to authenticated;
grant select,insert,update,delete on public.vos_dashboard_members,public.vos_dashboard_registry,public.vos_dashboard_state to service_role;
create policy vos_member_self on public.vos_dashboard_members for select to authenticated using (user_id=(select auth.uid()));
create policy vos_registry_read on public.vos_dashboard_registry for select to authenticated using (exists(select 1 from public.vos_dashboard_members where user_id=(select auth.uid())));
create policy vos_state_read on public.vos_dashboard_state for select to authenticated using (exists(select 1 from public.vos_dashboard_members where user_id=(select auth.uid())) and exists(select 1 from public.vos_dashboard_registry r where r.role=vos_dashboard_state.role and r.enabled and r.backend='supabase'));
insert into public.vos_dashboard_registry(role,source_path,route) values
('ceo','ceo/dashboard','/ceo/'),('coo','coo/dashboard','/coo/'),('cmo','cmo/dashboard','/cmo/'),('cso','cso/dashboard','/cso/'),('cfo','cfo/dashboard','/cfo/'),('cpo','cpo/dashboard','/cpo/'),('cto','cto/dashboard','/cto/'),('cro','cro/dashboard','/cro/'),('research','research/dashboard','/research/'),('org','org/dashboard','/org/'),('pm','pm/dashboard','/pm/'),('business','Vitaltrainer:dashboards/business','/business/');
