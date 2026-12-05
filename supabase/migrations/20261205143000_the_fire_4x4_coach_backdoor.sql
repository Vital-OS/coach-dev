-- Gesonderter THE FIRE 4x4-Zugang für die Coach-Praxis (Vitaltrainer Issue #31).
-- Dediziert nur für THE FIRE 4x4: liest und schreibt ausschließlich
-- public.the_fire_blueprints. Die bestehende Plan-Generierung aus
-- coach-dev/plan-dev wird nicht angefasst; der Zugang läuft über eigene,
-- getrennte RPCs mit Coach-Prüfung (profiles.role = 'coach').
begin;

-- Planübersicht der Klienten/Freigaben für die Praxis. Nur Coach/Service-Key —
-- Klientenkonten (authenticated) sehen hier nichts.
create function public.the_fire_4x4_list_blueprints()
returns table (recipient text, enabled boolean, days jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    null;
  elsif auth.uid() is not null and private.my_role() = 'coach' then
    null;
  else
    raise exception 'THE FIRE 4x4: dieses Konto hat keinen Coach-Zugriff.'
      using errcode = '42501';
  end if;
  return query
  select b.recipient, b.enabled, b.days
  from public.the_fire_blueprints as b
  order by b.recipient;
end;
$$;

revoke all on function public.the_fire_4x4_list_blueprints() from public, anon, authenticated;
grant execute on function public.the_fire_4x4_list_blueprints() to authenticated, service_role;

-- Plan pro Klient ändern/freischalten/entziehen (Upsert auf recipient).
-- p_days = null: nur enabled ändern (Entzug/Freigabe), Plan unverändert.
create function public.the_fire_4x4_set_blueprint(
  p_recipient text,
  p_days jsonb default null,
  p_enabled boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient text := lower(trim(p_recipient));
  v_day jsonb;
  v_row public.the_fire_blueprints%rowtype;
begin
  -- Gesonderter Zugang: angemeldeter Coach der Praxis oder der serverseitige
  -- coach-dev-Zugang (Service-Key nur in der Coach-Umgebung, nie im Repo/Client).
  if coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    null;
  elsif auth.uid() is not null and private.my_role() = 'coach' then
    null;
  else
    raise exception 'THE FIRE 4x4: dieses Konto hat keinen Coach-Zugriff.'
      using errcode = '42501';
  end if;

  if v_recipient is null or v_recipient !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'THE FIRE 4x4: p_recipient muss eine E-Mail-Adresse sein.'
      using errcode = '22023';
  end if;

  if p_days is null then
    -- Nur Freigabe/Entzug: bestehenden Plan nicht anfassen.
    update public.the_fire_blueprints as b
      set enabled = p_enabled
      where b.recipient = v_recipient
      returning b.* into v_row;
    if v_row.recipient is null then
      raise exception 'THE FIRE 4x4: kein Blueprint für % — zum Anlegen days mitgeben.', v_recipient
        using errcode = 'P0002';
    end if;
  else
    -- 4x4-Struktur: genau 4 Tage, jeder mit Schwerpunkt und Übungsliste.
    if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) <> 4 then
      raise exception 'THE FIRE 4x4: days muss ein Array mit genau 4 Schwerpunkten sein.'
        using errcode = '22023';
    end if;
    for v_day in select t.value from jsonb_array_elements(p_days) as t(value) loop
      if jsonb_typeof(v_day) <> 'object'
        or jsonb_typeof(coalesce(v_day -> 'focus', 'null'::jsonb)) <> 'string'
        or btrim(v_day ->> 'focus') = ''
        or jsonb_typeof(coalesce(v_day -> 'exercises', 'null'::jsonb)) <> 'array' then
        raise exception 'THE FIRE 4x4: jeder Tag braucht focus (Text) und exercises (Liste).'
          using errcode = '22023';
      end if;
      if exists (
        select 1
        from jsonb_array_elements(v_day -> 'exercises') as ex(value)
        where jsonb_typeof(ex.value) <> 'object'
          or jsonb_typeof(coalesce(ex.value -> 'name', 'null'::jsonb)) <> 'string'
          or btrim(coalesce(ex.value ->> 'name', '')) = ''
      ) then
        raise exception 'THE FIRE 4x4: jede Übung braucht einen Namen.'
          using errcode = '22023';
      end if;
    end loop;

    insert into public.the_fire_blueprints as b (recipient, enabled, days)
    values (v_recipient, p_enabled, p_days)
    on conflict (recipient) do update
      set enabled = excluded.enabled,
          days = excluded.days
    returning b.* into v_row;
  end if;

  return jsonb_build_object('recipient', v_row.recipient, 'enabled', v_row.enabled);
end;
$$;

revoke all on function public.the_fire_4x4_set_blueprint(text, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.the_fire_4x4_set_blueprint(text, jsonb, boolean)
  to authenticated, service_role;

commit;
