create table public.role_boards (
  role text primary key,
  stand date not null,
  source_commit text not null,
  payload jsonb not null,
  published_at timestamptz not null default now(),
  constraint role_boards_role_check check (
    role in ('ceo', 'coo', 'cpo', 'cto', 'cfo', 'cmo', 'cso', 'cro')
  ),
  constraint role_boards_commit_check check (source_commit ~ '^[0-9a-f]{7,40}$'),
  constraint role_boards_payload_object check (jsonb_typeof(payload) = 'object')
);

comment on table public.role_boards is
  'Private Führungsboard-Stand. Kein anon- oder authenticated-Zugriff. Kein öffentlicher Vorschau-Link.';

alter table public.role_boards enable row level security;

revoke all on public.role_boards from public, anon, authenticated;
