create schema if not exists vos_workflow;

revoke all on schema vos_workflow from public, anon, authenticated;
grant usage on schema vos_workflow to service_role;

create table vos_workflow.business_products (
  product_key text primary key check (product_key ~ '^[a-z0-9][a-z0-9._-]{1,63}$'),
  display_name text not null check (length(display_name) between 1 and 160),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table vos_workflow.business_offers (
  offer_key text primary key check (offer_key ~ '^[a-z0-9][a-z0-9._-]{1,63}$'),
  product_key text not null references vos_workflow.business_products(product_key),
  display_name text not null check (length(display_name) between 1 and 160),
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table vos_workflow.business_orders (
  id uuid primary key default gen_random_uuid(),
  offer_key text not null references vos_workflow.business_offers(offer_key),
  order_status text not null default 'pending'
    check (order_status in ('pending', 'paid', 'partially_refunded', 'refunded', 'cancelled', 'expired')),
  source text not null check (source in ('stripe', 'paypal', 'manual')),
  external_order_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, external_order_id)
);

create table vos_workflow.business_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references vos_workflow.business_orders(id),
  provider text not null check (provider in ('stripe', 'paypal')),
  provider_payment_id text not null,
  provider_event_id text not null,
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  payment_status text not null check (payment_status in ('pending', 'paid', 'partially_refunded', 'refunded', 'failed')),
  livemode boolean not null,
  paid_at timestamptz,
  refunded_amount_minor bigint not null default 0 check (refunded_amount_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_payment_id),
  unique (provider, provider_event_id)
);

create table vos_workflow.business_bookings (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references vos_workflow.business_orders(id),
  provider text not null check (provider in ('calendly', 'manual')),
  provider_booking_id text not null,
  booking_status text not null check (booking_status in ('pending', 'scheduled', 'rescheduled', 'cancelled', 'completed', 'no_show')),
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_booking_id),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table vos_workflow.integration_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('stripe', 'paypal', 'calendly')),
  provider_event_id text not null,
  event_type text not null check (length(event_type) between 1 and 160),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  occurred_at timestamptz,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_status text not null default 'accepted'
    check (processing_status in ('accepted', 'processing', 'processed', 'rejected', 'failed')),
  safe_error_code text check (safe_error_code is null or safe_error_code ~ '^[a-z0-9_]{1,64}$'),
  correlation_id uuid not null default gen_random_uuid(),
  unique (provider, provider_event_id)
);

create table vos_workflow.workflow_runs (
  id uuid primary key default gen_random_uuid(),
  workflow_key text not null check (workflow_key ~ '^[a-z0-9][a-z0-9._-]{1,63}$'),
  workflow_version integer not null check (workflow_version > 0),
  integration_event_id uuid not null references vos_workflow.integration_events(id),
  idempotency_key text not null unique check (length(idempotency_key) between 1 and 200),
  correlation_id uuid not null,
  run_status text not null default 'accepted'
    check (run_status in ('accepted', 'queued', 'running', 'retry_wait', 'succeeded', 'rejected', 'failed', 'reconciliation_required')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  next_retry_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  safe_error_code text check (safe_error_code is null or safe_error_code ~ '^[a-z0-9_]{1,64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table vos_workflow.workflow_run_audit (
  id bigint generated always as identity primary key,
  run_id uuid not null references vos_workflow.workflow_runs(id),
  integration_event_id uuid not null references vos_workflow.integration_events(id),
  workflow_key text not null,
  workflow_version integer not null check (workflow_version > 0),
  event_type text not null check (event_type ~ '^[a-z0-9_]{1,64}$'),
  from_status text,
  to_status text not null,
  source_revision text,
  correlation_id uuid not null,
  occurred_at timestamptz not null default now(),
  safe_error_code text check (safe_error_code is null or safe_error_code ~ '^[a-z0-9_]{1,64}$')
);

create index business_orders_status_created_idx
  on vos_workflow.business_orders (order_status, created_at desc);
create index business_payments_order_created_idx
  on vos_workflow.business_payments (order_id, created_at desc);
create index business_bookings_order_start_idx
  on vos_workflow.business_bookings (order_id, starts_at);
create index integration_events_status_received_idx
  on vos_workflow.integration_events (processing_status, received_at);
create index workflow_runs_status_retry_idx
  on vos_workflow.workflow_runs (run_status, next_retry_at);
create index workflow_audit_run_time_idx
  on vos_workflow.workflow_run_audit (run_id, occurred_at desc);

alter table vos_workflow.business_products enable row level security;
alter table vos_workflow.business_offers enable row level security;
alter table vos_workflow.business_orders enable row level security;
alter table vos_workflow.business_payments enable row level security;
alter table vos_workflow.business_bookings enable row level security;
alter table vos_workflow.integration_events enable row level security;
alter table vos_workflow.workflow_runs enable row level security;
alter table vos_workflow.workflow_run_audit enable row level security;

revoke all on all tables in schema vos_workflow from public, anon, authenticated;
grant select, insert, update, delete on
  vos_workflow.business_products,
  vos_workflow.business_offers,
  vos_workflow.business_orders,
  vos_workflow.business_payments,
  vos_workflow.business_bookings,
  vos_workflow.integration_events,
  vos_workflow.workflow_runs
to service_role;
grant select, insert on vos_workflow.workflow_run_audit to service_role;
grant usage, select on sequence vos_workflow.workflow_run_audit_id_seq to service_role;

create function vos_workflow.reject_workflow_audit_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception 'workflow_run_audit is append-only' using errcode = '55000';
end;
$$;

revoke all on function vos_workflow.reject_workflow_audit_mutation() from public, anon, authenticated;
create trigger workflow_run_audit_append_only
before update or delete on vos_workflow.workflow_run_audit
for each row execute function vos_workflow.reject_workflow_audit_mutation();

comment on schema vos_workflow is 'Internal VOS business and workflow records. Not exposed through the Supabase Data API.';
