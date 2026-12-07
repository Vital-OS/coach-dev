-- Git-brain mirror of coach-dev/workspaces/{role}/* (prompts, skills, knowledge).
-- Runtime job rows stay in csuite_runs; Linear snapshot in workspace_issues.

create table if not exists public.csuite_workspace_files (
  role text not null check (role in ('coo','cmo','cso','cpo','cto','cfo')),
  path text not null,
  body text not null default '',
  updated_at timestamptz not null default now(),
  primary key (role, path)
);

create trigger csuite_workspace_files_set_updated_at
  before update on public.csuite_workspace_files
  for each row execute function public.set_updated_at();

alter table public.csuite_workspace_files enable row level security;
revoke all on public.csuite_workspace_files from public, anon, authenticated;
grant select on public.csuite_workspace_files to authenticated;

create policy csuite_workspace_files_coach_read
on public.csuite_workspace_files
for select to authenticated
using (private.my_role() = 'coach');
