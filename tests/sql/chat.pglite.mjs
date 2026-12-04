// Prüft die Migration 20261204120000_challenge_chat.sql (Chat pro Challenge)
// gegen eine eingebettete Postgres (PGlite) mit den nötigen Tabellen und
// Hilfsfunktionen wie in Produktion. Läuft nicht mit `npm test` (braucht PGlite);
// von Hand:
//   npm i --no-save @electric-sql/pglite@0.2.17
//   node tests/sql/chat.pglite.mjs
// Prüft: nur aktive Mitglieder lesen und schreiben, erst ab Beitritt, Server
// setzt Absender und Zeit, Länge, Spam-Grenze, Löschen (eigene, Ersteller),
// gelesen/stumm, Übersicht mit Blockierten, Push-Trigger, Rechte, Kaskade.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const MIG = new URL('../../supabase/migrations/20261204120000_challenge_chat.sql', import.meta.url);
const db = new PGlite();
const q = async (sql, params) => (await db.query(sql, params)).rows;
const as = async (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid || ''}', false); set role ${uid ? 'authenticated' : 'postgres'}`);
const fails = async (fn, re) => {
  try { await fn(); } catch (e) { assert.match(e.message, re); return; }
  assert.fail(`erwartet: ${re}`);
};

await db.exec(`
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create publication supabase_realtime;
create table profiles (id uuid primary key);
create table competitions (id uuid primary key default gen_random_uuid(), name text, mode text, archived_at timestamptz);
create table competition_members (competition_id uuid references competitions(id) on delete cascade, user_id uuid references profiles(id) on delete cascade,
  role text default 'member', left_at timestamptz, joined_at timestamptz default now(), primary key (competition_id, user_id));
create table user_blocks (blocker uuid references profiles(id) on delete cascade, blocked uuid references profiles(id) on delete cascade, primary key (blocker, blocked));
create function is_member(p uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from competition_members where competition_id = p and user_id = auth.uid() and left_at is null) $$;
create function is_owner(p uuid) returns boolean language sql stable security definer as $$ select exists (select 1 from competition_members where competition_id = p and user_id = auth.uid() and role = 'owner' and left_at is null) $$;
create table push_calls (tbl text, rec jsonb);
create function notify_social_event() returns trigger language plpgsql security definer as $$ begin insert into push_calls values (TG_TABLE_NAME, to_jsonb(NEW)); return NEW; end $$;
grant usage on schema public to authenticated;
grant select on profiles, competitions, competition_members to authenticated;
`);
await db.exec(fs.readFileSync(MIG, 'utf8'));

const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b',
  C = '00000000-0000-0000-0000-00000000000c', D = '00000000-0000-0000-0000-00000000000d';
await db.exec(`insert into profiles values ('${A}'), ('${B}'), ('${C}'), ('${D}')`);
const comp = async (name, mode = 'ffa', archived = false) =>
  (await q(`insert into competitions (name, mode, archived_at) values ($1, $2, $3) returning id`, [name, mode, archived ? new Date().toISOString() : null]))[0].id;
const member = (c, u, { role = 'member', left = false, joined = null } = {}) =>
  q(`insert into competition_members (competition_id, user_id, role, left_at, joined_at) values ($1, $2, $3, $4, coalesce($5::timestamptz, now() - interval '1 day'))`,
    [c, u, role, left ? new Date().toISOString() : null, joined]);

const G = await comp('Gruppe'), SOLO = await comp('Solo', 'solo'), ARCH = await comp('Archiv', 'ffa', true);
await member(G, A, { role: 'owner' }); await member(G, B); await member(G, C, { left: true });
await member(SOLO, A, { role: 'owner' }); await member(ARCH, A, { role: 'owner' });

const send = async (uid, c, body, extra = '') => {
  await as(uid);
  return (await q(`insert into chat_messages (competition_id, body${extra ? ', ' + extra.split('=')[0] : ''}) values ($1, $2${extra ? ', ' + extra.split('=')[1] : ''}) returning *`, [c, body]))[0];
};

// ── Schreiben ────────────────────────────────────────────────────────────────
const m1 = await send(A, G, '  Nächste Woche Klimmzüge?  \n');
assert.equal(m1.user_id, A, 'Absender setzt der Server');
assert.equal(m1.body, 'Nächste Woche Klimmzüge?', 'Leerraum außen weg');
const m2 = await send(B, G, 'Ja, und Dips 💪');
await fails(() => send(C, G, 'bin raus, schreib trotzdem'), /forbidden|row-level security/);
await fails(() => send(D, G, 'Fremder'), /forbidden|row-level security/);
await fails(() => send(A, SOLO, 'solo'), /forbidden/);
await fails(() => send(A, ARCH, 'archiv'), /forbidden/);
await fails(() => send(A, G, '   '), /empty_message/);
await fails(() => send(A, G, 'x'.repeat(1001)), /message_too_long/);
// Fremder Absender oder Zeit lassen sich nicht unterschieben
await fails(() => send(A, G, 'fake', `user_id='${B}'`), /permission denied/);
await fails(() => send(A, G, 'alt', `created_at='2020-01-01'`), /permission denied/);

// ── Lesen ────────────────────────────────────────────────────────────────────
await as(B);
assert.equal((await q(`select * from chat_messages where competition_id = $1`, [G])).length, 2);
await as(C);
assert.equal((await q(`select * from chat_messages`)).length, 0, 'Ausgetretene lesen nichts');
await as(D);
assert.equal((await q(`select * from chat_messages`)).length, 0, 'Fremde lesen nichts');
// Neues Mitglied sieht erst ab Beitritt
await as(null);
await member(G, D, { joined: new Date(Date.now() + 1000).toISOString() });
await as(D);
assert.equal((await q(`select * from chat_messages`)).length, 0, 'vor dem Beitritt nichts');

// ── Kein direktes Ändern/Löschen ─────────────────────────────────────────────
await as(A);
await fails(() => q(`update chat_messages set body = 'x' where id = $1`, [m1.id]), /permission denied/);
await fails(() => q(`delete from chat_messages where id = $1`, [m1.id]), /permission denied/);

// ── Löschen über RPC ─────────────────────────────────────────────────────────
await as(B);
await fails(() => q(`select delete_chat_message($1)`, [m1.id]), /forbidden/); // fremde, kein Ersteller
const del = (await q(`select (delete_chat_message($1)).*`, [m2.id]))[0];
assert.equal(del.body, ''); assert.ok(del.deleted_at); assert.equal(del.deleted_by, B);
await as(A);
const m3 = await send(B, G, 'Spam?');
await as(A);
const mod = (await q(`select (delete_chat_message($1)).*`, [m3.id]))[0];
assert.equal(mod.deleted_by, A, 'Ersteller darf moderieren');
// Eigene Nachricht auch nach dem Austritt löschbar
const m4 = await send(B, G, 'tschüss');
await as(null);
await q(`update competition_members set left_at = now() where competition_id = $1 and user_id = $2`, [G, B]);
await as(B);
assert.equal((await q(`select (delete_chat_message($1)).deleted_by`, [m4.id]))[0].deleted_by, B);
await as(null);
await q(`update competition_members set left_at = null where competition_id = $1 and user_id = $2`, [G, B]);

// ── Spam-Grenze ──────────────────────────────────────────────────────────────
// A hat schon eine Nachricht; 19 weitere sind erlaubt, die 21. nicht.
for (let i = 0; i < 19; i++) await send(A, G, `n${i}`);
await fails(() => send(A, G, 'eine zu viel'), /rate_limited/);
await as(null);
await q(`update chat_messages set created_at = created_at - interval '2 minutes'`);

// ── Gelesen, stumm, Übersicht ────────────────────────────────────────────────
await as(B);
let ov = await q(`select * from chat_overview()`);
assert.equal(ov.length, 1, 'Solo und Archiv fehlen; nur Gruppe');
assert.equal(ov[0].unread, 20, 'A schrieb 20 sichtbare Nachrichten (1 + 19)');
assert.equal(ov[0].muted, false);
await q(`select mark_chat_read($1)`, [G]);
ov = await q(`select * from chat_overview()`);
assert.equal(ov[0].unread, 0);
await send(A, G, 'neu');
await as(B);
assert.equal((await q(`select unread from chat_overview()`))[0].unread, 1);
await as(null);
await q(`insert into user_blocks values ($1, $2)`, [B, A]); // wie set_block(A, true) durch B
await as(B);
assert.equal((await q(`select unread from chat_overview()`))[0].unread, 0, 'Blockierte zählen nicht');
assert.equal((await q(`select set_chat_muted($1, true)`, [G]))[0].set_chat_muted, true);
assert.equal((await q(`select muted from chat_overview()`))[0].muted, true);
await fails(() => q(`select mark_chat_read($1)`, [SOLO]), /forbidden/);
await as(D);
await fails(() => q(`select set_chat_muted($1, true)`, [SOLO]), /forbidden/);
// chat_reads: nur die eigenen Zeilen, schreiben nur per RPC
await as(A);
assert.equal((await q(`select * from chat_reads`)).length, 0);
await fails(() => q(`insert into chat_reads (competition_id, user_id) values ($1, $2)`, [G, A]), /permission denied/);

// ── Push-Trigger, Realtime, Rechte für anon ──────────────────────────────────
await as(null);
const calls = await q(`select * from push_calls`);
assert.ok(calls.length >= 20 && calls.every(c => c.tbl === 'chat_messages'), 'jede neue Nachricht meldet sich bei notify-set');
assert.equal((await q(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_messages'`))[0].n, 1);
await db.exec(`reset role; set role anon`);
await fails(() => q(`select * from chat_messages`), /permission denied/);
await fails(() => q(`select chat_overview()`), /permission denied/);
await db.exec(`reset role`);

// ── Kaskade: Konto weg → Nachrichten weg ─────────────────────────────────────
const before = (await q(`select count(*)::int n from chat_messages where user_id = $1`, [B]))[0].n;
assert.ok(before > 0);
await q(`delete from profiles where id = $1`, [B]);
assert.equal((await q(`select count(*)::int n from chat_messages where user_id = $1`, [B]))[0].n, 0);
assert.equal((await q(`select count(*)::int n from chat_reads where user_id = $1`, [B]))[0].n, 0);

console.log('chat.pglite: ok');
