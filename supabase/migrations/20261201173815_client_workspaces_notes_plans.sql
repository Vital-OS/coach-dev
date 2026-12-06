-- Coach practice data mirror of ~/.local/Klienten (not CRM/Akten).
-- App/user data stays in Firestore. Coach notes + plans live here.

create table if not exists public.client_workspaces (
  slug text primary key,
  name text not null,
  status text,
  firebase_uid text,
  profile jsonb not null default '{}'::jsonb,
  client_env jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_workspaces_firebase_uid_idx
  on public.client_workspaces(firebase_uid);

create table if not exists public.client_documents (
  id bigint generated always as identity primary key,
  slug text not null references public.client_workspaces(slug) on delete cascade,
  kind text not null check (kind in ('klient_md','anamnese_md','coaching_note','other_md')),
  path text not null,
  body text not null default '',
  updated_at timestamptz not null default now(),
  unique (slug, path)
);
create index if not exists client_documents_slug_kind_idx
  on public.client_documents(slug, kind);

create table if not exists public.client_plans (
  id bigint generated always as identity primary key,
  slug text not null references public.client_workspaces(slug) on delete cascade,
  plan_key text not null,
  path text not null,
  plan jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (slug, plan_key)
);
create index if not exists client_plans_slug_idx on public.client_plans(slug);

create trigger client_workspaces_set_updated_at
  before update on public.client_workspaces
  for each row execute function public.set_updated_at();
create trigger client_documents_set_updated_at
  before update on public.client_documents
  for each row execute function public.set_updated_at();
create trigger client_plans_set_updated_at
  before update on public.client_plans
  for each row execute function public.set_updated_at();

alter table public.client_workspaces enable row level security;
alter table public.client_documents enable row level security;
alter table public.client_plans enable row level security;

create policy client_workspaces_coach_all on public.client_workspaces
  for all to authenticated
  using ((select private.my_role()) = 'coach')
  with check ((select private.my_role()) = 'coach');
create policy client_documents_coach_all on public.client_documents
  for all to authenticated
  using ((select private.my_role()) = 'coach')
  with check ((select private.my_role()) = 'coach');
create policy client_plans_coach_all on public.client_plans
  for all to authenticated
  using ((select private.my_role()) = 'coach')
  with check ((select private.my_role()) = 'coach');
