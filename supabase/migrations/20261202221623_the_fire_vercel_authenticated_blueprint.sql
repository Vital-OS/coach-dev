create function public.the_fire_my_blueprint()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select b.days
  from public.the_fire_blueprints b
  join auth.users u on u.id = (select auth.uid())
  where b.enabled and u.email_confirmed_at is not null
    and b.recipient = lower(trim(u.email))
$$;
revoke all on function public.the_fire_my_blueprint() from public, anon, authenticated;
grant execute on function public.the_fire_my_blueprint() to authenticated;
