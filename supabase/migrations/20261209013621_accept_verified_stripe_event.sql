create function public.accept_verified_stripe_event(
  p_provider_event_id text,
  p_event_type text,
  p_payload_sha256 text,
  p_occurred_at timestamptz,
  p_workflow_key text,
  p_workflow_version integer,
  p_idempotency_key text,
  p_correlation_id uuid,
  p_safe_error_code text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_event_id uuid;
  v_run_id uuid;
  v_existing_event_id uuid;
  v_existing_type text;
  v_existing_hash text;
  v_existing_status text;
  v_existing_error_code text;
  v_duplicate boolean := false;
  v_status text;
begin
  if p_provider_event_id is null
     or p_provider_event_id !~ '^evt_[A-Za-z0-9]+$'
     or p_event_type is null
     or char_length(p_event_type) not between 1 and 160
     or p_payload_sha256 is null
     or p_payload_sha256 !~ '^[0-9a-f]{64}$'
     or p_workflow_key is null
     or p_workflow_version is distinct from 1
     or p_idempotency_key is distinct from ('stripe:event:' || p_provider_event_id)
     or p_correlation_id is null
     or p_occurred_at is null then
    raise exception 'invalid verified Stripe event envelope'
      using errcode = '22023';
  end if;

  if p_safe_error_code is null then
    if p_event_type <> 'checkout.session.completed'
       or p_workflow_key is distinct from 'stripe.checkout_completed' then
      raise exception 'invalid accepted Stripe workflow'
        using errcode = '22023';
    end if;
    v_status := 'accepted';
  else
    if p_safe_error_code not in ('unsupported_event_type', 'invalid_event_shape')
       or p_workflow_key is distinct from 'stripe.unhandled_event'
       or (p_safe_error_code = 'unsupported_event_type' and p_event_type = 'checkout.session.completed')
       or (p_safe_error_code = 'invalid_event_shape' and p_event_type <> 'checkout.session.completed') then
      raise exception 'invalid rejected Stripe workflow'
        using errcode = '22023';
    end if;
    v_status := 'rejected';
  end if;

  insert into vos_workflow.integration_events (
    provider, provider_event_id, event_type, payload_sha256,
    occurred_at, processing_status, correlation_id, safe_error_code
  ) values (
    'stripe', p_provider_event_id, p_event_type, p_payload_sha256,
    p_occurred_at, v_status, p_correlation_id, p_safe_error_code
  )
  on conflict (provider, provider_event_id) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select id, event_type, payload_sha256, processing_status, safe_error_code
      into v_event_id, v_existing_type, v_existing_hash, v_existing_status, v_existing_error_code
    from vos_workflow.integration_events
    where provider = 'stripe'
      and provider_event_id = p_provider_event_id
    for update;

    if not found then
      raise exception 'event acceptance conflict; retry safely'
        using errcode = '40001';
    end if;
    if v_existing_type <> p_event_type
       or v_existing_hash <> p_payload_sha256
       or v_existing_status <> v_status
       or v_existing_error_code is distinct from p_safe_error_code then
      raise exception 'provider event ID conflicts with stored envelope'
        using errcode = '23505';
    end if;
    v_duplicate := true;
  end if;

  insert into vos_workflow.workflow_runs (
    workflow_key, workflow_version, integration_event_id,
    idempotency_key, correlation_id, run_status, safe_error_code
  ) values (
    p_workflow_key, p_workflow_version, v_event_id,
    p_idempotency_key, p_correlation_id, v_status, p_safe_error_code
  )
  on conflict (idempotency_key) do nothing
  returning id into v_run_id;

  if v_run_id is null then
    select id, integration_event_id
      into v_run_id, v_existing_event_id
    from vos_workflow.workflow_runs
    where idempotency_key = p_idempotency_key
    for update;

    if not found then
      raise exception 'workflow acceptance conflict; retry safely'
        using errcode = '40001';
    end if;
    if v_existing_event_id <> v_event_id then
      raise exception 'idempotency key is already bound to another event'
        using errcode = '23505';
    end if;
    v_duplicate := true;
  else
    insert into vos_workflow.workflow_run_audit (
      run_id, integration_event_id, workflow_key, workflow_version,
      event_type, to_status, correlation_id, occurred_at, safe_error_code
    ) values (
      v_run_id, v_event_id, p_workflow_key, p_workflow_version,
      case when v_status = 'accepted' then 'event_accepted' else 'event_rejected' end,
      v_status, p_correlation_id, pg_catalog.now(), p_safe_error_code
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'runId', v_run_id::text,
    'duplicate', v_duplicate,
    'status', v_status
  );
end;
$$;

revoke all on function public.accept_verified_stripe_event(
  text, text, text, timestamptz, text, integer, text, uuid, text
) from public, anon, authenticated;
grant execute on function public.accept_verified_stripe_event(
  text, text, text, timestamptz, text, integer, text, uuid, text
) to service_role;
