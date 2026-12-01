-- Gewicht tracken und Challenges für sich deaktivieren
--
-- 1. competitions.weight_enabled: Modul „Gewicht“ pro Challenge. Wer mitmacht,
--    wiegt sich einmal am Tag morgens; alle in der Challenge sehen die Werte.
--    Schalten darf nur der Ersteller (Policy mu_update, wie Wochenplan und
--    Strafkonto). In „Benny vs Jonas“ ab jetzt an.
-- 2. body_weights: ein Wert pro Person und Tag (Kalendertag der Person).
--    Sehen darf ihn die Person selbst und wer mit ihr gerade in einer laufenden
--    Challenge mit Modul „Gewicht“ ist (sees_weight_of). Schreiben nur die
--    eigenen Werte. Konto löschen räumt per Kaskade über profiles mit ab.
-- 3. competition_members.paused_at: Challenge „für mich deaktiviert“. Die
--    Mitgliedschaft bleibt bestehen (Historie, Anteile der anderen bleiben
--    gleich), die App stellt die Challenge ans Ende und blendet sie auf
--    „Heute“ aus. set_competition_paused() schaltet um, nur für sich selbst.
-- 4. Kopien eines Satzes (log_set, AMRAP-Teilsätze) und die Ziel-Suche
--    (log_targets, log_free_set) lassen deaktivierte Challenges aus. Wer eine
--    deaktivierte Challenge selbst öffnet und dort einträgt, trägt dort ein.
--
-- Zurück:
--   drop function if exists public.set_competition_paused(uuid, boolean);
--   drop table if exists public.body_weights;
--   drop function if exists public.sees_weight_of(uuid);
--   alter table public.competition_members drop column if exists paused_at;
--   alter table public.competitions drop column if exists weight_enabled;
--   log_set, log_targets, log_free_set, apply_workout_parts aus
--   20261020120000_monthly_ranking.sql bzw. 20261125210000_workout_parts_blocks.sql

begin;

-- ─── 1. Modul „Gewicht“ ─────────────────────────────────────────────────────
alter table public.competitions add column if not exists weight_enabled boolean not null default false;
update public.competitions set weight_enabled = true where legacy_key = 'benny-jonas';

-- ─── 3. Für mich deaktiviert ────────────────────────────────────────────────
alter table public.competition_members add column if not exists paused_at timestamptz;

-- ─── 2. Gewicht ─────────────────────────────────────────────────────────────
create table if not exists public.body_weights (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  day        date not null,
  kg         numeric(5,1) not null check (kg >= 20 and kg <= 400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- Wer darf das Gewicht von p_user sehen? Die Person selbst und wer mit ihr in
-- einer laufenden Challenge mit Modul „Gewicht“ aktiv ist.
create or replace function public.sees_weight_of(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select p_user = auth.uid() or exists (
    select 1
    from competition_members a
    join competition_members b on b.competition_id = a.competition_id
    join competitions c on c.id = a.competition_id
    where a.user_id = auth.uid() and b.user_id = p_user
      and a.left_at is null and b.left_at is null
      and c.weight_enabled and c.archived_at is null and c.mode <> 'solo'
  )
$$;
revoke execute on function public.sees_weight_of(uuid) from public, anon;
grant execute on function public.sees_weight_of(uuid) to authenticated;

create or replace function public.touch_body_weight() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists body_weights_touch on public.body_weights;
create trigger body_weights_touch before update on public.body_weights
  for each row execute function public.touch_body_weight();

alter table public.body_weights enable row level security;
drop policy if exists bw_select on public.body_weights;
create policy bw_select on public.body_weights for select to authenticated using (sees_weight_of(user_id));
drop policy if exists bw_insert on public.body_weights;
create policy bw_insert on public.body_weights for insert to authenticated with check (user_id = auth.uid());
drop policy if exists bw_update on public.body_weights;
create policy bw_update on public.body_weights for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists bw_delete on public.body_weights;
create policy bw_delete on public.body_weights for delete to authenticated using (user_id = auth.uid());
revoke all on public.body_weights from anon;
grant select, insert, update, delete on public.body_weights to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.body_weights;
exception when duplicate_object then null;
end $$;

-- ─── 3. Umschalten ──────────────────────────────────────────────────────────
-- Liefert den neuen Stand (null = wieder aktiv). Wer die Haupt-Challenge
-- deaktiviert, hat danach keine mehr (die App nimmt dann die nächste).
create or replace function public.set_competition_paused(p_competition uuid, p_paused boolean) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_at timestamptz;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  update competition_members
    set paused_at = case when p_paused then coalesce(paused_at, now()) else null end
    where competition_id = p_competition and user_id = auth.uid() and left_at is null
    returning paused_at into v_at;
  if not found then raise exception 'forbidden'; end if;
  if p_paused then
    update profiles set main_competition_id = null where id = auth.uid() and main_competition_id = p_competition;
  end if;
  return v_at;
end $$;
revoke execute on function public.set_competition_paused(uuid, boolean) from public, anon;
grant execute on function public.set_competition_paused(uuid, boolean) to authenticated;

-- ─── 4. Kopien nicht in deaktivierte Challenges ─────────────────────────────
create or replace function public.log_set(p_challenge uuid, p_reps integer, p_note text default null,
  p_created_at timestamptz default null, p_skip uuid[] default '{}'::uuid[])
returns sets
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_ch weekly_challenges;
  v_ranked boolean;
  v_log uuid := gen_random_uuid();
  v_at timestamptz := coalesce(p_created_at, now());
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_row sets;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_reps is null or p_reps <= 0 then raise exception 'invalid_value'; end if;
  select * into v_ch from weekly_challenges where id = p_challenge;
  if not found or not is_member(v_ch.competition_id) then raise exception 'forbidden'; end if;

  insert into sets (challenge_id, competition_id, user_id, reps, note, created_at, log_id)
  values (v_ch.id, v_ch.competition_id, v_uid, p_reps, v_note, v_at, v_log)
  returning * into v_row;

  select coalesce(c.ranked, false) into v_ranked from categories c where c.id = v_ch.category_id;
  if v_ranked then
    insert into sets (challenge_id, competition_id, user_id, reps, note, created_at, log_id)
    select wc.id, wc.competition_id, v_uid, p_reps, v_note, v_at, v_log
    from weekly_challenges wc
    join competitions c on c.id = wc.competition_id and c.mode <> 'solo' and c.archived_at is null
    join competition_members m on m.competition_id = wc.competition_id and m.user_id = v_uid
      and m.left_at is null and m.paused_at is null
    where wc.category_id = v_ch.category_id
      and wc.week_start = v_ch.week_start
      and wc.competition_id <> v_ch.competition_id
      and not (wc.competition_id = any(coalesce(p_skip, '{}'::uuid[])));
  end if;
  return v_row;
end $$;

create or replace function public.log_targets(p_category text, p_week date)
returns table(competition_id uuid, name text, emoji text, challenge_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, c.name, c.emoji, wc.id
  from weekly_challenges wc
  join competitions c on c.id = wc.competition_id and c.mode <> 'solo' and c.archived_at is null
  join competition_members m on m.competition_id = c.id and m.user_id = auth.uid()
    and m.left_at is null and m.paused_at is null
  where wc.category_id::text = p_category and wc.week_start = p_week
  order by c.created_at, c.id
$$;

create or replace function public.log_free_set(p_category text, p_reps integer, p_note text default null,
  p_created_at timestamptz default null)
returns sets
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_at timestamptz := coalesce(p_created_at, now());
  v_week date := date_trunc('week', v_at at time zone 'Europe/Berlin')::date;
  v_cat categories;
  v_ch uuid;
  v_solo uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_cat from categories where id::text = p_category;
  if not found or not v_cat.ranked then raise exception 'not_ranked'; end if;

  select wc.id into v_ch
  from weekly_challenges wc
  join competitions c on c.id = wc.competition_id and c.mode <> 'solo' and c.archived_at is null
  join competition_members m on m.competition_id = c.id and m.user_id = v_uid
    and m.left_at is null and m.paused_at is null
  where wc.category_id = v_cat.id and wc.week_start = v_week
  order by c.created_at, c.id
  limit 1;

  if v_ch is null then
    v_solo := ensure_solo_competition();
    insert into weekly_challenges (competition_id, week_start, category_id, target_reps, chosen_by_user)
    values (v_solo, v_week, v_cat.id, 1, v_uid)
    on conflict do nothing;
    select wc.id into v_ch from weekly_challenges wc
    where wc.competition_id = v_solo and wc.week_start = v_week and wc.category_id = v_cat.id;
  end if;
  return log_set(v_ch, p_reps, p_note, v_at, '{}'::uuid[]);
end $$;

-- AMRAP-Teilsätze: in der Challenge des Workouts immer, sonst nur in
-- Challenges, die die Person nicht deaktiviert hat.
create or replace function public.apply_workout_parts(p_set public.sets) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ch weekly_challenges;
  v_part record;
  v_rounds int;
  v_parts int;
  v_step interval;
  v_day timestamptz;
  v_rows int;
  v_total int := 0;
begin
  if p_set.reps is null or p_set.reps <= 0 or p_set.user_id is null or p_set.source_log_id is not null then
    return 0;
  end if;
  select * into v_ch from weekly_challenges where id = p_set.challenge_id;
  if not found then return 0; end if;
  select count(*) into v_parts from workout_parts wp where wp.workout_id = v_ch.category_id;
  if v_parts = 0 then return 0; end if;
  v_rounds := least(p_set.reps, 100);
  v_step := interval '20 minutes' / (v_rounds * v_parts);
  v_day := date_trunc('day', p_set.created_at at time zone 'Europe/Berlin') at time zone 'Europe/Berlin';

  for v_part in
    select wp.part_id, wp.reps_per_round,
      (row_number() over (order by wp.reps_per_round, wp.part_id) - 1)::int as block
    from workout_parts wp where wp.workout_id = v_ch.category_id
  loop
    insert into sets (challenge_id, competition_id, user_id, reps, note, created_at, log_id, source_log_id)
    select wc.id, wc.competition_id, p_set.user_id, v_part.reps_per_round, null,
      greatest(v_day, p_set.created_at - (v_rounds * v_parts - (v_part.block * v_rounds + r.i)) * v_step),
      md5(p_set.log_id::text || ':' || v_part.part_id::text || ':' || r.i)::uuid, p_set.log_id
    from weekly_challenges wc
    join competitions c on c.id = wc.competition_id and c.mode <> 'solo' and c.archived_at is null
    join competition_members m on m.competition_id = wc.competition_id
      and m.user_id = p_set.user_id and m.left_at is null
      and (m.paused_at is null or wc.competition_id = v_ch.competition_id)
    cross join generate_series(1, v_rounds) as r(i)
    where wc.category_id = v_part.part_id
      and wc.week_start = v_ch.week_start
      and not exists (
        select 1 from sets x
        where x.log_id = md5(p_set.log_id::text || ':' || v_part.part_id::text || ':' || r.i)::uuid
          and x.challenge_id = wc.id);
    get diagnostics v_rows = row_count;
    v_total := v_total + v_rows;
  end loop;
  return v_total;
end $$;

commit;
