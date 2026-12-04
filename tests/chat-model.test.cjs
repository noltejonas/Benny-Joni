// Prüft die Chat-Logik (www/chat-model.js): Eingabe, Einsortieren, Blöcke,
// ungelesen, welcher Chat sich öffnet, Fehlertexte.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load() {
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  for (const f of ['i18n.js', 'chat-model.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'www', f), 'utf8'), ctx, { filename: f });
  }
  return ctx.window.PTChat;
}
const C = load();
const plain = (x) => JSON.parse(JSON.stringify(x));
const msg = (id, user_id, created_at, extra = {}) => ({ id, user_id, competition_id: 'c', body: id, created_at, ...extra });

test('Eingabe: leer, Leerraum, zu lang', () => {
  assert.equal(C.check(''), 'empty');
  assert.equal(C.check('  \n​ '), 'empty');
  assert.equal(C.check(' hi '), 'ok');
  assert.equal(C.clean('  Klimmzüge?\n'), 'Klimmzüge?');
  assert.equal(C.check('x'.repeat(1000)), 'ok');
  assert.equal(C.check('x'.repeat(1001)), 'long');
  // Emojis zählen als ein Zeichen (wie char_length in Postgres)
  assert.equal(C.check('💪'.repeat(1000)), 'ok');
});

test('merge: sortiert, ersetzt Platzhalter, übernimmt Löschung', () => {
  let list = C.merge([], [msg('b', 'u1', '2026-12-04T10:01:00Z'), msg('a', 'u2', '2026-12-04T10:00:00Z')]);
  assert.deepEqual(plain(list.map(m => m.id)), ['a', 'b']);
  list = C.merge(list, { ...msg('tmp-1', 'me', '2026-12-04T10:02:00Z'), pending: true });
  assert.equal(list.length, 3);
  // Antwort des Servers ersetzt den Platzhalter
  list = C.merge(list, { ...msg('real-1', 'me', '2026-12-04T10:02:01Z'), tempId: 'tmp-1', pending: false });
  assert.deepEqual(plain(list.map(m => m.id)), ['a', 'b', 'real-1']);
  // Realtime kam vorher: kein Doppel
  list = C.merge(list, msg('real-1', 'me', '2026-12-04T10:02:01Z'));
  assert.equal(list.length, 3);
  list = C.merge(list, { id: 'a', body: '', deleted_at: '2026-12-04T11:00:00Z' });
  assert.equal(list[0].body, '');
  assert.equal(list[0].user_id, 'u2', 'Felder bleiben erhalten');
});

test('rows: Tagestrenner und Blöcke je Person', () => {
  const now = new Date('2026-12-04T12:00:00');
  const iso = (d, t) => new Date(`2026-12-0${d}T${t}`).toISOString();
  const list = [
    msg('1', 'lea', iso(3, '18:12:00')),
    msg('2', 'lea', iso(3, '18:14:00')),
    msg('3', 'tim', iso(3, '18:20:00')),
    msg('4', 'me', iso(4, '07:45:00')),
    msg('5', 'me', iso(4, '07:56:00')), // > 5 Minuten: neuer Block
    msg('6', 'bad', iso(4, '08:00:00')),
    msg('7', 'tim', iso(4, '08:01:00'), { deleted_at: iso(4, '08:02:00'), body: '' }),
  ];
  const rows = C.rows(list, { me: 'me', isBlocked: (u) => u === 'bad', now });
  assert.deepEqual(plain(rows.filter(r => r.type === 'day').map(r => r.label)), ['Gestern', 'Heute']);
  const m = Object.fromEntries(rows.filter(r => r.type === 'msg').map(r => [r.key, r]));
  assert.deepEqual([m['1'].first, m['1'].last, m['2'].first, m['2'].last], [true, false, false, true]);
  assert.equal(m['3'].first && m['3'].last, true);
  assert.equal(m['4'].mine, true);
  assert.equal(m['5'].first, true, 'mehr als 5 Minuten Abstand');
  assert.equal(m['6'].hidden, true);
  assert.equal(m['7'].deleted, true);
  // Neuer Tag beginnt einen neuen Block, auch bei derselben Person
  const overnight = C.rows([msg('x', 'lea', iso(3, '23:58:00')), msg('y', 'lea', iso(4, '00:01:00'))], { me: 'me', now });
  assert.equal(overnight.filter(r => r.type === 'msg')[1].first, true);
});

test('unreadSince und unreadTotal', () => {
  const list = [
    msg('1', 'lea', '2026-12-04T10:00:00Z'),
    msg('2', 'me', '2026-12-04T10:05:00Z'),
    msg('3', 'tim', '2026-12-04T10:06:00Z'),
    msg('4', 'bad', '2026-12-04T10:07:00Z'),
    msg('5', 'tim', '2026-12-04T10:08:00Z', { deleted_at: '2026-12-04T10:09:00Z' }),
  ];
  assert.equal(C.unreadSince(list, { me: 'me', readAt: '2026-12-04T10:01:00Z', isBlocked: (u) => u === 'bad' }), 1);
  assert.equal(C.unreadSince(list, { me: 'me', readAt: null }), 3);
  const ov = [
    { competition_id: 'a', unread: 2 }, { competition_id: 'b', unread: 5, muted: true }, { competition_id: 'c', unread: 1 },
  ];
  assert.equal(C.unreadTotal(ov), 3, 'stumme Chats zählen nicht im Abzeichen');
  assert.equal(C.unreadTotal(ov, ['a']), 2);
  assert.equal(C.unreadTotal(null), 0);
});

test('pickCompetition: aktuelle, bei „Alle“ die mit Neuem', () => {
  const ov = [
    { competition_id: 'a', unread: 0, last_at: '2026-12-04T09:00:00Z' },
    { competition_id: 'b', unread: 2, last_at: '2026-12-04T08:00:00Z' },
    { competition_id: 'c', unread: 1, last_at: '2026-12-04T10:00:00Z', muted: true },
  ];
  const ids = ['a', 'b', 'c'];
  assert.equal(C.pickCompetition({ overview: ov, ids, current: 'a' }), 'a');
  assert.equal(C.pickCompetition({ overview: ov, ids, current: 'a', scopeAll: true }), 'b');
  const none = ov.map(o => ({ ...o, unread: 0 }));
  assert.equal(C.pickCompetition({ overview: none, ids, current: 'a', mainId: 'c', scopeAll: true }), 'c');
  assert.equal(C.pickCompetition({ overview: none, ids, current: 'x', scopeAll: true }), 'c', 'neueste Nachricht');
  assert.equal(C.pickCompetition({ overview: [], ids: ['z'], current: 'x', scopeAll: true }), 'z');
  assert.equal(C.pickCompetition({ overview: [], ids: [], current: 'x' }), null);
});

test('Fehlertexte und fehlende Migration', () => {
  assert.match(C.errorText(new Error('rate_limited')), /schnell/);
  assert.match(C.errorText(new Error('message_too_long')), /1000/);
  assert.match(C.errorText(new Error('new row violates row-level security policy')), /nicht mehr/);
  assert.match(C.errorText(Object.assign(new Error('x'), { code: 'offline' })), /Keine Verbindung/);
  assert.match(C.errorText(new Error('irgendwas')), /nicht gesendet/);
  assert.equal(C.isMissing({ code: 'PGRST202', message: 'Could not find the function public.chat_overview' }), true);
  assert.equal(C.isMissing({ code: '42P01', message: 'relation "public.chat_messages" does not exist' }), true);
  assert.equal(C.isMissing({ code: 'P0001', message: 'forbidden' }), false);
});
