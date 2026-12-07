create table public.cfo_entries (
  id uuid primary key default gen_random_uuid(),
  entry_date date not null,
  kind text not null check (kind in ('income', 'expense')),
  title text not null check (length(trim(title)) between 1 and 160),
  counterparty text,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'EUR' check (currency = 'EUR'),
  category text,
  payment_source text not null default 'manual'
    check (payment_source in ('stripe', 'paypal', 'bank', 'cash', 'manual', 'other')),
  status text not null default 'paid' check (status in ('paid', 'open')),
  reference text,
  note text check (note is null or length(note) <= 2000),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index cfo_entries_entry_date_idx on public.cfo_entries (entry_date desc);
create index cfo_entries_status_idx on public.cfo_entries (status, entry_date desc);

alter table public.cfo_entries enable row level security;
revoke all on table public.cfo_entries from anon, authenticated;
grant select, insert, update on table public.cfo_entries to authenticated;

create policy cfo_entries_coach_select
  on public.cfo_entries for select to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'coach'
  ));

create policy cfo_entries_coach_insert
  on public.cfo_entries for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'coach'
    )
  );

create policy cfo_entries_coach_update
  on public.cfo_entries for update to authenticated
  using (exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'coach'
  ))
  with check (
    created_by = auth.uid()
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'coach'
    )
  );
