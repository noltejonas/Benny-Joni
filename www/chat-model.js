/* global tr, PTi18n */
// Chat pro Challenge: reine Rechenlogik (ohne React, ohne Netz), getestet in
// tests/chat-model.test.cjs. Darstellung in chat.jsx, Datenzugriff in data.js
// (listChat, sendChat, …) bzw. demo.js.
//
// Regeln aus der Migration 20261204120000_challenge_chat.sql:
//   * Text 1–1000 Zeichen, außen ohne Leerraum.
//   * Höchstens 20 Nachrichten pro Minute (Fehler rate_limited).
//   * Gelöscht heißt: deleted_at gesetzt, Text leer; der Platzhalter bleibt.
(function () {
  const MAX_LEN = 1000;
  // Nachrichten derselben Person innerhalb von 5 Minuten bilden einen Block
  // (Name und Bild nur am Anfang).
  const RUN_GAP_MS = 5 * 60 * 1000;
  const PAGE = 50;

  function clean(text) {
    return String(text ?? '').replace(/^[\s\u200b]+|[\s\u200b]+$/g, '');
  }

  // 'ok', 'empty' oder 'long'
  function check(text) {
    const s = clean(text);
    if (!s) return 'empty';
    return Array.from(s).length > MAX_LEN ? 'long' : 'ok';
  }

  const timeOf = (m) => new Date(m.created_at).getTime();
  const byTime = (a, b) => timeOf(a) - timeOf(b) || String(a.id).localeCompare(String(b.id));

  // Neue oder geänderte Nachrichten einsortieren (Realtime, Senden, ältere
  // nachladen). Platzhalter beim Senden (pending, tempId) ersetzt die echte
  // Zeile, sobald sie da ist.
  function merge(list, incoming) {
    const out = new Map((list || []).map((m) => [m.id, m]));
    for (const m of [].concat(incoming || [])) {
      if (!m || !m.id) continue;
      if (m.tempId && out.has(m.tempId)) out.delete(m.tempId);
      out.set(m.id, { ...(out.get(m.id) || {}), ...m });
    }
    return [...out.values()].sort(byTime);
  }

  function dayKey(iso) {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function dayLabel(iso, now = new Date()) {
    const key = dayKey(iso);
    if (key === dayKey(now)) return tr('Heute');
    const y = new Date(now); y.setDate(y.getDate() - 1);
    if (key === dayKey(y)) return tr('Gestern');
    const d = new Date(iso);
    const sameYear = d.getFullYear() === now.getFullYear();
    const fmt = { weekday: 'short', day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) };
    return typeof PTi18n !== 'undefined' && PTi18n?.date ? PTi18n.date(d, fmt) : d.toDateString();
  }

  // Liste für die Anzeige: Tagestrenner und Nachrichten mit Block-Infos.
  //   { type: 'day', key, label }
  //   { type: 'msg', key, m, mine, first, last, hidden, deleted }
  // hidden: von einer blockierten Person (wird eingeklappt angezeigt).
  function rows(messages, { me, isBlocked = () => false, now = new Date() } = {}) {
    const list = [...(messages || [])].sort(byTime);
    const out = [];
    let prevDay = null;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      const day = dayKey(m.created_at);
      if (day !== prevDay) {
        out.push({ type: 'day', key: `day-${day}`, label: dayLabel(m.created_at, now) });
        prevDay = day;
      }
      const prev = list[i - 1], next = list[i + 1];
      const sameRun = (a, b) => a && b && a.user_id === b.user_id && dayKey(a.created_at) === dayKey(b.created_at)
        && Math.abs(timeOf(b) - timeOf(a)) <= RUN_GAP_MS && !a.deleted_at === !b.deleted_at;
      out.push({
        type: 'msg', key: m.id, m,
        mine: m.user_id === me,
        first: !sameRun(prev, m),
        last: !sameRun(m, next),
        hidden: m.user_id !== me && !!isBlocked(m.user_id),
        deleted: !!m.deleted_at,
      });
    }
    return out;
  }

  // Ungelesene Nachrichten anderer seit readAt (lokal, für die offene Challenge).
  function unreadSince(messages, { me, readAt, isBlocked = () => false } = {}) {
    const since = readAt ? new Date(readAt).getTime() : 0;
    return (messages || []).filter((m) => m.user_id !== me && !m.deleted_at && !m.pending
      && timeOf(m) > since && !isBlocked(m.user_id)).length;
  }

  // Summe über die Challenges (Abzeichen in der Kopfzeile). Stummgeschaltete
  // zählen nicht mit, sie bekommen nur einen Punkt am Chat selbst.
  function unreadTotal(overview, ids = null) {
    const allowed = ids ? new Set(ids) : null;
    return (overview || [])
      .filter((o) => (!allowed || allowed.has(o.competition_id)) && !o.muted)
      .reduce((n, o) => n + (Number(o.unread) || 0), 0);
  }

  // Welchen Chat öffnet der Knopf? Die aktuelle Challenge, außer bei „Alle“:
  // dann die mit der neuesten ungelesenen Nachricht, sonst die Haupt-Challenge,
  // sonst die mit der neuesten Nachricht überhaupt.
  function pickCompetition({ overview = [], ids = [], current = null, mainId = null, scopeAll = false } = {}) {
    const ok = new Set(ids);
    if (!scopeAll && current && ok.has(current)) return current;
    const rowsOk = (overview || []).filter((o) => ok.has(o.competition_id));
    const latest = (list) => [...list].sort((a, b) => String(b.last_at || '').localeCompare(String(a.last_at || '')))[0]?.competition_id;
    return latest(rowsOk.filter((o) => o.unread > 0 && !o.muted))
      || (mainId && ok.has(mainId) ? mainId : null)
      || latest(rowsOk.filter((o) => o.last_at))
      || (current && ok.has(current) ? current : ids[0] || null);
  }

  // Fehler des Servers in einen Satz für die Person übersetzen.
  function errorText(err) {
    const msg = String(err?.message || err || '');
    if (/rate_limited/.test(msg)) return tr('Kurz durchatmen: Du schreibst gerade sehr schnell. Gleich geht’s weiter.');
    if (/message_too_long/.test(msg)) return tr('Die Nachricht ist zu lang (höchstens 1000 Zeichen).');
    if (/empty_message/.test(msg)) return tr('Schreib erst etwas.');
    if (/forbidden|row-level security/.test(msg)) return tr('Du bist nicht mehr in dieser Challenge.');
    if (err?.code === 'offline' || /Failed to fetch|NetworkError|offline/i.test(msg)) return tr('Keine Verbindung. Die Nachricht wurde nicht gesendet.');
    return tr('Nachricht konnte nicht gesendet werden.');
  }

  // Fehlt die Tabelle (Migration noch nicht eingespielt)? Dann blendet die App den Chat aus.
  function isMissing(err) {
    const msg = String(err?.message || err || '');
    return err?.code === '42P01' || err?.code === 'PGRST202' || err?.code === 'PGRST205'
      || /chat_messages|chat_overview|chat_reads/.test(msg) && /does not exist|not find|schema cache/.test(msg);
  }

  window.PTChat = { MAX_LEN, RUN_GAP_MS, PAGE, clean, check, merge, dayKey, dayLabel, rows, unreadSince, unreadTotal, pickCompetition, errorText, isMissing };
})();
