-- Gesamtstand für das Chefbüro: eine Zeile je Rolle, nur Themen und Stände.
-- Bewusst ohne Commit-Hashes, Issue-Nummern, Links, Kunden- und Anamnesedaten.
create view public.ceo_gesamtstand
with (security_invoker = true) as
with rollen(role, sort) as (
  values ('coo',1),('cmo',2),('cso',3),('cpo',4),('cto',5),('cfo',6)
),
letzter_lauf as (
  select distinct on (role) role, title, status, preview, updated_at
  from public.csuite_runs
  order by role, updated_at desc
),
issue_stand as (
  select role,
         sum(n)::int as gesamt,
         jsonb_object_agg(state, n) as nach_status,
         max(zuletzt) as zuletzt
  from (
    select role, state, count(*)::int as n, max(updated_at) as zuletzt
    from public.workspace_issues
    group by role, state
  ) s
  group by role
),
themen as (
  select role, jsonb_agg(title order by updated_at desc) as titel
  from (
    select role, title, updated_at,
           row_number() over (partition by role order by updated_at desc) as rn
    from public.workspace_issues
  ) t
  where rn <= 5
  group by role
),
dateien as (
  select role, count(*)::int as anzahl, max(updated_at) as zuletzt
  from public.csuite_workspace_files
  group by role
),
finanz as (
  select jsonb_build_object(
           'einnahmen_bezahlt', coalesce(sum(amount) filter (where kind = 'income'  and status = 'paid'), 0),
           'ausgaben_bezahlt',  coalesce(sum(amount) filter (where kind = 'expense' and status = 'paid'), 0),
           'offene_posten',     count(*) filter (where status = 'open')
         ) as kennzahlen
  from public.cfo_entries
)
select r.role,
       b.stand                         as board_stand,
       b.payload ->> 'titel'           as board_titel,
       l.title                         as letzter_lauf_titel,
       l.status                        as letzter_lauf_status,
       l.preview                       as letzter_lauf_vorschau,
       l.updated_at                    as letzter_lauf_am,
       coalesce(i.gesamt, 0)           as issues_gesamt,
       coalesce(i.nach_status, '{}'::jsonb) as issues_nach_status,
       coalesce(t.titel, '[]'::jsonb)  as themen,
       i.zuletzt                       as issues_zuletzt,
       coalesce(d.anzahl, 0)           as dateien,
       d.zuletzt                       as dateien_zuletzt,
       case when r.role = 'cfo' then (select kennzahlen from finanz) end as kennzahlen
from rollen r
left join public.role_boards b on b.role = r.role
left join letzter_lauf l on l.role = r.role
left join issue_stand i on i.role = r.role
left join themen t on t.role = r.role
left join dateien d on d.role = r.role
order by r.sort;

comment on view public.ceo_gesamtstand is
  'Chefbüro: Gesamtstand je Rolle (Themen, Läufe, Issue-Stände). Nur service_role. Keine Kunden- oder Anamnesedaten, keine Commit-/Issue-Nummern.';

revoke all on public.ceo_gesamtstand from public, anon, authenticated;
grant select on public.ceo_gesamtstand to service_role;
