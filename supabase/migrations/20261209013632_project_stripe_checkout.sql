create function public.project_stripe_checkout(
  p_provider_event_id text,
  p_session_id text,
  p_payment_id text,
  p_amount_minor bigint,
  p_currency text,
  p_offer_key text,
  p_livemode boolean
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_event vos_workflow.integration_events%rowtype;
  v_run vos_workflow.workflow_runs%rowtype;
  v_order_id uuid;
  v_payment_id uuid;
  v_bound_event text;
  v_usable boolean;
  v_duplicate boolean := false;
begin
  if p_provider_event_id is null or p_provider_event_id !~ '^evt_[A-Za-z0-9]+$' then
    raise exception 'invalid provider event' using errcode = '22023';
  end if;

  select * into v_event
  from vos_workflow.integration_events
  where provider = 'stripe' and provider_event_id = p_provider_event_id
  for update;
  if not found then
    raise exception 'event not accepted; retry safely' using errcode = '40001';
  end if;

  select * into v_run
  from vos_workflow.workflow_runs
  where integration_event_id = v_event.id
  for update;
  if not found then
    raise exception 'workflow run missing; retry safely' using errcode = '40001';
  end if;

  if v_run.run_status = 'rejected' or v_event.processing_status = 'rejected' then
    return pg_catalog.jsonb_build_object('status', 'rejected', 'duplicate', true, 'runId', v_run.id::text);
  end if;

  select id into v_payment_id
  from vos_workflow.business_payments
  where provider = 'stripe' and provider_event_id = p_provider_event_id;
  if v_payment_id is not null then
    return pg_catalog.jsonb_build_object(
      'status', 'succeeded', 'duplicate', true, 'runId', v_run.id::text, 'paymentId', v_payment_id::text
    );
  end if;

  v_usable := p_session_id ~ '^cs_[A-Za-z0-9_]+$'
    and p_payment_id ~ '^pi_[A-Za-z0-9_]+$'
    and p_amount_minor is not null and p_amount_minor >= 0
    and p_currency ~ '^[A-Z]{3}$'
    and p_offer_key ~ '^[a-z0-9][a-z0-9._-]{1,63}$'
    and p_livemode is not null
    and exists (
      select 1 from vos_workflow.business_offers offer
      where offer.offer_key = p_offer_key and offer.active
    );

  if not v_usable then
    if v_run.run_status is distinct from 'reconciliation_required' then
      update vos_workflow.workflow_runs
         set run_status = 'reconciliation_required',
             safe_error_code = 'checkout_fact_unusable',
             finished_at = pg_catalog.now(),
             updated_at = pg_catalog.now()
       where id = v_run.id;
      update vos_workflow.integration_events
         set processing_status = 'failed',
             safe_error_code = 'checkout_fact_unusable',
             processed_at = pg_catalog.now()
       where id = v_event.id;
      insert into vos_workflow.workflow_run_audit (
        run_id, integration_event_id, workflow_key, workflow_version,
        event_type, from_status, to_status, correlation_id, safe_error_code
      ) values (
        v_run.id, v_event.id, v_run.workflow_key, v_run.workflow_version,
        'projection_reconciliation_required', v_run.run_status, 'reconciliation_required',
        v_run.correlation_id, 'checkout_fact_unusable'
      );
      v_duplicate := false;
    else
      v_duplicate := true;
    end if;
    return pg_catalog.jsonb_build_object(
      'status', 'reconciliation_required', 'duplicate', v_duplicate, 'runId', v_run.id::text
    );
  end if;

  select provider_event_id into v_bound_event
  from vos_workflow.business_payments
  where provider = 'stripe' and provider_payment_id = p_payment_id;
  if v_bound_event is not null and v_bound_event <> p_provider_event_id then
    raise exception 'payment id is already bound to another event' using errcode = '23505';
  end if;

  insert into vos_workflow.business_orders (offer_key, order_status, source, external_order_id)
  values (p_offer_key, 'paid', 'stripe', p_session_id)
  on conflict (source, external_order_id) do nothing
  returning id into v_order_id;
  if v_order_id is null then
    select id into v_order_id
    from vos_workflow.business_orders
    where source = 'stripe' and external_order_id = p_session_id;
  end if;

  insert into vos_workflow.business_payments (
    order_id, provider, provider_payment_id, provider_event_id,
    amount_minor, currency, payment_status, livemode, paid_at
  ) values (
    v_order_id, 'stripe', p_payment_id, p_provider_event_id,
    p_amount_minor, p_currency, 'paid', p_livemode, pg_catalog.now()
  )
  on conflict (provider, provider_event_id) do nothing
  returning id into v_payment_id;

  if v_payment_id is null then
    v_duplicate := true;
    select id into v_payment_id
    from vos_workflow.business_payments
    where provider = 'stripe' and provider_event_id = p_provider_event_id;
  else
    insert into vos_workflow.workflow_run_audit (
      run_id, integration_event_id, workflow_key, workflow_version,
      event_type, from_status, to_status, correlation_id
    ) values (
      v_run.id, v_event.id, v_run.workflow_key, v_run.workflow_version,
      'projection_succeeded', v_run.run_status, 'succeeded', v_run.correlation_id
    );
  end if;

  update vos_workflow.workflow_runs
     set run_status = 'succeeded', safe_error_code = null,
         finished_at = coalesce(finished_at, pg_catalog.now()),
         updated_at = pg_catalog.now()
   where id = v_run.id;
  update vos_workflow.integration_events
     set processing_status = 'processed', safe_error_code = null,
         processed_at = coalesce(processed_at, pg_catalog.now())
   where id = v_event.id;

  return pg_catalog.jsonb_build_object(
    'status', 'succeeded',
    'duplicate', v_duplicate,
    'runId', v_run.id::text,
    'paymentId', v_payment_id::text,
    'orderId', v_order_id::text
  );
end;
$$;

revoke all on function public.project_stripe_checkout(text, text, text, bigint, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.project_stripe_checkout(text, text, text, bigint, text, text, boolean)
  to service_role;
