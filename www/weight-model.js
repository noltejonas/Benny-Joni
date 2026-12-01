// Benny & Joni — Gewicht (rein, ohne React).
//
// Modul „Gewicht“ pro Challenge (competitions.weight_enabled): jede Person
// wiegt sich einmal am Tag morgens, alle in der Challenge sehen die Werte.
// Ein Wert pro Person und Tag (Tabelle body_weights: user_id, day, kg).
//
// - weightComps: Challenges mit Modul, die laufen (nicht archiviert, kein
//   Freies Training). Wer darin mit mir ist, sieht mein Gewicht (sees_weight_of).
// - peopleOf: Personen dieser Challenges (ich zuerst), je einmal.
// - summary: Stand einer Person – heute, letzter Wert, Veränderung seit
//   Beginn und über sieben Tage, Wiegetage der letzten sieben Tage, Serie.
// - series: Verlauf pro Person für das Diagramm (nur Tage mit Wert).
// - fmtKg / fmtDelta: „82,4 kg“, „−0,6 kg“.
// Tests: tests/weight-model.test.cjs.

(function () {
  const P = window.PTData;
  const I = () => window.PTi18n;

  const live = (c) => c && !c.archived_at && c.mode !== 'solo';
  function weightComps(competitions = []) {
    return competitions.filter(c => live(c) && c.weight_enabled);
  }

  // Wird „Heute“ das Gewicht angeboten? Nur, wenn ich in mindestens einer
  // Challenge mit Modul mitmache (nicht für mich deaktiviert).
  function stripVisible(competitions = []) {
    return weightComps(competitions).some(c => !c.my_paused_at);
  }

  // members: Zeilen mit competition_id, user_id, left_at, profile. Ich zuerst,
  // dann nach Name; jede Person einmal.
  function peopleOf(members = [], comps = [], me) {
    const ids = new Set(comps.map(c => c.id));
    const byId = new Map();
    for (const m of members) {
      if (!ids.has(m.competition_id) || m.left_at || byId.has(m.user_id)) continue;
      byId.set(m.user_id, { id: m.user_id, profile: m.profile || null, isMe: m.user_id === me });
    }
    if (me && !byId.has(me)) byId.set(me, { id: me, profile: null, isMe: true });
    const name = (p) => p.profile?.display_name || '';
    return [...byId.values()].sort((a, b) => (b.isMe - a.isMe) || name(a).localeCompare(name(b)));
  }

  const rowsOf = (rows, userId) => rows.filter(r => r.user_id === userId).sort((a, b) => a.day.localeCompare(b.day));
  const round1 = (v) => Math.round(v * 10) / 10;

  // Letzter Wert an oder vor `day`.
  function valueOn(list, day) {
    let hit = null;
    for (const r of list) { if (r.day <= day) hit = r; else break; }
    return hit;
  }

  // Stand einer Person. since: Beginn des Vergleichs (z. B. Start der
  // Challenge); ohne gilt der erste Eintrag.
  function summary(rows = [], userId, { today, since = null } = {}) {
    const list = rowsOf(rows, userId);
    const todayRow = list.find(r => r.day === today) || null;
    const last = valueOn(list, today);
    const first = list.find(r => !since || r.day >= since) || null;
    const weekAgo = valueOn(list, P.addDays(today, -7));
    const last7 = new Set(list.filter(r => r.day > P.addDays(today, -7) && r.day <= today).map(r => r.day));
    // Serie: Tage am Stück bis heute; ist heute noch offen, zählt sie bis gestern.
    let streak = 0;
    for (let d = todayRow ? today : P.addDays(today, -1); list.some(r => r.day === d); d = P.addDays(d, -1)) streak++;
    return {
      today: todayRow,
      last,
      first,
      change: last && first && first.day < last.day ? round1(last.kg - first.kg) : null,
      week: last && weekAgo && weekAgo.day < last.day ? round1(last.kg - weekAgo.kg) : null,
      daysWeighed7: last7.size,
      streak,
      count: list.length,
    };
  }

  // Verlauf ab fromDay (inklusive) bis today, pro Person die Tage mit Wert.
  function series(rows = [], userIds = [], { fromDay = null, today } = {}) {
    return userIds.map(id => rowsOf(rows, id)
      .filter(r => (!fromDay || r.day >= fromDay) && (!today || r.day <= today))
      .map(r => ({ day: r.day, kg: r.kg })));
  }

  // Vorschlag im Eingabefeld: heutiger Wert, sonst der letzte, sonst leer.
  function suggestion(rows = [], userId, today) {
    const s = summary(rows, userId, { today });
    return s.today?.kg ?? s.last?.kg ?? null;
  }

  // Morgens = vor 12 Uhr Ortszeit. Bis dahin erinnert „Heute“ etwas deutlicher.
  function isMorning(now = new Date()) {
    return now.getHours() < 12;
  }

  // Eingabe „82,4“ / „82.4“ / „82“ → 82.4; außerhalb 20–400 kg → null.
  function parseKg(text) {
    const v = Number(String(text ?? '').trim().replace(',', '.'));
    if (!Number.isFinite(v)) return null;
    const r = round1(v);
    return r >= 20 && r <= 400 ? r : null;
  }

  function fmtKg(v) {
    if (v == null) return '–';
    return I().number(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' kg';
  }
  function fmtDelta(d) {
    if (d == null) return '–';
    const abs = I().number(Math.abs(d), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return `${d > 0 ? '+' : d < 0 ? '−' : '±'}${abs} kg`;
  }

  window.PTWeight = { weightComps, stripVisible, peopleOf, summary, series, suggestion, isMorning, parseKg, fmtKg, fmtDelta, valueOn };
})();
