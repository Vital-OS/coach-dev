-- Chefbüro: CEO bekommt dieselbe Ausstattung wie COO/CMO/CSO/CPO/CTO/CFO.
alter table public.csuite_runs
  drop constraint csuite_runs_role_check,
  add constraint csuite_runs_role_check
    check (role = any (array['ceo','coo','cmo','cso','cpo','cto','cfo']::text[]));

alter table public.csuite_workspace_files
  drop constraint csuite_workspace_files_role_check,
  add constraint csuite_workspace_files_role_check
    check (role = any (array['ceo','coo','cmo','cso','cpo','cto','cfo']::text[]));

alter table public.workspace_issues
  drop constraint workspace_issues_role_check,
  add constraint workspace_issues_role_check
    check (role = any (array['ceo','coo','cmo','cso','cpo','cto','cfo']::text[]));

update public.desk_workspace_links
   set coach_workspace = 'workspaces/ceo'
 where role = 'ceo' and coach_workspace is null;
