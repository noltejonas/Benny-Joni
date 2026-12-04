// Prüft die Push-Regeln aus supabase/functions/_shared/push-rules.ts (und die
// APNs-Helfer aus _shared/apns.ts) ohne Deno: Node entfernt die Typen, das
// Modul wird als data:-URL geladen (package.json steht auf commonjs).
// Aufruf: node --test tests/push-rules.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fn = (p) => join(root, 'supabase', 'functions', p);

async function loadTs(path) {
  const js = stripTypeScriptTypes(readFileSync(path, 'utf8'));
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
}

const R = await loadTs(fn('_shared/push-rules.ts'));
const A = await loadTs(fn('_shared/apns.ts'));
const at = (iso) => new Date(iso);

// ── Berliner Zeit und Zeitumstellung (25.10.2026, 3 Uhr → 2 Uhr) ─────────────

test('berlinTime: Stunde, Datum und Wochentag in Berlin', () => {
  assert.deepEqual(R.berlinTime(at('2026-10-21T17:00:00Z')), { date: '2026-10-21', hour: 19, weekday: 3 });
  assert.deepEqual(R.berlinTime(at('2026-10-21T22:30:00Z')), { date: '2026-10-22', hour: 0, weekday: 4 });
  assert.equal(R.berlinHour('2026-10-21T18:00:00.123456+00:00'), 20);
});

test('Zeitumstellung: ab dem 25.10. ist 17:00 UTC = 18 Uhr Berlin', () => {
  // Samstag 24.10. noch Sommerzeit (UTC+2)
  assert.deepEqual(R.berlinTime(at('2026-10-24T17:00:00Z')), { date: '2026-10-24', hour: 19, weekday: 6 });
  // Sonntag 25.10. Winterzeit (UTC+1)
  assert.deepEqual(R.berlinTime(at('2026-10-25T17:00:00Z')), { date: '2026-10-25', hour: 18, weekday: 7 });
  assert.equal(R.berlinHour(at('2026-10-25T16:00:00Z')), 17);
  // Die doppelte Stunde in der Nacht: beide Male 2 Uhr am 25.10.
  assert.deepEqual(R.berlinTime(at('2026-10-25T00:30:00Z')), { date: '2026-10-25', hour: 2, weekday: 7 });
  assert.deepEqual(R.berlinTime(at('2026-10-25T01:30:00Z')), { date: '2026-10-25', hour: 2, weekday: 7 });
  // Montag 26.10.: 18:00 UTC = 19 Uhr
  assert.deepEqual(R.berlinTime(at('2026-10-26T18:00:00Z')), { date: '2026-10-26', hour: 19, weekday: 1 });
});

test('nudgeKindFor: Mo–Sa 19 Uhr Tageserinnerung, So 18 Uhr letzte Chance', () => {
  assert.equal(R.nudgeKindFor(1, 19), 'daily');
  assert.equal(R.nudgeKindFor(6, 19), 'daily');
  assert.equal(R.nudgeKindFor(3, 18), null);
  assert.equal(R.nudgeKindFor(3, 20), null);
  assert.equal(R.nudgeKindFor(7, 18), 'last_call');
  assert.equal(R.nudgeKindFor(7, 19), null);
  assert.equal(R.nudgeKindFor(7, 17), null);
});

test('stündlicher Cron trifft trotz Zeitumstellung genau eine Stunde', () => {
  const kinds = (fromIso, hours) => {
    const out = [];
    for (let h = 0; h < hours; h++) {
      const d = new Date(Date.parse(fromIso) + h * 3600_000);
      const t = R.berlinTime(d);
      const k = R.nudgeKindFor(t.weekday, t.hour);
      if (k) out.push(`${d.toISOString().slice(0, 13)}Z ${k}`);
    }
    return out;
  };
  // Samstag 24.10. bis Montag 26.10. (UTC)
  assert.deepEqual(kinds('2026-10-24T00:00:00Z', 72), [
    '2026-10-24T17Z daily', // 19 Uhr Sommerzeit
    '2026-10-25T17Z last_call', // 18 Uhr Winterzeit
    '2026-10-26T18Z daily', // 19 Uhr Winterzeit
  ]);
  // Sonntag davor, noch Sommerzeit: 18 Uhr = 16:00 UTC
  assert.deepEqual(kinds('2026-10-18T00:00:00Z', 24), ['2026-10-18T16Z last_call']);
});

test('isQuietHour: 22–7 Uhr Berlin, vor und nach der Zeitumstellung', () => {
  assert.equal(R.isQuietHour(at('2026-10-21T19:59:00Z')), false); // 21:59
  assert.equal(R.isQuietHour(at('2026-10-21T20:00:00Z')), true); // 22:00
  assert.equal(R.isQuietHour(at('2026-10-22T04:59:00Z')), true); // 06:59
  assert.equal(R.isQuietHour(at('2026-10-22T05:00:00Z')), false); // 07:00
  assert.equal(R.isQuietHour(at('2026-10-26T05:59:00Z')), true); // 06:59 Winterzeit
  assert.equal(R.isQuietHour(at('2026-10-26T06:00:00Z')), false); // 07:00
  assert.equal(R.isQuietHour(at('2026-10-26T20:59:00Z')), false); // 21:59
  assert.equal(R.isQuietHour(at('2026-10-26T21:00:00Z')), true); // 22:00
  assert.equal(R.hourIsQuiet(3, null), false);
  assert.equal(R.hourIsQuiet(13, { start: 12, end: 14 }), true);
});

test('berlinDate und berlinWeekStart um Mitternacht', () => {
  assert.equal(R.berlinDate(at('2026-10-26T22:30:00Z')), '2026-10-26'); // 23:30 MEZ
  assert.equal(R.berlinDate(at('2026-10-26T23:30:00Z')), '2026-10-27'); // 00:30 MEZ
  assert.equal(R.berlinWeekStart(at('2026-10-25T17:00:00Z')), '2026-10-19');
  assert.equal(R.berlinWeekStart(at('2026-10-25T23:30:00Z')), '2026-10-26'); // Montag 00:30
  assert.equal(R.berlinWeekStart(at('2026-10-18T22:30:00Z')), '2026-10-19'); // Montag 00:30 MESZ
  assert.equal(R.addDays('2026-10-31', 1), '2026-11-01');
});

// ── Env und Schwelle ─────────────────────────────────────────────────────────

test('thresholdFromEnv: Standard 10, sonst ganze Zahl ab 1', () => {
  assert.equal(R.RIVAL_THRESHOLD_DEFAULT, 10);
  assert.equal(R.thresholdFromEnv(undefined), 10);
  assert.equal(R.thresholdFromEnv(''), 10);
  assert.equal(R.thresholdFromEnv(' 20 '), 20);
  assert.equal(R.thresholdFromEnv('7.9'), 7);
  assert.equal(R.thresholdFromEnv('abc'), 10);
  assert.equal(R.thresholdFromEnv('0'), 10);
  assert.equal(R.thresholdFromEnv('-5'), 10);
});

test('rivalReached: ab der Schwelle einschließlich', () => {
  assert.equal(R.rivalReached(10, 10), true);
  assert.equal(R.rivalReached(9, 10), false);
  assert.equal(R.rivalReached(null, 10), false);
});

test('flagFromEnv: DRY_RUN ist ohne Angabe an', () => {
  assert.equal(R.flagFromEnv(undefined, true), true);
  assert.equal(R.flagFromEnv('false', true), false);
  assert.equal(R.flagFromEnv('FALSE', true), false);
  assert.equal(R.flagFromEnv('0', true), false);
  assert.equal(R.flagFromEnv('true', false), true);
  assert.equal(R.flagFromEnv('vielleicht', true), true);
});

test('isFresh: nur Ereignisse der letzten 15 Minuten', () => {
  const now = at('2026-10-21T10:00:00Z');
  assert.equal(R.isFresh('2026-10-21T09:50:00Z', now), true);
  assert.equal(R.isFresh('2026-10-21T09:40:00Z', now), false);
  assert.equal(R.isFresh(null, now), false);
});

// ── Anteil ──────────────────────────────────────────────────────────────────

test('sharePeople: echte Teilnehmer ab 2, sonst erwartete Besetzung', () => {
  assert.equal(R.sharePeople('1v1', 1), 2);
  assert.equal(R.sharePeople('2v2', 1), 4);
  assert.equal(R.sharePeople('2v2', 3), 3);
  assert.equal(R.sharePeople('ffa', 5), 5);
  assert.equal(R.sharePeople('ffa', 1), 2);
  assert.equal(R.fairShareOf(100, 2), 50);
  assert.equal(R.fairShareOf(101, 2), 51);
});

test('participantsFor: wie in der App, mit Austritt in der Woche', () => {
  const ms = [
    { user_id: 'a', joined_at: '2026-10-01T10:00:00Z', left_at: null },
    { user_id: 'b', joined_at: '2026-10-01T10:00:00Z', left_at: '2026-10-20T10:00:00Z' }, // in dieser Woche gegangen
    { user_id: 'c', joined_at: '2026-10-01T10:00:00Z', left_at: '2026-10-15T10:00:00Z' }, // Vorwoche
    { user_id: 'd', joined_at: '2026-10-26T08:00:00Z', left_at: null }, // erst nächste Woche
  ];
  assert.deepEqual(R.participantsFor(ms, '2026-10-19').map((m) => m.user_id), ['a', 'b']);
  assert.deepEqual(R.participantsFor([], '2026-10-19'), []);
});

// ── Texte ────────────────────────────────────────────────────────────────────

test('Texte: Rivale wie im Vorab-Bildschirm, Erinnerungen kurz', () => {
  assert.deepEqual(R.rivalAlert({ senderName: 'Benny', senderToday: 12, compName: 'Büro-Battle', compEmoji: '💪' }), {
    title: '🔥 Benny ist los', subtitle: '💪 Büro-Battle', body: 'Schon 12 Reps heute — du noch bei 0.',
  });
  assert.deepEqual(R.dailyNudgeAlert({ compName: 'Büro-Battle', rivalName: 'Joni', rivalToday: 40 }), {
    title: '⏰ Heute noch nichts für Büro-Battle', body: 'Joni hat schon 40 Reps – zieh nach!',
  });
  assert.equal(R.dailyNudgeAlert({ compName: 'Büro-Battle', rivalToday: 0 }).body, 'Ein Satz reicht, um vorzulegen.');
  assert.equal(
    R.lastCallAlert({ compName: 'X', missing: [{ amount: 20, name: 'Liegestütze' }, { amount: 5, name: 'Dips' }] }).body,
    'Dir fehlen noch 20 Liegestütze und 5 Dips bis Mitternacht.',
  );
  assert.equal(R.joinAlert({ name: 'Joni', mode: '1v1', compName: 'X', compEmoji: '⚔️' }).title, '🎉 Joni ist dabei');
  assert.equal(R.joinAlert({ name: 'Joni', mode: 'ffa', compName: 'X' }).body, 'Die Challenge läuft. Leg los!');
  assert.equal(
    R.reactionAlert({ reactorName: 'Joni', emoji: '🔥', amount: 25, unitName: 'Klimmzüge', compName: 'X' }).body,
    'Joni hat auf deine 25 Klimmzüge reagiert.',
  );
  assert.equal(R.reactionAlert({ reactorName: 'Joni', emoji: '🔥', compName: 'X' }).body, 'Joni hat auf deinen Satz reagiert.');
  assert.equal(R.cleanText('a'.repeat(50), 10), 'aaaaaaaaa…');
  assert.equal(R.cleanText('  ', 10, 'Jemand'), 'Jemand');
  assert.equal(R.joinList(['a', 'b', 'c']), 'a, b und c');
});

test('Chat: Text, Fenster, Empfänger', () => {
  assert.deepEqual(R.chatAlert({ senderName: 'Joni', text: 'Nächste Woche\n Klimmzüge?', compName: 'Büro-Battle', compEmoji: '💪' }), {
    title: '💬 Joni', subtitle: '💪 Büro-Battle', body: 'Nächste Woche Klimmzüge?',
  });
  assert.equal(R.chatAlert({ senderName: '', text: 'x', compName: 'X', lang: 'en' }).title, '💬 Someone');
  assert.equal(Array.from(R.chatAlert({ senderName: 'A', text: 'a'.repeat(400), compName: 'X' }).body).length, 180);
  // 10-Minuten-Fenster
  assert.equal(R.chatPushRef('2026-12-04T12:00:00Z'), R.chatPushRef('2026-12-04T12:09:59Z'));
  assert.notEqual(R.chatPushRef('2026-12-04T12:09:59Z'), R.chatPushRef('2026-12-04T12:10:00Z'));
  const now = new Date('2026-12-04T12:00:00Z');
  const members = [
    { user_id: 'me' }, { user_id: 'a' }, { user_id: 'left', left_at: '2026-11-01' }, { user_id: 'paused', paused_at: '2026-11-01' },
    { user_id: 'muted' }, { user_id: 'reading' }, { user_id: 'readOld' }, { user_id: 'blocksMe' }, { user_id: 'iBlock' },
  ];
  const got = R.chatRecipients(members, {
    senderId: 'me', now,
    reads: [
      { user_id: 'muted', muted: true }, { user_id: 'reading', read_at: '2026-12-04T11:59:30Z' },
      { user_id: 'readOld', read_at: '2026-12-04T11:58:00Z' },
    ],
    blocks: [{ blocker: 'blocksMe', blocked: 'me' }, { blocker: 'me', blocked: 'iBlock' }],
  }).map((m) => m.user_id);
  assert.deepEqual(got, ['a', 'readOld']);
});

test('pushLang: Sprache aus profiles.language, sonst Deutsch', () => {
  assert.equal(R.pushLang('en'), 'en');
  assert.equal(R.pushLang(' EN '), 'en');
  assert.equal(R.pushLang('de'), 'de');
  assert.equal(R.pushLang(null), 'de');
  assert.equal(R.pushLang(undefined), 'de');
  assert.equal(R.pushLang('fr'), 'de'); // keine Push-Texte → Deutsch
  assert.equal(R.pushLang('constructor'), 'de');
  // Jede Sprache hat alle Texte
  for (const lang of ['en', 'fi', 'sv']) {
    assert.equal(R.pushLang(lang), lang);
    assert.deepEqual(Object.keys(R.PUSH_TEXT[lang]).sort(), Object.keys(R.PUSH_TEXT.de).sort());
  }
});

test('Texte auf Englisch: gleiche Platzhalter, Namen bleiben', () => {
  assert.deepEqual(R.rivalAlert({ lang: 'en', senderName: 'Benny', senderToday: 12, compName: 'Büro-Battle', compEmoji: '💪' }), {
    title: '🔥 Benny is on a roll', subtitle: '💪 Büro-Battle', body: 'Already 12 reps today — you’re still at 0.',
  });
  assert.equal(R.rivalAlert({ lang: 'en', senderName: '', senderToday: 10, compName: 'X' }).title, '🔥 Someone is on a roll');
  assert.equal(R.rivalAlert({ senderName: '', senderToday: 10, compName: 'X' }).title, '🔥 Jemand ist los');
  assert.deepEqual(R.dailyNudgeAlert({ lang: 'en', compName: 'Büro-Battle', rivalName: 'Joni', rivalToday: 40 }), {
    title: '⏰ Nothing yet today for Büro-Battle', body: 'Joni already has 40 reps – time to catch up!',
  });
  assert.equal(R.dailyNudgeAlert({ lang: 'en', compName: 'X', rivalName: 'Joni', rivalToday: 1 }).body, 'Joni already has 1 rep – time to catch up!');
  assert.equal(R.dailyNudgeAlert({ lang: 'en', compName: '', rivalToday: 0 }).title, '⏰ Nothing yet today for your challenge');
  assert.equal(R.dailyNudgeAlert({ lang: 'en', compName: 'X', rivalToday: 0 }).body, 'One set is all it takes to get ahead.');
  assert.deepEqual(
    R.lastCallAlert({ lang: 'en', compName: 'X', missing: [{ amount: 20, name: 'Push-ups' }, { amount: 5, name: 'Dips' }, { amount: 3, name: '' }] }),
    { title: '⏳ Last chance for X', body: 'You still need 20 Push-ups, 5 Dips and 3 reps before midnight.' },
  );
  assert.equal(R.joinAlert({ lang: 'en', name: 'Joni', mode: '1v1', compName: 'X' }).title, '🎉 Joni is in');
  assert.equal(R.joinAlert({ lang: 'en', name: 'Joni', mode: '1v1', compName: 'X' }).body, 'The duel is on. Let’s go!');
  assert.equal(R.joinAlert({ lang: 'en', name: 'Joni', mode: '2v2', compName: 'X' }).body, 'The challenge is on. Let’s go!');
  assert.equal(
    R.reactionAlert({ lang: 'en', reactorName: 'Joni', emoji: '🔥', amount: 25, unitName: 'Pull-ups', compName: 'X' }).body,
    'Joni reacted to your 25 Pull-ups.',
  );
  assert.equal(R.reactionAlert({ lang: 'en', reactorName: 'Joni', emoji: '🔥', amount: 1, unitName: 'Pull-ups', compName: 'X' }).body, 'Joni reacted to your set.');
  assert.equal(R.joinList(['a', 'b', 'c'], 'and'), 'a, b and c');
});

test('localizedCategoryName: nur Standard-Übungen werden übersetzt', () => {
  assert.equal(R.localizedCategoryName({ name: 'Liegestütze', competition_id: null }, 'en'), 'Push-ups');
  assert.equal(R.localizedCategoryName({ name: 'Klimmzüge' }, 'en'), 'Pull-ups');
  assert.equal(R.localizedCategoryName({ name: 'Kniebeugen', competition_id: null }, 'en'), 'Squats');
  assert.equal(R.localizedCategoryName({ name: '20-Min-AMRAP', competition_id: null }, 'en'), '20-min AMRAP');
  assert.equal(R.localizedCategoryName({ name: '20-Min-AMRAP', competition_id: null }, 'de'), '20-Min-AMRAP');
  assert.equal(R.localizedCategoryName({ name: 'Liegestütze', competition_id: null }, 'de'), 'Liegestütze');
  assert.equal(R.localizedCategoryName({ name: 'Liegestütze', competition_id: null }, null), 'Liegestütze');
  // Eigene Übung einer Challenge bleibt, wie sie ist
  assert.equal(R.localizedCategoryName({ name: 'Liegestütze', competition_id: 'c1' }, 'en'), 'Liegestütze');
  assert.equal(R.localizedCategoryName({ name: 'Dips', competition_id: null }, 'en'), 'Dips');
  assert.equal(R.localizedCategoryName({ name: 'constructor', competition_id: null }, 'en'), 'constructor');
  assert.equal(R.localizedCategoryName(null, 'en'), '');
});

test('Finnische und schwedische Mitteilungen behalten Namen und Mengen', () => {
  assert.deepEqual(R.rivalAlert({ lang: 'fi', senderName: 'Benny', senderToday: 12, compName: 'Büro-Battle', compEmoji: '💪' }), {
    title: '🔥 Benny on vauhdissa', subtitle: '💪 Büro-Battle', body: 'Jo 12 toistoa tänään — sinulla vielä 0.',
  });
  assert.equal(R.dailyNudgeAlert({ lang: 'fi', compName: 'X', rivalName: 'Joni', rivalToday: 1 }).body,
    'Joni on tehnyt jo 1 toiston – ota kiinni!');
  assert.equal(R.lastCallAlert({ lang: 'fi', compName: 'X', missing: [{ amount: 30, name: 'Punnerrukset' }, { amount: 10, name: 'Oma harjoitus' }] }).body,
    'Tee vielä ennen keskiyötä: Punnerrukset: 30 ja Oma harjoitus: 10.');
  assert.equal(R.joinAlert({ lang: 'fi', name: 'Joni', mode: '1v1', compName: 'X' }).body,
    'Kaksintaistelu on alkanut. Aloitetaan!');
  assert.equal(R.reactionAlert({ lang: 'fi', reactorName: 'Joni', emoji: '🔥', amount: 25, unitName: 'Leuanvedot', compName: 'X' }).body,
    'Joni reagoi sarjaasi (Leuanvedot: 25).');
  assert.deepEqual(R.rivalAlert({ lang: 'sv', senderName: 'Benny', senderToday: 12, compName: 'Büro-Battle', compEmoji: '💪' }), {
    title: '🔥 Benny är i gång', subtitle: '💪 Büro-Battle', body: 'Redan 12 reps i dag — du är fortfarande på 0.',
  });
  assert.equal(R.dailyNudgeAlert({ lang: 'sv', compName: 'X', rivalName: 'Joni', rivalToday: 1 }).body,
    'Joni har redan gjort 1 rep – dags att komma ikapp!');
  assert.equal(R.lastCallAlert({ lang: 'sv', compName: 'X', missing: [{ amount: 30, name: 'Armhävningar' }, { amount: 10, name: 'Dips' }] }).body,
    'Du behöver fortfarande 30 Armhävningar och 10 Dips före midnatt.');
  assert.equal(R.joinAlert({ lang: 'sv', name: 'Joni', mode: '1v1', compName: 'X' }).body,
    'Duellen är i gång. Nu kör vi!');
  assert.equal(R.reactionAlert({ lang: 'sv', reactorName: 'Joni', emoji: '🔥', amount: 25, unitName: 'Chins', compName: 'X' }).body,
    'Joni reagerade på dina 25 Chins.');
  for (const [lang, pushups, pullups, squats] of [
    ['fi', 'Punnerrukset', 'Leuanvedot', 'Kyykyt'], ['sv', 'Armhävningar', 'Chins', 'Knäböj'],
  ]) {
    for (const [name, localized] of [['Liegestütze', pushups], ['Klimmzüge', pullups], ['Kniebeugen', squats]]) {
      assert.equal(R.localizedCategoryName({ name, competition_id: null }, lang), localized);
      assert.equal(R.localizedCategoryName({ name, competition_id: 'custom' }, lang), name);
    }
  }
});

test('Ranking-Mitteilungen in allen App-Sprachen', () => {
  assert.deepEqual(R.rankOvertakenAlert({ lang: 'fi', senderName: 'Benny', categoryName: 'Klimmzüge', rank: 3 }), {
    title: '🏆 Tulostaulu', body: 'Benny ohitti sinut. Uusi sijoituksesi: 3 (Leuanvedot).',
  });
  assert.deepEqual(R.rankOvertakenAlert({ lang: 'sv', senderName: 'Benny', categoryName: 'Liegestütze', rank: 2 }), {
    title: '🏆 Topplista', body: 'Benny gick om dig. Du ligger nu på plats 2 i Armhävningar.',
  });
  assert.equal(R.rankingTextFor('fi').reps(40).replace(/\s/g, ' '), '40 toistoa');
  assert.equal(R.rankingTextFor('fi').reps(1), '1 toisto');
  assert.equal(R.rankingTextFor('de').reps(1234), '1.234 Reps');
  assert.equal(R.rankingTextFor('en').closedBody('🥇 Pull-ups', R.rankingTextFor('en').reps(1234)), '🥇 Pull-ups · 1,234 reps');
  assert.equal(R.rankingTextFor('fi').rounds(2), '2 kierrosta');
  assert.equal(R.rankingTextFor('sv').closedTitle('oktober'), '🏆 oktober är avslutad');
  assert.equal(R.rankingTextFor('sv').lastDayBody('12 Chins', 2), '12 Chins kvar till plats 2.');
  assert.equal(R.rankingTextFor('constructor'), R.RANKING_TEXT.de);
});

test('Texte nennen weder den alten Namen noch Tom Holland', () => {
  const src = readFileSync(fn('_shared/push-rules.ts'), 'utf8')
    .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(src, /Projekt Terminator|Tom Holland/);
});

// ── Tageserinnerung planen ──────────────────────────────────────────────────

const TODAY = '2026-10-21'; // Mittwoch
const WEEK = '2026-10-19';
const comp = (id, extra = {}) => ({ id, name: `C-${id}`, emoji: '💪', mode: '1v1', start_date: '2026-10-01', end_date: null, archived_at: null, ...extra });
const member = (competition_id, user_id, extra = {}) => ({
  competition_id, user_id, team: null, joined_at: '2026-10-01T10:00:00Z', left_at: null, display_name: user_id.toUpperCase(), main_competition_id: null, ...extra,
});
const goal = (id, competition_id, target, cat = {}) => ({
  id, competition_id, target_reps: target, category: { name: 'Liegestütze', kind: 'sports', challenge_type: 'standard', ...cat },
});
const set = (user_id, competition_id, challenge_id, reps, created_at) => ({ user_id, competition_id, challenge_id, reps, created_at });

function base(over = {}) {
  return {
    kind: 'daily', today: TODAY, weekStart: WEEK,
    tokenUsers: ['a', 'b'],
    competitions: [comp('c1')],
    members: [member('c1', 'a'), member('c1', 'b')],
    goals: [
      goal('g1', 'c1', 100),
      goal('g2', 'c1', 1, { name: 'Bring Sally Up', challenge_type: 'bring_sally_up' }),
      goal('g3', 'c1', 60, { name: 'Coding', kind: 'work' }),
    ],
    sets: [
      set('b', 'c1', 'g1', 15, '2026-10-21T10:00:00Z'),
      set('a', 'c1', 'g1', 20, '2026-10-19T10:00:00Z'),
    ],
    alreadyPushed: [],
    ...over,
  };
}

test('daily: wer heute nichts hat, bekommt die Erinnerung mit dem Rivalen', () => {
  const plans = R.planNudges(base());
  assert.deepEqual(plans, [{
    user_id: 'a', competition_id: 'c1', kind: 'daily',
    alert: { title: '⏰ Heute noch nichts für C-c1', body: 'B hat schon 15 Reps – zieh nach!' },
  }]);
});

test('daily: Obergrenze, fehlendes Token und Aktivität heute verhindern die Erinnerung', () => {
  assert.deepEqual(R.planNudges(base({ alreadyPushed: [R.pushKey('a', 'c1')] })), []);
  assert.deepEqual(R.planNudges(base({ tokenUsers: ['b'] })), []);
  // Ein Pflicht-Workout heute zählt als „heute schon was gemacht“.
  const withWorkout = base();
  withWorkout.sets.push(set('a', 'c1', 'g2', 180, '2026-10-21T06:00:00Z'));
  assert.deepEqual(R.planNudges(withWorkout), []);
});

test('daily: wer die Challenge für sich deaktiviert hat, bekommt keine Erinnerung', () => {
  const p = base({ members: [member('c1', 'a', { paused_at: '2026-10-20T08:00:00Z' }), member('c1', 'b')] });
  assert.deepEqual(R.planNudges(p), []);
});

test('daily: Workout-Sätze des Rivalen zählen nicht als Reps', () => {
  const p = base({ sets: [set('b', 'c1', 'g2', 204, '2026-10-21T10:00:00Z')] });
  assert.equal(R.planNudges(p)[0].alert.body, 'Ein Satz reicht, um vorzulegen.');
});

test('daily: Satz kurz nach Mitternacht (Winterzeit) zählt für den neuen Tag', () => {
  const p = base({
    today: '2026-10-26', weekStart: '2026-10-26',
    goals: [goal('g9', 'c1', 100)],
    sets: [set('a', 'c1', 'g9', 10, '2026-10-25T23:30:00Z')], // Montag 00:30 MEZ
  });
  assert.deepEqual(R.planNudges(p).map((x) => x.user_id), ['b']);
  // 22:30 UTC ist noch Sonntag → zählt nicht für Montag
  p.sets = [set('a', 'c1', 'g9', 10, '2026-10-25T22:30:00Z')];
  assert.deepEqual(R.planNudges(p).map((x) => x.user_id).sort(), ['a', 'b']);
});

test('daily: ohne Wiederholungs-Ziele, archiviert oder beendet keine Erinnerung', () => {
  assert.deepEqual(R.planNudges(base({ goals: [goal('g2', 'c1', 1, { challenge_type: 'tom_holland' })] })), []);
  assert.deepEqual(R.planNudges(base({ competitions: [comp('c1', { archived_at: '2026-10-20T10:00:00Z' })] })), []);
  assert.deepEqual(R.planNudges(base({ competitions: [comp('c1', { end_date: '2026-10-20' })] })), []);
  assert.deepEqual(R.planNudges(base({ competitions: [comp('c1', { start_date: '2026-10-22' })] })), []);
});

test('daily: bei 2v2 kommt der Rivale aus dem anderen Team, ausgetretene zählen nicht', () => {
  const p = base({
    tokenUsers: ['a'],
    competitions: [comp('c1', { mode: '2v2' })],
    members: [
      member('c1', 'a', { team: 'A' }), member('c1', 'c', { team: 'A' }),
      member('c1', 'b', { team: 'B' }), member('c1', 'd', { team: 'B', left_at: '2026-10-20T10:00:00Z' }),
    ],
    sets: [
      set('c', 'c1', 'g1', 50, '2026-10-21T09:00:00Z'),
      set('b', 'c1', 'g1', 10, '2026-10-21T09:00:00Z'),
      set('d', 'c1', 'g1', 99, '2026-10-21T09:00:00Z'),
    ],
  });
  assert.equal(R.planNudges(p)[0].alert.body, 'B hat schon 10 Reps – zieh nach!');
});

test('daily: höchstens eine Erinnerung pro Nutzer und Lauf, Haupt-Challenge zuerst', () => {
  const p = base({
    tokenUsers: ['a'],
    competitions: [comp('c1'), comp('c2')],
    members: [member('c1', 'a'), member('c1', 'b'), member('c2', 'a', { main_competition_id: 'c2' }), member('c2', 'e')],
    goals: [goal('g1', 'c1', 100), goal('g5', 'c2', 100)],
    sets: [set('b', 'c1', 'g1', 30, '2026-10-21T09:00:00Z')],
  });
  // Haupt-Challenge schlägt den aktiveren Rivalen
  p.members = p.members.map((m) => (m.user_id === 'a' ? { ...m, main_competition_id: 'c2' } : m));
  assert.deepEqual(R.planNudges(p).map((x) => x.competition_id), ['c2']);
  // Ohne Haupt-Challenge: die mit dem aktivsten Rivalen
  p.members = p.members.map((m) => ({ ...m, main_competition_id: null }));
  assert.deepEqual(R.planNudges(p).map((x) => x.competition_id), ['c1']);
  assert.equal(R.planNudges({ ...p, maxPerUser: 2 }).length, 2);
});

test('last_call: offener Wochenanteil nach SHARE_BASIS', () => {
  const p = base({ kind: 'last_call', today: '2026-10-25' });
  // 1v1, 2 Teilnehmer: Anteil 50. A hat 20, B 15.
  const plans = R.planNudges(p);
  assert.deepEqual(plans.map((x) => [x.user_id, x.alert.body]), [
    ['a', 'Dir fehlen noch 30 Liegestütze bis Mitternacht.'],
    ['b', 'Dir fehlen noch 35 Liegestütze bis Mitternacht.'],
  ]);
  assert.equal(plans[0].alert.title, '⏳ Letzte Chance für C-c1');
  // Wer den Anteil hat, bekommt nichts. Arbeit (Minuten) und Workouts zählen nicht.
  p.sets.push(set('a', 'c1', 'g1', 30, '2026-10-24T10:00:00Z'));
  assert.deepEqual(R.planNudges(p).map((x) => x.user_id), ['b']);
});

test('Erinnerungen in der Sprache der Empfänger (profiles.language)', () => {
  const p = base({ members: [member('c1', 'a', { language: 'en' }), member('c1', 'b')] });
  assert.deepEqual(R.planNudges(p), [{
    user_id: 'a', competition_id: 'c1', kind: 'daily',
    alert: { title: '⏰ Nothing yet today for C-c1', body: 'B already has 15 reps – time to catch up!' },
  }]);
  // last_call: Standard-Übung übersetzt, eigene Übung nicht; ohne Sprache Deutsch
  const lc = base({
    kind: 'last_call', today: '2026-10-25',
    members: [member('c1', 'a', { language: 'en' }), member('c1', 'b', { language: null })],
    goals: [goal('g1', 'c1', 100, { competition_id: null }), goal('g4', 'c1', 20, { name: 'Dips', competition_id: 'c1' })],
  });
  assert.deepEqual(R.planNudges(lc).map((x) => [x.user_id, x.alert.title, x.alert.body]), [
    ['a', '⏳ Last chance for C-c1', 'You still need 30 Push-ups and 10 Dips before midnight.'],
    ['b', '⏳ Letzte Chance für C-c1', 'Dir fehlen noch 35 Liegestütze und 10 Dips bis Mitternacht.'],
  ]);
  const nordic = base({
    kind: 'last_call', today: '2026-10-25',
    members: [member('c1', 'a', { language: 'fi' }), member('c1', 'b', { language: 'sv' })],
    goals: [goal('g1', 'c1', 100, { competition_id: null })],
  });
  assert.deepEqual(R.planNudges(nordic).map(x => [x.user_id, x.alert.body]), [
    ['a', 'Tee vielä ennen keskiyötä: Punnerrukset: 30.'],
    ['b', 'Du behöver fortfarande 35 Armhävningar före midnatt.'],
  ]);
});

test('last_call: allein gerechnet mit erwarteter Besetzung, ausgetretene zählen in der Woche mit', () => {
  // Allein in 1v1: Anteil = 100 / 2
  const solo = base({ kind: 'last_call', today: '2026-10-25', tokenUsers: ['a'], members: [member('c1', 'a')], sets: [] });
  assert.equal(R.planNudges(solo)[0].alert.body, 'Dir fehlen noch 50 Liegestütze bis Mitternacht.');
  // ffa mit 3 Teilnehmern in dieser Woche (einer ist am Dienstag gegangen): 90 / 3 = 30
  const ffa = base({
    kind: 'last_call', today: '2026-10-25', tokenUsers: ['a'],
    competitions: [comp('c1', { mode: 'ffa' })],
    members: [member('c1', 'a'), member('c1', 'b'), member('c1', 'x', { left_at: '2026-10-20T10:00:00Z' })],
    goals: [goal('g1', 'c1', 90), goal('g4', 'c1', 30, { name: 'Dips' })],
    sets: [set('a', 'c1', 'g1', 10, '2026-10-20T10:00:00Z')],
  });
  assert.equal(R.planNudges(ffa)[0].alert.body, 'Dir fehlen noch 20 Liegestütze und 10 Dips bis Mitternacht.');
});

// ── APNs-Helfer (ohne Netz) ─────────────────────────────────────────────────

test('sendToDevices: zählt Zustellungen und sammelt tote Tokens', async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    const token = url.split('/').pop();
    if (token === 't4') throw new Error('offline');
    const reply = { t1: [200, ''], t2: [410, '{"reason":"Unregistered"}'], t3: [400, '{"reason":"BadDeviceToken"}'] }[token];
    return new Response(reply[1], { status: reply[0] });
  };
  try {
    const cfg = A.apnsConfigFrom((k) => ({ APNS_KEY_ID: 'K', APNS_TEAM_ID: 'T', APNS_PRIVATE_KEY: 'P' })[k]);
    assert.equal(cfg.env, 'production');
    assert.equal(cfg.bundleId, 'com.bennyjoni.terminator');
    assert.equal(A.apnsConfigured(cfg), true);
    assert.equal(A.apnsConfigured(A.apnsConfigFrom(() => undefined)), false);
    const r = await A.sendToDevices(cfg, 'jwt', ['t1', 't2', 't3', 't4'], { aps: { alert: { body: 'x' } } });
    assert.equal(r.sent, 1);
    assert.deepEqual(r.dead, ['t2', 't3']);
    assert.equal(r.failures.length, 3);
    assert.ok(calls[0].url.startsWith('https://api.push.apple.com/3/device/'));
    assert.equal(calls[0].init.headers['apns-topic'], 'com.bennyjoni.terminator');
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ── Code-Regeln der Functions (statisch, Deno läuft hier nicht) ─────────────

test('notify-set: Überholen statt Tagesschwelle, Antwort ohne Empfänger und Tageswert', () => {
  const src = readFileSync(fn('notify-set/index.ts'), 'utf8');
  assert.doesNotMatch(src, /RIVAL_THRESHOLD/);
  assert.match(src, /overtakenSides\(after - added, after, others\)/);
  assert.match(src, /completesAll\(progress\)/);
  // Secret: ohne gesetztes Secret zu, Vergleich in konstanter Zeit
  assert.match(src, /if \(!WEBHOOK_SECRET \|\| !sameSecret\(/);
  // Obergrenze je Art und ref über den Unique-Index, keine Sperre über alle Arten
  assert.match(src, /ref: job\.ref \?\? null/);
  for (const m of src.matchAll(/Response\.json\(([\s\S]*?)\);/g)) {
    assert.doesNotMatch(m[1], /recipients|senderToday/, `Antwort verrät Daten: ${m[1]}`);
  }
  // Ruhezeit vor dem Anlegen des Clients, also vor jedem push_log-Insert
  assert.ok(src.indexOf('isQuietHour(') < src.indexOf('createClient(SUPABASE_URL'));
  // Texte je Empfänger in dessen Sprache, mit Ausweichweg ohne Spalte profiles.language
  assert.match(src, /fetchMembers\("display_name, language"\)/);
  assert.match(src, /fetchMembers\("display_name"\)/);
  assert.match(src, /alert: job\.alert\(lang, userId\)/);
  assert.doesNotMatch(src, /"Jemand"/);
});

test('daily-nudge: Sprache der Empfänger, ohne Spalte profiles.language wie bisher', () => {
  const src = readFileSync(fn('daily-nudge/index.ts'), 'utf8');
  assert.match(src, /loadMembers\("display_name, main_competition_id, language"\)/);
  assert.match(src, /loadMembers\("display_name, main_competition_id"\)/);
  assert.match(src, /language: m\.profile\?\.language \?\? null/);
  assert.match(src, /category:category_id\(name, competition_id,/);
});

test('daily-nudge: im DRY_RUN kein Versand und kein push_log', () => {
  const src = readFileSync(fn('daily-nudge/index.ts'), 'utf8');
  const dry = src.indexOf('if (dryRun) {');
  const ret = src.indexOf('return Response.json({ dry_run: true', dry);
  const send = src.indexOf('await sendPlans(');
  assert.ok(dry > 0 && ret > dry && send > ret, 'sendPlans darf erst nach dem DRY_RUN-Return kommen');
  assert.doesNotMatch(src.slice(0, send), /sendToDevices\(|sendApns\(|\.insert\(/);
  assert.doesNotMatch(src, /sendApns/);
  assert.match(src, /flagFromEnv\(Deno\.env\.get\("DRY_RUN"\), true\)/);
  // NUDGE_SECRET fail closed
  assert.match(src, /if \(!NUDGE_SECRET\)/);
});

// ── Überholt und 100 % (notify-set) ──────────────────────────────────────────

test('overtakenSides: nur wer vorher gleichauf oder vorn lag und jetzt dahinter liegt', () => {
  const sides = [{ id: 'a', value: 50 }, { id: 'b', value: 70 }, { id: 'c', value: 0 }, { id: 'd', value: 45 }];
  // 45 → 60: überholt a (50); b (70) bleibt vorn, d (45) lag schon dahinter... gleichauf zählt
  assert.deepEqual(R.overtakenSides(45, 60, sides).map((s) => s.id), ['a', 'd']);
  // 50 → 50 ändert nichts
  assert.deepEqual(R.overtakenSides(50, 50, sides), []);
  // Seiten bei 0 lösen nichts aus (erster Satz der Woche)
  assert.deepEqual(R.overtakenSides(0, 10, [{ id: 'c', value: 0 }]), []);
  // schon vorher vorn: kein neues Überholen
  assert.deepEqual(R.overtakenSides(80, 90, sides), []);
});

test('completesAll: erst der Eintrag, der die letzte Lücke schließt', () => {
  assert.equal(R.completesAll([{ share: 50, value: 50, added: 10 }, { share: 30, value: 40, added: 0 }]), true);
  // schon vorher fertig
  assert.equal(R.completesAll([{ share: 50, value: 70, added: 10 }, { share: 30, value: 40, added: 0 }]), false);
  // noch nicht fertig
  assert.equal(R.completesAll([{ share: 50, value: 49, added: 10 }, { share: 30, value: 40, added: 0 }]), false);
  // Pflicht-Workout: erster Durchgang schließt
  assert.equal(R.completesAll([{ share: 1, value: 1, added: 1 }]), true);
  assert.equal(R.completesAll([]), false);
});

test('overtakeAlert und goalAlert: Texte in Deutsch und Englisch', () => {
  const de = R.overtakeAlert({ senderName: 'Benny', unitName: 'Liegestütze', theirs: 120, mine: 110, compName: 'Duell', compEmoji: '⚔️' });
  assert.deepEqual(de, { title: '⚡ Benny hat dich überholt', subtitle: '⚔️ Duell', body: 'Liegestütze: 120 zu 110. Hol dir die Führung zurück!' });
  const team = R.overtakeAlert({ lang: 'en', senderName: 'Aline', unitName: 'Push-ups', theirs: 200, mine: 190, team: true, compName: 'Alinny', compEmoji: '🏆' });
  assert.equal(team.title, '⚡ Aline overtook your team');
  assert.equal(team.body, 'Push-ups: 200 to 190. Take the lead back together!');
  const goal = R.goalAlert({ name: 'Jonas', compName: 'Bis einer heult', compEmoji: '🔥' });
  assert.deepEqual(goal, { title: '🏁 Jonas hat 100 % geschafft', subtitle: '🔥 Bis einer heult', body: 'Alle Wochenziele erledigt. Und du?' });
  assert.equal(R.goalAlert({ lang: 'en', name: 'Jonas', compName: 'X' }).title, '🏁 Jonas hit 100%');
  assert.equal(R.PUSH_KIND.overtake, 'overtake');
  assert.equal(R.PUSH_KIND.goal, 'goal');
});

test('Nordic overtake, complete-goal and weekly-ranking alerts preserve the current release events', () => {
  for (const [lang, marker, week] of [['fi', 'Lea ohitti', 'Viikko 44'], ['sv', 'Lea gick om', 'Vecka 44']]) {
    const alert = R.overtakeAlert({ lang, senderName: 'Lea', unitName: 'Custom', theirs: 30, mine: 20, compName: 'Team' });
    assert.ok(alert.title.includes(marker));
    assert.ok(alert.body.includes('Custom') && alert.body.includes('30') && alert.body.includes('20'));
    assert.ok(R.goalAlert({ lang, name: 'Lea', compName: 'Team' }).title.includes('100'));
    assert.ok(R.rankingTextFor(lang).weekTitle(44).includes(week));
    assert.ok(R.rankingTextFor(lang).lastWeekDayTitle);
  }
});

test('Actual goal-completion notification waits for the configured workout count', async () => {
  const src = readFileSync(fn('notify-set/index.ts'), 'utf8');
  const helpers = src.slice(src.indexOf('const isWorkout ='), src.indexOf('// ── Überholt'));
  const job = src.slice(src.indexOf('function goalJob('), src.indexOf('// ── Beitritt'));
  const compile = `const { WORKOUT_TYPES, expectedPeople, participantsFor, fairShareOf, workoutRunsRequired, completesAll, PUSH_KIND, goalAlert, pushLang } = R;
    const ignored = reason => Response.json({ ignored: true, reason });
    const recipientOf = m => ({user_id:m.user_id,lang:pushLang(m.profile?.language)});
    ${stripTypeScriptTypes(helpers + job)}; return goalJob;`;
  const goalJob = new Function('R', 'Response', compile)(R, Response);
  const goal = { id: 'sally', week_start: '2026-10-26', target_reps: 204, target_runs: 3, category: { kind: 'sports', challenge_type: 'bring_sally_up' } };
  const ctx = {
    set: { id: 's3', user_id: 'u1', challenge_id: 'sally', reps: 60 }, goal, goals: [goal],
    competition: { id: 'c1', mode: '1v1', name: 'Team' },
    members: [{ user_id: 'u1', joined_at: '2026-10-01', profile: {display_name:'Lea'} }, { user_id: 'u2', joined_at: '2026-10-01', profile: {language:'fi'} }],
    sets: [1,2].map(n => ({id:'s'+n,user_id:'u1',challenge_id:'sally',reps:60})),
  };
  assert.equal((await goalJob(ctx).json()).reason, 'not_complete');
  ctx.sets.push(ctx.set);
  const result = goalJob(ctx);
  assert.equal(result.kind, 'goal');
  assert.equal(result.recipients[0].lang, 'fi');
  assert.ok(result.alert('fi').title.includes('Lea'));
  ctx.sets.push({...ctx.set,id:'s4'});
  assert.equal((await goalJob(ctx).json()).reason, 'not_complete', 'No repeated 100% alert after already complete');
  assert.equal(R.workoutRunsRequired({target_reps:204}), 1, 'Legacy seconds do not become a run target');
});
