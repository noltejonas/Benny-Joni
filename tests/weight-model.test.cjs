// Prüft das Gewichts-Modul (www/weight-model.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load() {
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  for (const f of ['i18n.js', 'data.js', 'weight-model.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'www', f), 'utf8'), ctx, { filename: f });
  }
  return ctx.window.PTWeight;
}
const W = load();
const plain = (x) => JSON.parse(JSON.stringify(x));
const row = (user_id, day, kg) => ({ user_id, day, kg });

test('weightComps: nur laufende Challenges mit Modul', () => {
  const comps = [
    { id: 'a', weight_enabled: true, mode: '1v1' },
    { id: 'b', weight_enabled: false, mode: '1v1' },
    { id: 'c', weight_enabled: true, mode: 'ffa', archived_at: '2026-11-01' },
    { id: 'd', weight_enabled: true, mode: 'solo' },
    { id: 'e', weight_enabled: true, mode: 'ffa', my_paused_at: '2026-11-20' },
  ];
  assert.deepEqual(plain(W.weightComps(comps).map(c => c.id)), ['a', 'e']);
  assert.equal(W.stripVisible(comps), true);
  assert.equal(W.stripVisible([comps[4]]), false, 'für mich deaktiviert: kein Gewicht auf „Heute“');
  assert.equal(W.stripVisible([comps[1]]), false);
});

test('peopleOf: ich zuerst, jede Person einmal, Ausgetretene nicht', () => {
  const p = (id, name) => ({ id, display_name: name });
  const members = [
    { competition_id: 'a', user_id: 'u2', profile: p('u2', 'Jonas') },
    { competition_id: 'a', user_id: 'u1', profile: p('u1', 'Benny') },
    { competition_id: 'b', user_id: 'u2', profile: p('u2', 'Jonas') },
    { competition_id: 'b', user_id: 'u3', profile: p('u3', 'Aline') },
    { competition_id: 'a', user_id: 'u4', profile: p('u4', 'Zoe'), left_at: '2026-11-01' },
    { competition_id: 'x', user_id: 'u5', profile: p('u5', 'Fremd') },
  ];
  const out = W.peopleOf(members, [{ id: 'a' }, { id: 'b' }], 'u1');
  assert.deepEqual(plain(out.map(x => x.id)), ['u1', 'u3', 'u2']);
  assert.equal(out[0].isMe, true);
});

test('summary: heute, Veränderung, Wiegetage und Serie', () => {
  const rows = [
    row('me', '2026-11-20', 84.0),
    row('me', '2026-11-24', 83.6),
    row('me', '2026-11-27', 83.1),
    row('me', '2026-11-28', 83.4),
    row('me', '2026-11-29', 82.9),
    row('me', '2026-11-30', 82.8),
    row('other', '2026-11-30', 70),
  ];
  const s = W.summary(rows, 'me', { today: '2026-12-01' });
  assert.equal(s.today, null, 'heute noch nicht gewogen');
  assert.equal(s.last.kg, 82.8);
  assert.equal(s.change, -1.2, 'seit dem ersten Eintrag');
  assert.equal(s.week, -0.8, 'gegen den letzten Wert vor sieben Tagen (24.11.)');
  assert.equal(s.daysWeighed7, 4, '27., 28., 29., 30.11.');
  assert.equal(s.streak, 4, 'heute offen: Serie zählt bis gestern');

  const t = W.summary([...rows, row('me', '2026-12-01', 82.5)], 'me', { today: '2026-12-01', since: '2026-11-25' });
  assert.equal(t.today.kg, 82.5);
  assert.equal(t.change, -0.6, 'ab Beginn der Challenge (erster Wert 27.11.)');
  assert.equal(t.streak, 5);
  assert.equal(t.daysWeighed7, 5);
});

test('summary ohne Werte und mit nur einem Wert', () => {
  const empty = W.summary([], 'me', { today: '2026-12-01' });
  assert.equal(empty.last, null);
  assert.equal(empty.change, null);
  assert.equal(empty.streak, 0);
  const one = W.summary([row('me', '2026-12-01', 80)], 'me', { today: '2026-12-01' });
  assert.equal(one.change, null, 'ein Wert ist noch keine Veränderung');
  assert.equal(one.week, null);
  assert.equal(one.streak, 1);
});

test('series: pro Person ab Beginn, sortiert', () => {
  const rows = [row('a', '2026-11-30', 80), row('a', '2026-11-10', 82), row('b', '2026-11-29', 70), row('a', '2026-12-02', 79)];
  const out = W.series(rows, ['a', 'b', 'c'], { fromDay: '2026-11-15', today: '2026-12-01' });
  assert.deepEqual(plain(out), [[{ day: '2026-11-30', kg: 80 }], [{ day: '2026-11-29', kg: 70 }], []]);
});

test('parseKg: Komma und Punkt, eine Nachkommastelle, sinnvoller Bereich', () => {
  assert.equal(W.parseKg('82,4'), 82.4);
  assert.equal(W.parseKg(' 82.46 '), 82.5);
  assert.equal(W.parseKg('82'), 82);
  assert.equal(W.parseKg(''), null);
  assert.equal(W.parseKg('abc'), null);
  assert.equal(W.parseKg('12'), null);
  assert.equal(W.parseKg('401'), null);
});

test('suggestion: heutiger Wert, sonst letzter', () => {
  const rows = [row('me', '2026-11-29', 83), row('me', '2026-11-30', 82.7)];
  assert.equal(W.suggestion(rows, 'me', '2026-12-01'), 82.7);
  assert.equal(W.suggestion([...rows, row('me', '2026-12-01', 82.2)], 'me', '2026-12-01'), 82.2);
  assert.equal(W.suggestion([], 'me', '2026-12-01'), null);
});

test('fmtDelta: Vorzeichen', () => {
  assert.match(W.fmtDelta(-0.6), /^−0[,.]6 kg$/);
  assert.match(W.fmtDelta(1.2), /^\+1[,.]2 kg$/);
  assert.match(W.fmtDelta(0), /^±0[,.]0 kg$/);
  assert.equal(W.fmtDelta(null), '–');
});
