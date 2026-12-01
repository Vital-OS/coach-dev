-- Shared private Coach practice. Client app accounts remain in Firebase.
-- RLS authorizes coaches; table grants must not expose TRUNCATE or local env.
revoke all on public.client_workspaces, public.client_documents, public.client_plans
  from public, anon, authenticated;

grant select (slug, name, status, firebase_uid, created_at, updated_at)
  on public.client_workspaces to authenticated;
grant select on public.client_documents, public.client_plans to authenticated;
grant insert (slug, kind, path, body) on public.client_documents to authenticated;
grant update (body) on public.client_documents to authenticated;
grant usage on sequence public.client_documents_id_seq to authenticated;

-- Configuration files and Git brains are not a browser data model.
revoke all on public.csuite_workspace_files from public, anon, authenticated;
