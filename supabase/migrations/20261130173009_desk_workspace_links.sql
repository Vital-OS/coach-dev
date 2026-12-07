-- Link each vos desk to the matching coach-dev C-suite workspace.
-- Paths only. This table stores no board payload.
-- A signed-in coach may read the map. anon has no privileges.

create table public.desk_workspace_links (
  role text primary key,
  vos_desk text not null unique,
  coach_workspace text unique,
  constraint desk_workspace_links_role_check check (
    role in ('ceo', 'coo', 'cpo', 'cto', 'cfo', 'cmo', 'cso', 'cro', 'senior-ceo')
  ),
  constraint desk_workspace_links_vos_desk_check check (vos_desk = role),
  constraint desk_workspace_links_workspace_check check (
    coach_workspace is null or coach_workspace ~ '^workspaces/[a-z0-9-]+$'
  )
);

comment on table public.desk_workspace_links is
  'Zuordnung vos-Desk zu coach-dev/workspaces. Keine Board-Inhalte. anon ohne Rechte.';

alter table public.desk_workspace_links enable row level security;

revoke all on public.desk_workspace_links from public, anon, authenticated;
grant select on public.desk_workspace_links to authenticated;

create policy desk_workspace_links_coach_read
on public.desk_workspace_links
for select
to authenticated
using (private.my_role() = 'coach');

insert into public.desk_workspace_links (role, vos_desk, coach_workspace) values
  ('coo', 'coo', 'workspaces/coo'),
  ('cmo', 'cmo', 'workspaces/cmo'),
  ('cso', 'cso', 'workspaces/cso'),
  ('cpo', 'cpo', 'workspaces/cpo'),
  ('cto', 'cto', 'workspaces/cto'),
  ('cfo', 'cfo', 'workspaces/cfo'),
  ('ceo', 'ceo', null),
  ('cro', 'cro', null),
  ('senior-ceo', 'senior-ceo', null);
