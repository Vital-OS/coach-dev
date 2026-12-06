begin;

create schema if not exists the_fire_private;
revoke all on schema the_fire_private from public, anon, authenticated;

create table the_fire_private.firebase_project (
  singleton boolean primary key default true check (singleton),
  project_id text not null check (project_id ~ '^[a-z][a-z0-9-]+$')
);

alter table public.the_fire_blueprints
  add column firebase_project_id text,
  add column firebase_uid text,
  add column firebase_storage_subject text,
  add constraint the_fire_firebase_binding_complete check (
    (firebase_project_id is null and firebase_uid is null and firebase_storage_subject is null)
    or (firebase_project_id is not null and firebase_uid is not null and firebase_storage_subject is not null)
  ),
  add constraint the_fire_firebase_identity_unique unique (firebase_project_id, firebase_uid);

create function public.the_fire_my_firebase_blueprint()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  claims jsonb := auth.jwt();
  project_id text;
  account_id text := claims ->> 'sub';
  address text := lower(trim(claims ->> 'email'));
  plan public.the_fire_blueprints%rowtype;
begin
  select config.project_id into project_id
  from the_fire_private.firebase_project as config
  where config.singleton;

  if project_id is null
    or claims ->> 'iss' is distinct from ('https://securetoken.google.com/' || project_id)
    or claims ->> 'aud' is distinct from project_id
    or claims #>> '{firebase,sign_in_provider}' is distinct from 'google.com'
    or claims -> 'email_verified' is distinct from 'true'::jsonb
    or nullif(address, '') is null
    or nullif(account_id, '') is null
    or length(account_id) > 128 then
    return null;
  end if;

  -- Serialize first-time binding against the plan row and retain the binding on revocation.
  select b.* into plan
  from public.the_fire_blueprints as b
  where b.enabled and b.recipient = address
  for update;

  if not found then
    return null;
  end if;

  if plan.firebase_uid is null then
    begin
      update public.the_fire_blueprints as b
      set firebase_project_id = project_id,
          firebase_uid = account_id,
          firebase_storage_subject = coalesce(
            (
              select u.id::text
              from auth.users as u
              where lower(trim(u.email)) = address and u.email_confirmed_at is not null
              order by u.created_at, u.id
              limit 1
            ),
            'firebase:' || project_id || ':' || account_id
          )
      where b.recipient = address
      returning b.* into plan;
    exception when unique_violation then
      return null;
    end;
  end if;

  if plan.firebase_project_id is distinct from project_id
    or plan.firebase_uid is distinct from account_id then
    return null;
  end if;

  return jsonb_build_object('days', plan.days, 'storage_subject', plan.firebase_storage_subject);
end;
$$;

revoke all on function public.the_fire_my_firebase_blueprint() from public, anon, authenticated;
grant execute on function public.the_fire_my_firebase_blueprint() to authenticated;

insert into the_fire_private.firebase_project (project_id) values ('vitalos-prod');

commit;
