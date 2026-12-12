-- Neue Supabase-Registrierungen (z. B. Google-Sign-up) als Klientenanfrage an die
-- coach-api melden, damit sie im Coach-Anfragen-Tab (Firestore `inquiries`) erscheinen,
-- bevor der User als Klient/Freund freigeschaltet wird.
--
-- Webhook-Ziel und Secret kommen aus Custom GUCs (Deployment-Konfig, nicht hart kodiert):
--   alter database <db> set app.coach_api_url = 'https://<coach-api>';
--   alter database <db> set app.coach_webhook_secret = '<secret>';  -- passend zu COACH_WEBHOOK_SECRET in coach-api
-- Ohne konfiguriertes Ziel bleibt die Registrierung rein lokal (kein Webhook).
begin;

create extension if not exists pg_net with schema extensions;

create or replace function public.notify_signup_inquiry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  webhook_url text := current_setting('app.coach_api_url', true);
  webhook_secret text := current_setting('app.coach_webhook_secret', true);
begin
  if webhook_url is null or nullif(webhook_url, '') is null then
    return new;
  end if;
  perform extensions.net.http_post(
    url := webhook_url || '/api/webhooks/supabase-signup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-webhook-secret', coalesce(webhook_secret, '')
    ),
    body := jsonb_build_object(
      'userId', new.id::text,
      'email', coalesce(new.email, ''),
      'displayName', coalesce(
        new.raw_user_meta_data ->> 'display_name',
        new.raw_user_meta_data ->> 'full_name',
        ''
      ),
      'provider', coalesce(new.raw_app_meta_data ->> 'provider', ''),
      'createdAt', new.created_at
    )
  );
  return new;
exception when others then
  -- Zustellung darf die Registrierung nie blockieren.
  return new;
end;
$$;

drop trigger if exists on_profile_created_notify_inquiry on public.profiles;
create trigger on_profile_created_notify_inquiry
  after insert on public.profiles
  for each row execute function public.notify_signup_inquiry();

commit;
