-- Rückbau der Chefbüro-Änderungen vom 06.12.2026: vos-Schema wie vorher.
drop view if exists public.ceo_gesamtstand;
drop table if exists public.ceo_vorgaenge;

update public.desk_workspace_links
   set coach_workspace = null
 where role = 'ceo' and coach_workspace = 'workspaces/ceo';

alter table public.csuite_runs
  drop constraint csuite_runs_role_check,
  add constraint csuite_runs_role_check
    check (role = any (array['coo','cmo','cso','cpo','cto','cfo']::text[]));

alter table public.csuite_workspace_files
  drop constraint csuite_workspace_files_role_check,
  add constraint csuite_workspace_files_role_check
    check (role = any (array['coo','cmo','cso','cpo','cto','cfo']::text[]));

alter table public.workspace_issues
  drop constraint workspace_issues_role_check,
  add constraint workspace_issues_role_check
    check (role = any (array['coo','cmo','cso','cpo','cto','cfo']::text[]));
