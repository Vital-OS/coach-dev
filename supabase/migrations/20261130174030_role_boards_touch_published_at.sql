create or replace function public.role_boards_touch_published_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.published_at = now();
  return new;
end;
$$;

revoke all on function public.role_boards_touch_published_at() from public, anon, authenticated;

drop trigger if exists role_boards_set_published_at on public.role_boards;

create trigger role_boards_set_published_at
  before insert or update on public.role_boards
  for each row execute function public.role_boards_touch_published_at();
