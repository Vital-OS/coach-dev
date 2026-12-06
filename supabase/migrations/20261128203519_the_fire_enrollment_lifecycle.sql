create table public.the_fire_enrollments (
 id uuid primary key default gen_random_uuid(),
 payment_provider text not null check (payment_provider in ('stripe','paypal')),
 payment_reference text not null,
 purchase_kind text not null check (purchase_kind in ('direct','gift')),
 paid_at timestamptz not null,
 buyer_email text not null,
 participant_email text,
 voucher_token_hash text unique,
 redeemed_at timestamptz,
 calendly_booking_url text,
 calendly_event_uri text unique,
 scheduled_start_at timestamptz,
 actual_start_date date,
 upgrade_expires_on date generated always as (actual_start_date + 35) stored,
 stripe_promotion_code_id text unique,
 upgrade_redeemed_at timestamptz,
 created_at timestamptz not null default now(),
 unique(payment_provider,payment_reference),
 check (actual_start_date is null or participant_email is not null),
 check (stripe_promotion_code_id is null or actual_start_date is not null),
 check (upgrade_redeemed_at is null or stripe_promotion_code_id is not null)
);
alter table public.the_fire_enrollments enable row level security;
revoke all on public.the_fire_enrollments from anon, authenticated;
grant select,insert,update on public.the_fire_enrollments to service_role;
comment on table public.the_fire_enrollments is 'Verified paid Basic purchases, gift redemption, first attended training date and one-time Bundle upgrade entitlement. Service-only; no public client access.';
comment on column public.the_fire_enrollments.upgrade_expires_on is 'Exclusive local date cutoff: actual_start_date + 35 days in Europe/Vienna; no clock starts at purchase or initial consultation.';
