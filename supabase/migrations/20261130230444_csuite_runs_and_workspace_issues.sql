-- Workspace stand: jobs the coach runtime publishes, and a Linear snapshot.
-- The browser reads both with the coach session. anon has no privileges.
-- Service role writes. Git stays the source for role prompts and board files.

create table public.csuite_runs (
  id text primary key,
  role text not null,
  status text not null,
  title text not null default '',
  revision integer not null default 0,
  preview text not null default '',
  updated_at timestamptz not null default now(),
  constraint csuite_runs_role_check check (
    role in ('coo', 'cmo', 'cso', 'cpo', 'cto', 'cfo')
  ),
  constraint csuite_runs_revision_check check (revision >= 0)
);

comment on table public.csuite_runs is
  'Schlanker Auftragsstand je C-Suite-Arbeitsfläche. Kein Prompt, kein Klientenkontext.';

create index csuite_runs_role_updated_idx
  on public.csuite_runs (role, updated_at desc);

alter table public.csuite_runs enable row level security;

revoke all on public.csuite_runs from public, anon, authenticated;
grant select on public.csuite_runs to authenticated;

create policy csuite_runs_coach_read
on public.csuite_runs
for select
to authenticated
using (private.my_role() = 'coach');

create table public.workspace_issues (
  identifier text primary key,
  role text not null,
  title text not null,
  url text not null,
  state text not null,
  updated_at timestamptz not null,
  constraint workspace_issues_role_check check (
    role in ('coo', 'cmo', 'cso', 'cpo', 'cto', 'cfo')
  ),
  constraint workspace_issues_identifier_check check (identifier ~ '^ELD-[0-9]+$'),
  constraint workspace_issues_url_check check (url ~ '^https://linear\.app/')
);

comment on table public.workspace_issues is
  'Linear-Snapshot je Arbeitsfläche. Die Rolle steht im Issue-Text, nicht in einem Label.';

create index workspace_issues_role_updated_idx
  on public.workspace_issues (role, updated_at desc);

alter table public.workspace_issues enable row level security;

revoke all on public.workspace_issues from public, anon, authenticated;
grant select on public.workspace_issues to authenticated;

create policy workspace_issues_coach_read
on public.workspace_issues
for select
to authenticated
using (private.my_role() = 'coach');
