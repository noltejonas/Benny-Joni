-- Chat pro Challenge
--
-- Wunsch aus der Gruppe: sich direkt austauschen, z. B. welche Übungen nächste
-- Woche auf die Liste kommen. Im Oktober war ein Chat aus Datenschutzgründen
-- abgelehnt (Fremde sehen sich über die Rangliste). Deshalb gilt hier:
--   * Lesen und schreiben nur aktive Mitglieder der Challenge (per Einladung
--     beigetreten). Wer sich nur über die Rangliste kennt, kommt nicht hinein.
--   * Neue Mitglieder sehen Nachrichten erst ab ihrem Beitritt (joined_at;
--     join_competition setzt das bei erneutem Beitritt neu).
--   * Löschen: eigene Nachrichten und als Ersteller der Challenge jede
--     Nachricht darin (Moderation). Gelöscht heißt: Text weg, Platzhalter bleibt.
--   * Blockieren über die bestehende user_blocks-Tabelle (set_block); die App
--     blendet Nachrichten blockierter Personen aus, notify-set schickt keine
--     Mitteilung zwischen blockierten Personen.
--   * Konto löschen räumt per Kaskade über profiles mit ab.
--
-- 1. chat_messages: Text 1–1000 Zeichen, Zeit und Absender setzt der Server.
--    Höchstens 20 Nachrichten pro Person und Minute (Schutz vor Spam).
-- 2. chat_reads: gelesen bis, stummgeschaltet. Eigene Tabelle statt
--    competition_members, weil jede Änderung dort per Realtime bei allen
--    Mitgliedern die ganze Challenge neu lädt.
-- 3. RPCs: delete_chat_message, mark_chat_read, set_chat_muted, chat_overview.
-- 4. Mitteilung an die anderen Mitglieder über notify-set (Trigger wie bei
--    Reaktion und Beitritt). Ein älterer Stand von notify-set antwortet mit
--    „unknown_table“ und schickt nichts; der Chat selbst geht trotzdem.
--
-- Zurück:
--   drop trigger if exists notify_chat_message on public.chat_messages;
--   drop function if exists public.chat_overview();
--   drop function if exists public.set_chat_muted(uuid, boolean);
--   drop function if exists public.mark_chat_read(uuid);
--   drop function if exists public.delete_chat_message(uuid);
--   drop table if exists public.chat_reads;
--   drop table if exists public.chat_messages;
--   drop function if exists public.chat_can_read(uuid, timestamptz);
--   drop function if exists public.chat_guard_insert();

begin;

-- ─── 1. Nachrichten ─────────────────────────────────────────────────────────
create table if not exists public.chat_messages (
  id             uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  body           text not null,
  created_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  deleted_by     uuid references public.profiles(id) on delete set null,
  constraint chat_messages_body_check check (
    (deleted_at is null and char_length(body) between 1 and 1000)
    or (deleted_at is not null and body = '')
  )
);
create index if not exists chat_messages_competition_idx
  on public.chat_messages (competition_id, created_at desc);
create index if not exists chat_messages_user_idx
  on public.chat_messages (user_id, created_at desc);

-- Darf die angemeldete Person eine Nachricht dieser Challenge von diesem
-- Zeitpunkt lesen? Aktives Mitglied und Nachricht nach dem eigenen Beitritt.
create or replace function public.chat_can_read(p_competition uuid, p_created_at timestamptz) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from competition_members m
    where m.competition_id = p_competition and m.user_id = auth.uid()
      and m.left_at is null and p_created_at >= m.joined_at
  )
$$;
revoke execute on function public.chat_can_read(uuid, timestamptz) from public, anon;
grant execute on function public.chat_can_read(uuid, timestamptz) to authenticated;

-- Absender, Zeit und Text kommen nicht ungeprüft vom Client.
create or replace function public.chat_guard_insert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  new.user_id := v_uid;
  new.created_at := now();
  new.deleted_at := null;
  new.deleted_by := null;
  new.body := btrim(coalesce(new.body, ''), E' \t\r\n');
  if char_length(new.body) = 0 then raise exception 'empty_message'; end if;
  if char_length(new.body) > 1000 then raise exception 'message_too_long'; end if;
  if not exists (
    select 1 from competition_members m
    join competitions c on c.id = m.competition_id
    where m.competition_id = new.competition_id and m.user_id = v_uid and m.left_at is null
      and c.archived_at is null and c.mode <> 'solo'
  ) then raise exception 'forbidden'; end if;
  if (select count(*) from chat_messages x
      where x.user_id = v_uid and x.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'rate_limited';
  end if;
  return new;
end $$;
revoke execute on function public.chat_guard_insert() from public, anon, authenticated;
drop trigger if exists chat_guard_insert on public.chat_messages;
create trigger chat_guard_insert before insert on public.chat_messages
  for each row execute function public.chat_guard_insert();

alter table public.chat_messages enable row level security;
drop policy if exists chat_select on public.chat_messages;
create policy chat_select on public.chat_messages for select to authenticated
  using (chat_can_read(competition_id, created_at));
drop policy if exists chat_insert on public.chat_messages;
create policy chat_insert on public.chat_messages for insert to authenticated
  with check (user_id = auth.uid() and is_member(competition_id));
-- Kein update/delete für Clients: Löschen nur über delete_chat_message().
revoke all on public.chat_messages from anon, authenticated;
grant select on public.chat_messages to authenticated;
grant insert (competition_id, body) on public.chat_messages to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.chat_messages;
exception when duplicate_object or undefined_object then null;
end $$;

-- ─── 2. Gelesen und stumm ───────────────────────────────────────────────────
create table if not exists public.chat_reads (
  competition_id uuid not null references public.competitions(id) on delete cascade,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  read_at        timestamptz not null default now(),
  muted          boolean not null default false,
  primary key (competition_id, user_id)
);
alter table public.chat_reads enable row level security;
drop policy if exists chat_reads_own on public.chat_reads;
create policy chat_reads_own on public.chat_reads for select to authenticated using (user_id = auth.uid());
revoke all on public.chat_reads from anon, authenticated;
grant select on public.chat_reads to authenticated;

-- ─── 3. RPCs ────────────────────────────────────────────────────────────────
-- Eigene Nachricht oder als Ersteller jede Nachricht der Challenge löschen.
-- Liefert die geänderte Zeile (Realtime meldet das UPDATE allen Mitgliedern).
create or replace function public.delete_chat_message(p_id uuid) returns public.chat_messages
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_row chat_messages;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into v_row from chat_messages where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  -- Eigene Nachrichten auch nach dem Austritt (Recht auf Löschung).
  if v_row.user_id <> auth.uid() and not is_owner(v_row.competition_id) then
    raise exception 'forbidden';
  end if;
  if v_row.deleted_at is not null then return v_row; end if;
  update chat_messages set body = '', deleted_at = now(), deleted_by = auth.uid()
    where id = p_id returning * into v_row;
  return v_row;
end $$;
revoke execute on function public.delete_chat_message(uuid) from public, anon;
grant execute on function public.delete_chat_message(uuid) to authenticated;

create or replace function public.mark_chat_read(p_competition uuid) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_at timestamptz := now();
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not is_member(p_competition) then raise exception 'forbidden'; end if;
  insert into chat_reads (competition_id, user_id, read_at) values (p_competition, auth.uid(), v_at)
    on conflict (competition_id, user_id) do update set read_at = excluded.read_at;
  return v_at;
end $$;
revoke execute on function public.mark_chat_read(uuid) from public, anon;
grant execute on function public.mark_chat_read(uuid) to authenticated;

create or replace function public.set_chat_muted(p_competition uuid, p_muted boolean) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not is_member(p_competition) then raise exception 'forbidden'; end if;
  insert into chat_reads (competition_id, user_id, read_at, muted)
    values (p_competition, auth.uid(), now(), coalesce(p_muted, false))
    on conflict (competition_id, user_id) do update set muted = excluded.muted;
  return coalesce(p_muted, false);
end $$;
revoke execute on function public.set_chat_muted(uuid, boolean) from public, anon;
grant execute on function public.set_chat_muted(uuid, boolean) to authenticated;

-- Pro laufender Challenge: ungelesene Nachrichten anderer (ohne gelöschte und
-- ohne Blockierte), letzte Nachricht, stumm. Für das Abzeichen in der Kopfzeile.
create or replace function public.chat_overview()
returns table (competition_id uuid, unread int, last_at timestamptz, read_at timestamptz, muted boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.competition_id,
    (select count(*)::int from chat_messages x
      where x.competition_id = m.competition_id and x.user_id <> m.user_id
        and x.deleted_at is null and x.created_at >= m.joined_at
        and x.created_at > coalesce(r.read_at, m.joined_at)
        and not exists (select 1 from user_blocks b where b.blocker = m.user_id and b.blocked = x.user_id)),
    (select max(x.created_at) from chat_messages x
      where x.competition_id = m.competition_id and x.created_at >= m.joined_at),
    r.read_at,
    coalesce(r.muted, false)
  from competition_members m
  join competitions c on c.id = m.competition_id
  left join chat_reads r on r.competition_id = m.competition_id and r.user_id = m.user_id
  where m.user_id = auth.uid() and m.left_at is null and c.archived_at is null and c.mode <> 'solo'
$$;
revoke execute on function public.chat_overview() from public, anon;
grant execute on function public.chat_overview() to authenticated;

-- ─── 4. Mitteilung ──────────────────────────────────────────────────────────
-- notify_social_event (20261024150000_push_events.sql) schickt Tabelle und
-- Zeile an notify-set; die Function liest die Nachricht selbst nach.
drop trigger if exists notify_chat_message on public.chat_messages;
create trigger notify_chat_message
  after insert on public.chat_messages
  for each row execute function public.notify_social_event();

commit;
