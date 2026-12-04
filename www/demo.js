// Benny & Joni — lokaler Demo-Modus
//
// Aktiv nur mit `?demo` in der URL (bleibt dann für diesen Browser gemerkt) oder
// über obSetDemo(true). Nur zum Testen; in der App gibt es keinen Einstieg.
//   ?demo=reset  Beispieldaten neu erzeugen
//   ?demo=new    Demo abgemeldet starten (Onboarding als neue Person durchspielen)
//   ?demo=off    zurück auf Supabase
// Ersetzt PTData.init durch eine In-Memory-API mit denselben Methoden wie data.js.
// Es gibt keinen Netzwerkzugriff; alles liegt in localStorage (`pt_demo_db_v1`).
// Ohne Netz (navigator.onLine === false) scheitern Aufrufe wie bei Supabase.
//
// Zum Testen: localStorage.pt_demo_confirm = '1' → Registrieren verlangt die
// Mail-Bestätigung; localStorage.pt_demo_offline = '1' → alle Aufrufe scheitern
// wie ohne Netz; PTDemo.shiftWeek() spult eine Woche vor.

(function () {
  // Onboarding-Stände (pt:onboarding:<id>) gehören zu Demo-Personen, die es nach
  // einem Zurücksetzen nicht mehr gibt.
  function clearDemoState() {
    for (const k of Object.keys(localStorage)) if (k.startsWith('pt:onboarding:u-')) localStorage.removeItem(k);
  }
  const params = new URLSearchParams(location.search);
  const flag = params.get('demo');
  try {
    if (flag === 'off') { localStorage.removeItem('pt_demo'); localStorage.removeItem('pt_demo_user'); }
    else if (flag !== null) localStorage.setItem('pt_demo', '1');
    if (flag === 'reset') { localStorage.removeItem('pt_demo_db_v1'); localStorage.removeItem('pt_demo_user'); clearDemoState(); }
    if (flag === 'new') { sessionStorage.setItem('pt_demo_signed_out', '1'); localStorage.removeItem('pt_demo_user'); }
    if (flag !== null) {
      // Einmalige Schalter nicht beim Neuladen wiederholen; ?join= & Co. bleiben.
      params.delete('demo');
      const q = params.toString();
      history.replaceState(null, '', location.pathname + (q ? `?${q}` : '') + location.hash);
    }
    if (localStorage.getItem('pt_demo') !== '1') return;
  } catch (e) { return; }

  const { mondayOf, isoDate, addDays, computePenalties, participantsFor, annotateWorkouts, friendlyError, appError, localizeCategory } = window.PTData;
  const DB_KEY = 'pt_demo_db_v1';
  const USER_KEY = 'pt_demo_user';
  const ME = 'u-benny';
  const SEED_IDS = ['u-benny', 'u-jonas', 'u-lea', 'u-max', 'u-sara', 'u-tim'];
  const COLORS = ['#2B8A9A', '#E8914A', '#D9667A', '#4A86D9', '#7FA34A', '#9A5BB0'];
  // 3: Monatsrangliste (Welt-Leute, Freies Training, Monatsergebnisse, log_id)
  // 4: Zeit-Übung „Bibellesen“ (Minuten) in zwei Challenges
  // 5: Wochenwertung (weekly_results, ranking_week_closures)
  // 6: neutrale Namen aus dem Launch-Branch (20-Min-AMRAP, Side Project)
  const DB_VERSION = 6;
  // Neutrale Namen statt Marken und Personen (catType bleibt 'tom_holland').
  // i18n-ignore: Datenbank-Namen (Kategorie, Projekt-Tag)
  const TH_NAME = '20-Min-AMRAP';
  const PROJECT_NAME = 'Side Project'; // i18n-ignore: Datenbank-Name

  // ── Seed ───────────────────────────────────────────────────────────
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function seed() {
    const r = rng(42);
    const rint = (a, b) => a + Math.floor(r() * (b - a + 1));
    const now = new Date();
    const monday = isoDate(mondayOf(now));
    let n = 0;
    const id = (p) => `${p}-${++n}`;

    // Rangliste: Benny wird beim ersten Öffnen gefragt (null), Sara hat abgelehnt.
    // Die „Welt“-Leute trainieren nur im Freien Training und füllen die Liste.
    // i18n-ignore: Namen
    const WORLD = ['Mia', 'Paul', 'Emma', 'Noah', 'Hannah', 'Elias', 'Lina', 'Finn', 'Clara', 'Luis', 'Ida', 'Ben'];
    const profiles = [
      ['u-benny', 'Benny', 'uploads/benny.jpg', COLORS[0], null], // i18n-ignore: Namen
      ['u-jonas', 'Jonas', 'uploads/jonas.jpg', COLORS[1], true], // i18n-ignore: Namen
      ['u-lea', 'Lea', null, COLORS[2], true], // i18n-ignore: Namen
      ['u-max', 'Max', null, COLORS[3], true], // i18n-ignore: Namen
      ['u-sara', 'Sara', null, COLORS[4], false], // i18n-ignore: Namen
      ['u-tim', 'Tim', null, COLORS[5], true], // i18n-ignore: Namen
      ...WORLD.map((name, i) => [`u-w${i + 1}`, name, null, COLORS[i % COLORS.length], true]),
    ].map(([pid, name, avatar, color, optIn]) => ({
      id: pid, display_name: name, avatar_url: avatar, color, ranking_opt_in: optIn,
      main_competition_id: pid === ME ? 'c-bj' : null, created_at: addDays(monday, -60) + 'T08:00:00Z',
      onboarding: {},
    }));

    // Standard-Übungen wie in der Datenbank (deutsche Namen und Regeln); übersetzt
    // wird beim Laden über PTData.localizeCategory. Gewertet wie nach der
    // Migration monthly_ranking: [metric, max_per_day, rule].
    const cat = (cid, name, emoji, kind = 'sports', type = 'standard', rank = null) =>
      ({ id: cid, name, emoji, kind, challenge_type: type, competition_id: null, created_at: '2026-01-01T00:00:00Z',
         ranked: !!rank, metric: rank?.[0] || null, max_per_day: rank?.[1] || null, rule: rank?.[2] || null });
    // Datenbank-Namen und -Regeln (je Zeile i18n-ignore)
    const categories = [
      cat('cat-push', 'Liegestütze', '🤜', 'sports', 'standard', ['volume', 1000, 'Brust fast am Boden, oben Arme ganz gestreckt.']), // i18n-ignore
      cat('cat-pull', 'Klimmzüge', '🆙', 'sports', 'standard', ['volume', 400, 'Aus dem toten Hang, Kinn über die Stange.']), // i18n-ignore
      cat('cat-dips', 'Dips', '🔽', 'sports', 'standard', ['volume', 600, 'Oberarme mindestens parallel zum Boden, oben ganz gestreckt.']), // i18n-ignore
      cat('cat-legs', 'Leg Raises', '🦵', 'sports', 'standard', ['volume', 600, 'Gestreckte Beine bis mindestens 90 Grad anheben.']), // i18n-ignore
      cat('cat-hspu', 'HSPU', '🤸', 'sports', 'standard', ['volume', 300, 'Kopf berührt Boden oder Matte, oben ganz gestreckt.']), // i18n-ignore
      cat('cat-sit', 'Sit-ups', '🧘', 'sports', 'standard', ['volume', 1000, 'Schultern ganz ab, Brust bis zu den Knien.']), // i18n-ignore
      cat('cat-squat', 'Kniebeugen', '🍑', 'sports', 'standard', ['volume', 1000, 'Hüfte mindestens auf Kniehöhe, oben ganz aufrichten.']), // i18n-ignore
      cat('cat-th', TH_NAME, '🦸', 'sports', 'tom_holland', ['best', 40, 'Volle Runden in 20 Minuten: 5 Klimmzüge, 10 Liegestütze, 15 Kniebeugen.']), // i18n-ignore
      cat('cat-bsu', 'Bring Sally Up', '🌸', 'sports', 'bring_sally_up', ['best', 204, 'Zeit bis zum ersten Absetzen, 3:24 ist das Maximum.']), // i18n-ignore
      cat('cat-vibe', 'Vibe Coding', '💻', 'work'), // i18n-ignore: Übungsname
      // Eigene Zeit-Übung, in zwei Challenges gleich benannt (zählt für beide)
      { ...cat('cat-bible-bj', 'Bibellesen', '📖', 'time'), competition_id: 'c-bj' }, // i18n-ignore: Übungsname
      { ...cat('cat-bible-ffa', 'Bibellesen', '📖', 'time'), competition_id: 'c-ffa' }, // i18n-ignore: Übungsname
    ];
    // Der übrige Übungskatalog (Migration exercise_catalog), ohne Sätze
    for (const e of window.PTExercises?.LIST || []) {
      if (e.group === 'workout' || categories.some(c => c.name === e.name)) continue;
      categories.push(cat(`cat-x-${categories.length}`, e.name, e.emoji, 'sports', 'standard', ['volume', 1000, null]));
    }

    const startOf = (weeksBack) => addDays(monday, -7 * weeksBack);
    const comp = (cid, name, emoji, mode, code, mods, weeksBack, owner) => ({
      id: cid, name, emoji, mode, invite_code: code,
      rotation_enabled: !!mods.rotation, penalties_enabled: !!mods.penalties, work_enabled: false,
      start_date: startOf(weeksBack), end_date: null, archived_at: null,
      created_by: owner, created_at: startOf(weeksBack) + 'T08:00:00Z',
    });
    const competitions = [
      comp('c-bj', 'Benny vs Jonas', '💪', '1v1', 'BJ4K7X', { rotation: 1, penalties: 1, work: 1 }, 6, 'u-benny'), // i18n-ignore: Namen
      comp('c-team', tr('Büro-Duell'), '🏢', '2v2', 'TEAM42', {}, 3, 'u-lea'),
      comp('c-ffa', tr('Freundeskreis'), '🔥', 'ffa', 'FFA777', { penalties: 1 }, 3, 'u-benny'),
      comp('c-run', tr('Laufgruppe'), '🏃', 'ffa', 'RUN555', {}, 2, 'u-tim'),
    ];
    const mem = (cid, uid, role, team, weeksBack) =>
      ({ competition_id: cid, user_id: uid, role, team, joined_at: startOf(weeksBack) + 'T08:00:00Z', left_at: null });
    const members = [
      mem('c-bj', 'u-benny', 'owner', null, 6), mem('c-bj', 'u-jonas', 'member', null, 6),
      mem('c-team', 'u-lea', 'owner', 'A', 3), mem('c-team', 'u-benny', 'member', 'A', 3),
      mem('c-team', 'u-max', 'member', 'B', 3), mem('c-team', 'u-sara', 'member', 'B', 3),
      mem('c-ffa', 'u-benny', 'owner', null, 3), mem('c-ffa', 'u-jonas', 'member', null, 3),
      mem('c-ffa', 'u-lea', 'member', null, 3), mem('c-ffa', 'u-tim', 'member', null, 3),
      mem('c-ffa', 'u-sara', 'member', null, 2),
      mem('c-run', 'u-tim', 'owner', null, 2), mem('c-run', 'u-max', 'member', null, 2),
    ];

    const plans = {
      'c-bj': [['cat-push', 280], ['cat-pull', 60], ['cat-dips', 60], ['cat-legs', 80], ['cat-hspu', 40], ['cat-th', 1], ['cat-bsu', 1], ['cat-bible-bj', 240]],
      'c-team': [['cat-push', 400], ['cat-sit', 300], ['cat-pull', 120]],
      'c-ffa': [['cat-push', 500], ['cat-dips', 250], ['cat-legs', 300], ['cat-th', 1], ['cat-bible-ffa', 600]],
      'c-run': [['cat-sit', 200]],
    };
    const weekly_challenges = [], sets = [], reactions = [];
    const nowMs = now.getTime();
    for (const c of competitions) {
      const ms = members.filter(m => m.competition_id === c.id);
      const weeks = Math.round((new Date(monday) - new Date(c.start_date)) / (7 * 86400000));
      for (let w = weeks; w >= 0; w--) {
        const ws = startOf(w);
        plans[c.id].forEach(([catId, target], i) => {
          const chId = id('ch');
          const chooser = ms[(w + i) % ms.length].user_id;
          weekly_challenges.push({
            id: chId, competition_id: c.id, week_start: ws, category_id: catId, target_reps: target,
            chosen_by_user: chooser, chosen_by: chooser, created_at: ws + 'T07:00:00Z',
          });
          const share = Math.ceil(target / ms.length);
          const { challenge_type: type, kind } = categories.find(x => x.id === catId);
          for (const m of ms) {
            const drive = 0.55 + r() * 0.7; // wie fleißig diese Person diese Woche ist
            if (kind === 'time') {
              for (let day = 0; day < 7; day++) {
                if (r() < 0.35) continue;
                const t = new Date(ws + 'T00:00:00'); t.setDate(t.getDate() + day); t.setHours(rint(6, 22), rint(0, 59));
                if (t.getTime() < nowMs) sets.push({ id: id('s'), challenge_id: chId, competition_id: c.id, user_id: m.user_id, log_id: id('log'),
                  reps: null, duration_minutes: Math.max(5, Math.round((share * drive) / 5 / 5) * 5), note: null, created_at: t.toISOString() });
              }
              continue;
            }
            if (type !== 'standard') {
              if (r() < 0.8) {
                const day = rint(0, 6);
                const t = new Date(ws + 'T00:00:00'); t.setDate(t.getDate() + day); t.setHours(rint(7, 20), rint(0, 59));
                if (t.getTime() < nowMs) sets.push({ id: id('s'), challenge_id: chId, competition_id: c.id, user_id: m.user_id, log_id: id('log'),
                  reps: type === 'tom_holland' ? rint(7, 12) : rint(140, 204), duration_minutes: null, note: null, created_at: t.toISOString() });
              }
              continue;
            }
            let left = Math.round(share * drive);
            for (let day = 0; day < 7 && left > 0; day++) {
              const perDay = Math.max(1, Math.round((share * drive) / 6));
              const count = r() < 0.25 ? 0 : rint(1, 3);
              for (let k = 0; k < count && left > 0; k++) {
                const reps = Math.min(left, Math.max(5, Math.round(perDay / count * (0.7 + r() * 0.6))));
                const t = new Date(ws + 'T00:00:00'); t.setDate(t.getDate() + day); t.setHours(rint(7, 21), rint(0, 59));
                if (t.getTime() >= nowMs) continue;
                left -= reps;
                sets.push({ id: id('s'), challenge_id: chId, competition_id: c.id, user_id: m.user_id, log_id: id('log'),
                  reps, duration_minutes: null, note: null, created_at: t.toISOString() });
              }
            }
          }
        });
      }
    }
    // Work-Tracking im Haupt-Duell, aktuelle Woche
    const vibe = id('ch');
    weekly_challenges.push({ id: vibe, competition_id: 'c-bj', week_start: monday, category_id: 'cat-vibe', target_reps: 600,
      chosen_by_user: ME, chosen_by: ME, created_at: monday + 'T07:00:00Z' });
    for (const u of ['u-benny', 'u-jonas']) for (let d = 0; d < 3; d++) {
      const t = new Date(monday + 'T00:00:00'); t.setDate(t.getDate() + d); t.setHours(19, 30);
      if (t.getTime() < nowMs) sets.push({ id: id('s'), challenge_id: vibe, competition_id: 'c-bj', user_id: u, log_id: id('log'),
        reps: null, duration_minutes: rint(40, 120), note: null, created_at: t.toISOString(), project_tag_id: 'pt-1', tool_tag_id: 'tt-1' });
    }
    // Freies Training der Welt-Leute: je eine Solo-Challenge, ein paar Übungen pro Woche
    const worldCats = ['cat-push', 'cat-pull', 'cat-dips', 'cat-sit', 'cat-squat', 'cat-legs', 'cat-hspu'];
    WORLD.forEach((_, i) => {
      const uidW = `u-w${i + 1}`, cidW = `c-solo-${uidW}`;
      const level = 0.4 + r() * 1.5;
      competitions.push({ id: cidW, name: 'Freies Training', emoji: '🏋️', mode: 'solo', invite_code: `SOLO-${uidW}`, // i18n-ignore: Datenbank-Name
        rotation_enabled: false, penalties_enabled: false, work_enabled: false, start_date: startOf(7), end_date: null,
        archived_at: null, created_by: uidW, created_at: startOf(7) + 'T08:00:00Z' });
      members.push({ competition_id: cidW, user_id: uidW, role: 'owner', team: null, joined_at: startOf(7) + 'T08:00:00Z', left_at: null });
      const mineCats = worldCats.filter(() => r() < 0.6);
      for (let w = 7; w >= 0; w--) {
        const ws = startOf(w);
        for (const catId of [...mineCats, ...(r() < 0.5 ? ['cat-th'] : []), ...(r() < 0.4 ? ['cat-bsu'] : [])]) {
          const chId = id('ch');
          weekly_challenges.push({ id: chId, competition_id: cidW, week_start: ws, category_id: catId, target_reps: 1,
            chosen_by_user: uidW, chosen_by: uidW, created_at: ws + 'T07:00:00Z' });
          const type = categories.find(x => x.id === catId).challenge_type;
          for (let day = 0; day < 7; day++) {
            if (r() < (type === 'standard' ? 0.45 : 0.85)) continue;
            const t = new Date(ws + 'T00:00:00'); t.setDate(t.getDate() + day); t.setHours(rint(6, 21), rint(0, 59));
            if (t.getTime() >= nowMs) continue;
            const base = catId === 'cat-pull' || catId === 'cat-hspu' ? 25 : catId === 'cat-dips' || catId === 'cat-legs' ? 40 : 70;
            const reps = type === 'tom_holland' ? rint(6, 14) : type === 'bring_sally_up' ? rint(120, 204) : Math.max(5, Math.round(base * level * (0.6 + r())));
            sets.push({ id: id('s'), challenge_id: chId, competition_id: cidW, user_id: uidW, log_id: id('log'),
              reps, duration_minutes: null, note: null, created_at: t.toISOString() });
          }
        }
      }
    });

    // Abgeschlossene Monate: Wertung startet vor sechs Monaten, Ergebnisse
    // vergangener Monate sind ausgedacht (die Beispielsätze reichen nur ~8 Wochen zurück).
    const thisMonth = PTRanking.monthOf(now);
    const ranking_settings = { id: 1, start_month: PTRanking.addMonths(thisMonth, -6) };
    const monthly_results = [], month_closures = [];
    const rankedIds = categories.filter(c => c.ranked).map(c => c.id);
    const optedIn = profiles.filter(p => p.ranking_opt_in).map(p => p.id);
    for (let k = 6; k >= 1; k--) {
      const month = PTRanking.addMonths(thisMonth, -k);
      month_closures.push({ month, closed_at: PTRanking.closeDeadline(month).toISOString() });
      for (const catId of rankedIds) {
        const field = [...optedIn, ...(k <= 5 ? [ME] : [])].filter(() => r() < 0.7)
          .map(u => ({ category_id: catId, user_id: u, value: catId === 'cat-bsu' ? rint(130, 204) : catId === 'cat-th' ? rint(6, 15) : rint(80, 2400) }));
        for (const b of PTRanking.board(field)) monthly_results.push({ month, ...b });
      }
    }
    // Wochenwertung: abgeschlossene Wochen ab der ersten gewerteten. Für die
    // letzten Wochen aus den Beispielsätzen gerechnet, davor ausgedacht.
    const weekly_results = [], ranking_week_closures = [];
    const chCat = Object.fromEntries(weekly_challenges.map(w => [w.id, w.category_id]));
    const ranked = sets.map(x => ({ ...x, category_id: chCat[x.challenge_id] }));
    const dataFrom = PTRanking.weekOf(new Date(addDays(monday, -7 * 8) + 'T00:00:00'));
    for (let w = PTRanking.startWeek(ranking_settings.start_month); PTRanking.weekCloseDeadline(w) <= now; w = PTRanking.addWeeks(w, 1)) {
      ranking_week_closures.push({ week: w, closed_at: PTRanking.weekCloseDeadline(w).toISOString() });
      const values = w >= dataFrom
        ? PTRanking.weekValues({ sets: ranked, categories, week: w })
        : rankedIds.flatMap(catId => [...optedIn, ME].filter(() => r() < 0.6)
          .map(u => ({ category_id: catId, user_id: u, value: catId === 'cat-bsu' ? rint(130, 204) : catId === 'cat-th' ? rint(6, 15) : rint(20, 600) })));
      const counted = values.filter(v => v.user_id !== 'u-sara' && (v.user_id !== ME || w >= dataFrom || r() < 0.8));
      for (const b of PTRanking.board(counted, v => profiles.find(p => p.id === v.user_id)?.ranking_opt_in !== false)) {
        weekly_results.push({ week: w, ...b });
      }
    }
    const ranking_reports = [{ id: id('rr'), reporter: 'u-jonas', user_id: 'u-w3', reason: 'values', category_id: 'cat-push',
      month: thisMonth, resolution: null, resolved_by: null, resolved_at: null, created_at: now.toISOString() }];

    // Reaktionen auf die letzten Sätze
    const recent = [...sets].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 40);
    for (const s of recent) {
      if (r() < 0.35) {
        const others = members.filter(m => m.competition_id === s.competition_id && m.user_id !== s.user_id);
        const who = others[rint(0, others.length - 1)];
        if (who) reactions.push({ id: id('r'), set_id: s.id, user_id: who.user_id, emoji: ['🔥', '💪', '👏'][rint(0, 2)] });
      }
    }

    const penalty_config = competitions.map(c => ({
      competition_id: c.id, enabled: c.penalties_enabled, amount_cents: 500, rule_mode: 'per_week_aggregate',
    }));
    // Strafen: vergangene Wochen bis auf die letzte abschließen (so gibt es einen offenen Abschluss).
    const week_closures = [], penalties = [];
    for (const c of competitions.filter(x => x.penalties_enabled)) {
      const cfg = penalty_config.find(p => p.competition_id === c.id);
      const ms = members.filter(m => m.competition_id === c.id);
      const weeks = [...new Set(weekly_challenges.filter(x => x.competition_id === c.id && x.week_start < monday).map(x => x.week_start))].sort();
      for (const ws of weeks.slice(0, -1)) {
        week_closures.push({ competition_id: c.id, week_start: ws, closed_by_user: ME, created_at: addDays(ws, 7) + 'T09:00:00Z' });
        const chs = weekly_challenges.filter(x => x.competition_id === c.id && x.week_start === ws);
        const ss = sets.filter(x => chs.some(ch => ch.id === x.challenge_id)).map(x => ({ ...x, athlete: x.user_id }));
        annotateWorkouts(ss, chs, categories);
        const parts = participantsFor(ms, ws);
        for (const m of parts) for (const p of computePenalties(chs, ss, m.user_id, cfg, parts.length)) {
          penalties.push({ id: id('p'), competition_id: c.id, week_start: ws, user_id: p.athlete, challenge_id: p.challenge_id,
            amount_cents: p.amount_cents, rule_mode: p.rule_mode, paid: false, paid_at: null, paid_by_user: null, note: null,
            created_at: addDays(ws, 7) + 'T09:00:00Z' });
        }
      }
    }
    const payouts = [{ id: id('po'), competition_id: 'c-bj', user_id: 'u-jonas', amount_cents: 500, note: tr('Bar beim Training'),
      paid_at: addDays(monday, -10) + 'T18:00:00Z' }];

    const rotation_config = competitions.map(c => ({ competition_id: c.id, enabled: c.rotation_enabled, start_date: c.start_date }));
    const plan_slots = [];
    plans['c-bj'].forEach(([catId, target], i) => {
      plan_slots.push({ id: id('ps'), competition_id: 'c-bj', week_index: 0, category_id: catId, start_target: target, bonus_max: 0, position: i });
      plan_slots.push({ id: id('ps'), competition_id: 'c-bj', week_index: 1, category_id: catId, start_target: Math.round(target * 1.1), bonus_max: Math.round(target * 0.2), position: i });
    });

    return {
      profiles, categories, competitions, members, weekly_challenges, sets, reactions,
      penalty_config, penalties, week_closures, payouts, rotation_config, plan_slots,
      project_tags: [{ id: 'pt-1', competition_id: 'c-bj', name: PROJECT_NAME, emoji: '📁', created_at: monday }],
      tool_tags: [{ id: 'tt-1', competition_id: 'c-bj', name: 'Claude Code', emoji: '🤖', created_at: monday }], // i18n-ignore: Tool-Name
      ranking_settings, monthly_results, month_closures, ranking_reports, weekly_results, ranking_week_closures,
      user_blocks: [], ranking_admins: [ME],
      accounts: [{ email: 'benny@demo.local', user_id: ME }],
      v: DB_VERSION,
      seq: n,
    };
  }

  // Ältere Demo-Daten ergänzen statt verwerfen (v1 → v2: Konten, Onboarding-Spalte,
  // Seed-Profile älter als 14 Tage, damit Benny nicht als „neu“ gilt).
  // v4 vereint Ranglisten-Daten (v3) und die neutralen Namen für Übung und Tag.
  function upgrade(d) {
    if ((d.v || 1) >= DB_VERSION) return d;
    if ((d.v || 1) < DB_VERSION || !d.ranking_settings || !Array.isArray(d.monthly_results)) return seed();
    d.accounts = d.accounts || [{ email: 'benny@demo.local', user_id: ME }];
    const old = addDays(isoDate(mondayOf(new Date())), -60) + 'T08:00:00Z';
    for (const p of d.profiles) {
      if (!p.onboarding) p.onboarding = {};
      if (SEED_IDS.includes(p.id)) p.created_at = old;
    }
    const th = (d.categories || []).find(c => c.id === 'cat-th' && c.name === 'Tom Holland');
    if (th) th.name = TH_NAME;
    const tag = (d.project_tags || []).find(t => t.id === 'pt-1' && t.name === 'Terminator');
    if (tag) tag.name = PROJECT_NAME;
    d.v = DB_VERSION;
    return d;
  }

  function seedWeights() {
    const r = rng(7);
    const today = isoDate(new Date());
    const out = [];
    for (const [uid, start, slope] of [['u-benny', 84.6, -0.07], ['u-jonas', 79.2, -0.03]]) {
      for (let k = 42; k >= 1; k--) {
        if (r() < 0.12) continue; // vergessen
        const day = addDays(today, -k);
        const kg = Math.round((start + slope * (42 - k) + (r() - 0.5) * 0.8) * 10) / 10;
        out.push({ user_id: uid, day, kg, created_at: day + 'T06:4' + Math.floor(r() * 10) + ':00Z', updated_at: day + 'T06:45:00Z' });
      }
    }
    // Jonas hat heute schon, Benny noch nicht
    out.push({ user_id: 'u-jonas', day: today, kg: 77.9, created_at: today + 'T06:30:00Z', updated_at: today + 'T06:30:00Z' });
    return out;
  }

  // ── Store ──────────────────────────────────────────────────────────
  let db;
  try { db = JSON.parse(localStorage.getItem(DB_KEY) || 'null'); } catch (e) { db = null; }
  db = db ? upgrade(db) : seed();
  for (const p of db.profiles) if (typeof p.kick_enabled !== 'boolean') p.kick_enabled = true;
  for (const competition of db.competitions) {
    competition.work_enabled = false;
    if (typeof competition.weight_enabled !== 'boolean') competition.weight_enabled = false;
  }
  // Gewicht (Migration weight_and_pause): Modul in „Benny vs Jonas“, morgens
  // gewogen über die letzten sechs Wochen, mit Lücken wie im echten Leben.
  if (!Array.isArray(db.body_weights)) {
    db.body_weights = seedWeights();
    const bj = db.competitions.find(c => c.id === 'c-bj');
    if (bj) bj.weight_enabled = true;
  }
  // Chat (Migration challenge_chat): im Freundeskreis wird die nächste Woche
  // geplant, zwei Nachrichten sind noch ungelesen; im Duell eine kurze Absprache.
  if (!Array.isArray(db.chat_messages)) {
    const at = (daysBack, hh, mm) => { const d = new Date(); d.setDate(d.getDate() - daysBack); d.setHours(hh, mm, 0, 0); return d.toISOString(); };
    const today = new Date();
    const early = today.getHours() < 9; // morgens früh: die „heutigen“ Nachrichten liegen sonst in der Zukunft
    const msg = (cid, user, body, when) => ({ id: newSeedId('msg'), competition_id: cid, user_id: user, body, created_at: when, deleted_at: null, deleted_by: null });
    let k = 0;
    function newSeedId(p) { return `${p}-seed-${++k}`; }
    db.chat_messages = [
      msg('c-bj', 'u-jonas', tr('Morgen 7 Uhr laufen?'), at(2, 20, 14)),
      msg('c-bj', 'u-benny', tr('Bin da. Wer zu spät kommt, macht 20 Burpees.'), at(2, 20, 21)),
      msg('c-ffa', 'u-lea', tr('Welche Übungen nehmen wir nächste Woche?'), at(1, 18, 12)),
      msg('c-ffa', 'u-tim', tr('Ich wäre für Klimmzüge und Kniebeugen 💪'), at(1, 18, 20)),
      msg('c-ffa', 'u-benny', tr('Klimmzüge ja! Und Dips, die hatten wir lange nicht.'), at(1, 18, 31)),
      msg('c-ffa', 'u-lea', tr('Deal: Klimmzüge, Kniebeugen, Dips. Ich trag’s Sonntag ein.'), early ? at(1, 21, 5) : at(0, 7, 45)),
      msg('c-ffa', 'u-sara', tr('Bin dabei! 🔥'), early ? at(1, 21, 9) : at(0, 8, 2)),
    ];
    db.chat_reads = [
      { competition_id: 'c-bj', user_id: 'u-benny', read_at: at(2, 20, 30), muted: false },
      { competition_id: 'c-ffa', user_id: 'u-benny', read_at: at(1, 18, 32), muted: false },
    ];
  }
  if (!Array.isArray(db.chat_reads)) db.chat_reads = [];
  // Nach „Konto löschen“ nichts mehr zurückschreiben (Timer laufen bis zum Neuladen).
  let wiped = false;
  const save = () => { if (wiped) return; try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) {} };
  save();
  const newId = (p) => `${p}-${++db.seq}`;
  const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
  const offline = () => (typeof navigator !== 'undefined' && navigator.onLine === false)
    || (() => { try { return localStorage.getItem('pt_demo_offline') === '1'; } catch (e) { return false; } })();
  // Wie ein Netzaufruf: kurz warten, ohne Netz mit demselben Fehler wie Supabase scheitern.
  const later = (v) => new Promise((res, rej) => setTimeout(() => (
    offline() ? rej(friendlyError(new TypeError('Failed to fetch'))) : res(clone(v)) // i18n-ignore: Netzfehler-Text des Browsers
  ), 60));
  const local = (v) => Promise.resolve(clone(v));
  const fail = (message, code) => friendlyError(Object.assign(new Error(message), code ? { code } : {}));
  const profileOf = (uid) => { const p = db.profiles.find(x => x.id === uid); return p && { id: p.id, display_name: p.display_name, avatar_url: p.avatar_url, color: p.color }; };
  const withAthlete = (row) => (row && 'user_id' in row ? { ...row, athlete: row.user_id } : row);
  const normCh = (row) => ({ ...row, chosen_by: row.chosen_by_user });
  const capacity = (mode) => (mode === '1v1' ? 2 : mode === '2v2' ? 4 : 12);
  const code6 = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
  const activeMembers = (cid) => db.members.filter(m => m.competition_id === cid && !m.left_at);

  // Session: wer angemeldet ist, merkt sich pt_demo_user; Abmelden gilt pro Tab.
  const sessionFor = (userId) => {
    const acc = db.accounts.find(a => a.user_id === userId);
    return { user: { id: userId, email: acc?.email || null }, demo: true };
  };
  let session = null;
  try {
    const stored = localStorage.getItem(USER_KEY);
    const userId = stored && db.profiles.some(p => p.id === stored) ? stored : ME;
    if (sessionStorage.getItem('pt_demo_signed_out') !== '1') session = sessionFor(userId);
  } catch (e) { session = sessionFor(ME); }
  const authListeners = new Set();
  const setSession = (s, evt) => {
    session = s;
    try {
      if (s) { sessionStorage.removeItem('pt_demo_signed_out'); localStorage.setItem(USER_KEY, s.user.id); }
      else sessionStorage.setItem('pt_demo_signed_out', '1');
    } catch (e) {}
    authListeners.forEach(fn => fn(s, evt));
  };
  const me = () => session?.user?.id || ME;

  // Demo verlassen und die Startseite laden. pt:returning stammt aus der Demo-Session
  // und würde sonst „Willkommen zurück“ statt „Willkommen“ zeigen. `wipe`: wie ein
  // gelöschtes Konto – Demo-Daten und alle Gerätedaten der App (außer Erscheinungsbild
  // und Sprache) weg.
  function leaveDemo({ wipe = false } = {}) {
    try {
      if (wipe) {
        wiped = true;
        localStorage.removeItem(DB_KEY);
        clearDemoState();
        window.PTData.clearLocalData?.();
      }
      localStorage.removeItem('pt_demo');
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem('pt:returning');
      sessionStorage.removeItem('pt_demo_signed_out');
    } catch (e) {}
    location.replace(location.pathname);
  }

  const blobToDataUrl = (blob) => new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob);
  });

  function createDemoAPI() {
    const uid = () => { if (!session) throw new Error(tr('Bitte zuerst anmelden.')); return session.user.id; };
    const base = {
      mode: 'demo', client: null, mondayOf, isoDate,

      async getSession() { return local(session); },
      onAuthChange(fn) { authListeners.add(fn); return () => authListeners.delete(fn); },
      // Neue Adresse = neue Person mit leerem Profil; bekannte Adresse = Fehler wie bei Supabase.
      async signUp({ email, password, displayName } = {}) {
        await later(null);
        const mail = String(email || '').trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) throw fail('Unable to validate email address: invalid format', 'validation_failed');
        if (String(password || '').length < 6) throw fail('Password should be at least 6 characters.', 'weak_password');
        if (db.accounts.some(a => a.email === mail)) throw fail('User already registered', 'user_already_exists'); // i18n-ignore: Supabase-Fehlertext
        // Eindeutig über Zurücksetzen hinweg (seq beginnt dann neu).
        const userId = `u-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
        db.profiles.push({
          id: userId, display_name: (String(displayName || '').trim() || mail.split('@')[0]).slice(0, 30),
          avatar_url: null, color: COLORS[db.profiles.length % COLORS.length], main_competition_id: null,
          created_at: new Date().toISOString(), onboarding: {},
        });
        let needsConfirm = false;
        try { needsConfirm = localStorage.getItem('pt_demo_confirm') === '1'; } catch (e) {}
        db.accounts.push({ email: mail, user_id: userId });
        save();
        if (needsConfirm) return { session: null, user: { id: userId, email: mail }, needsConfirm: true };
        setSession(sessionFor(userId), 'SIGNED_IN');
        return { session: clone(session), user: clone(session.user), needsConfirm: false };
      },
      // Bekannte Adresse → diese Person (gilt auch als bestätigt); sonst Bennys Showcase.
      async signIn({ email } = {}) {
        await later(null);
        const acc = db.accounts.find(a => a.email === String(email || '').trim().toLowerCase());
        setSession(sessionFor(acc ? acc.user_id : ME), 'SIGNED_IN');
        return clone(session);
      },
      async signOut() { setSession(null, 'SIGNED_OUT'); },
      // Attrappe für „Konto löschen“: Demo zurücksetzen und beenden, Startseite laden.
      async deleteAccount() {
        await later(null);
        uid();
        session = null;
        leaveDemo({ wipe: true });
      },
      async resendSignup() { return later(null); },
      async requestPasswordReset() { return later(null); },
      // Wie Supabase (verifyOtp mit type 'recovery'): Der Code meldet die Person an.
      async resetPasswordWithCode({ email } = {}) {
        await later(null);
        const acc = db.accounts.find(a => a.email === String(email || '').trim().toLowerCase());
        setSession(sessionFor(acc ? acc.user_id : ME), 'SIGNED_IN');
      },

      async getMyProfile() { return later(db.profiles.find(p => p.id === uid())); },
      async updateProfile(patch) {
        await later(null);
        const p = db.profiles.find(x => x.id === uid()); Object.assign(p, patch); save(); emitAll(); return clone(p);
      },
      async setKickEnabled(on) { return base.updateProfile({ kick_enabled: !!on }); },
      async kickMember(competitionId, recipientId) {
        await later(null);
        const sender = uid();
        const competition = db.competitions.find(c => c.id === competitionId);
        const active = userId => db.members.some(m => m.competition_id === competitionId && m.user_id === userId && !m.left_at);
        if (sender === recipientId || !competition || competition.archived_at || !active(sender) || !active(recipientId)
          || db.user_blocks.some(b => (b.blocker === sender && b.blocked === recipientId) || (b.blocker === recipientId && b.blocked === sender))) {
          throw new Error(tr('Diese Person ist nicht mehr in deiner Challenge.'));
        }
        if (db.profiles.find(p => p.id === recipientId)?.kick_enabled === false) return { sent: false, reason: 'disabled' };
        // Die Demo simuliert die Zustellung lokal und verschickt keine Mitteilung.
        const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
        const kicks = db.teammate_kicks || (db.teammate_kicks = []);
        const today = kicks.filter(k => k.day === day && k.recipient_id === recipientId);
        if (today.some(k => k.sender_id === sender)) return { sent: false, reason: 'already_sent_today' };
        if (today.length >= 3) return { sent: false, reason: 'daily_limit' };
        kicks.push({ sender_id: sender, recipient_id: recipientId, day });
        save();
        return { sent: true, demo: true };
      },
      async saveOnboarding(state) { return base.updateProfile({ onboarding: state }); },
      // Data-URL statt blob:, damit das Bild ein Neuladen übersteht.
      async uploadAvatar(blob) { return base.updateProfile({ avatar_url: await blobToDataUrl(blob) }); },

      async listMyCompetitions({ includeSolo = false } = {}) {
        const mine = db.members.filter(m => m.user_id === uid() && !m.left_at);
        return later(mine.map(m => ({ ...db.competitions.find(c => c.id === m.competition_id), my_role: m.role, my_team: m.team, my_paused_at: m.paused_at || null }))
          .filter(c => c.id && (includeSolo || c.mode !== 'solo'))
          .sort((a, b) => (!!a.my_paused_at - !!b.my_paused_at) || String(a.created_at).localeCompare(String(b.created_at))));
      },
      async getMembers(cid) { return later(membersOf(cid)); },
      // Wie set_competition_paused: nur die eigene Mitgliedschaft, Haupt-Challenge weg.
      async setCompetitionPaused(cid, paused) {
        await later(null);
        const m = db.members.find(x => x.competition_id === cid && x.user_id === uid() && !x.left_at);
        if (!m) throw fail('forbidden');
        m.paused_at = paused ? (m.paused_at || new Date().toISOString()) : null;
        const p = db.profiles.find(x => x.id === uid());
        if (paused && p?.main_competition_id === cid) p.main_competition_id = null;
        save(); emitAll();
        return m.paused_at;
      },

      // Gewicht: sichtbar wie sees_weight_of (selbst oder gemeinsame laufende
      // Challenge mit Modul „Gewicht“).
      async listWeights(userIds, fromDay = null) {
        const ids = new Set(userIds || []);
        const sees = (other) => other === uid() || db.members.some(a => a.user_id === uid() && !a.left_at
          && db.competitions.some(c => c.id === a.competition_id && c.weight_enabled && !c.archived_at && c.mode !== 'solo')
          && db.members.some(b => b.competition_id === a.competition_id && b.user_id === other && !b.left_at));
        return later((db.body_weights || [])
          .filter(w => ids.has(w.user_id) && (!fromDay || w.day >= fromDay) && sees(w.user_id))
          .sort((a, b) => a.day.localeCompare(b.day) || a.user_id.localeCompare(b.user_id))
          .map(w => ({ ...w, athlete: w.user_id })));
      },
      async saveWeight({ day, kg }) {
        await later(null);
        const value = Math.round(Number(kg) * 10) / 10;
        if (!day || !(value >= 20 && value <= 400)) throw new Error(tr('Bitte ein Gewicht zwischen 20 und 400 kg eingeben.'));
        db.body_weights = db.body_weights || [];
        const now = new Date().toISOString();
        let row = db.body_weights.find(w => w.user_id === uid() && w.day === day);
        if (row) Object.assign(row, { kg: value, updated_at: now });
        else { row = { user_id: uid(), day, kg: value, created_at: now, updated_at: now }; db.body_weights.push(row); }
        save(); weightListeners.forEach(fn => setTimeout(fn, 0));
        return clone({ ...row, athlete: row.user_id });
      },
      async deleteWeight(day) {
        await later(null);
        db.body_weights = (db.body_weights || []).filter(w => !(w.user_id === uid() && w.day === day));
        save(); weightListeners.forEach(fn => setTimeout(fn, 0));
      },
      async deleteAllWeights() {
        await later(null);
        db.body_weights = (db.body_weights || []).filter(w => w.user_id !== uid());
        save(); weightListeners.forEach(fn => setTimeout(fn, 0));
      },
      onWeightsChange(userIds, fn) {
        weightListeners.add(fn);
        return () => weightListeners.delete(fn);
      },

      // Chat wie Migration challenge_chat: nur aktive Mitglieder, erst ab Beitritt.
      async chatOverview() {
        const me = uid();
        return later(db.members.filter(m => m.user_id === me && !m.left_at).flatMap(m => {
          const c = db.competitions.find(x => x.id === m.competition_id);
          if (!c || c.archived_at || c.mode === 'solo') return [];
          const r = db.chat_reads.find(x => x.competition_id === c.id && x.user_id === me);
          const since = r?.read_at || m.joined_at;
          const visible = db.chat_messages.filter(x => x.competition_id === c.id && x.created_at >= m.joined_at);
          const blocked = (u) => db.user_blocks.some(b => b.blocker === me && b.blocked === u);
          return [{
            competition_id: c.id,
            unread: visible.filter(x => x.user_id !== me && !x.deleted_at && x.created_at > since && !blocked(x.user_id)).length,
            last_at: visible.map(x => x.created_at).sort().pop() || null,
            read_at: r?.read_at || null,
            muted: !!r?.muted,
          }];
        }));
      },
      async listChat(cid, { before = null, limit = 50 } = {}) {
        const m = chatMember(cid, uid());
        if (!m) return later([]);
        const rows = db.chat_messages
          .filter(x => x.competition_id === cid && x.created_at >= m.joined_at && (!before || x.created_at < before))
          .sort((a, b) => a.created_at.localeCompare(b.created_at));
        return later(rows.slice(-limit));
      },
      async sendChat(cid, body) {
        await later(null);
        const me = uid();
        const text = String(body ?? '').trim();
        if (!text) throw new Error('empty_message');
        if (text.length > 1000) throw new Error('message_too_long');
        const c = db.competitions.find(x => x.id === cid);
        if (!chatMember(cid, me) || !c || c.archived_at || c.mode === 'solo') throw new Error('forbidden');
        const minuteAgo = new Date(Date.now() - 60000).toISOString();
        if (db.chat_messages.filter(x => x.user_id === me && x.created_at > minuteAgo).length >= 20) throw new Error('rate_limited');
        const row = { id: newId('msg'), competition_id: cid, user_id: me, body: text, created_at: new Date().toISOString(), deleted_at: null, deleted_by: null };
        db.chat_messages.push(row);
        save(); emitChat(row);
        simulateChatReply(cid);
        return clone(row);
      },
      async deleteChat(messageId) {
        await later(null);
        const me = uid();
        const row = db.chat_messages.find(x => x.id === messageId);
        if (!row) throw new Error('not_found');
        const owner = db.members.some(m => m.competition_id === row.competition_id && m.user_id === me && m.role === 'owner' && !m.left_at);
        if (row.user_id !== me && !owner) throw new Error('forbidden');
        if (!row.deleted_at) Object.assign(row, { body: '', deleted_at: new Date().toISOString(), deleted_by: me });
        save(); emitChat(row);
        return clone(row);
      },
      async markChatRead(cid) {
        const me = uid();
        if (!chatMember(cid, me)) throw new Error('forbidden');
        const at = new Date().toISOString();
        const r = db.chat_reads.find(x => x.competition_id === cid && x.user_id === me);
        if (r) r.read_at = at; else db.chat_reads.push({ competition_id: cid, user_id: me, read_at: at, muted: false });
        save();
        return local(at);
      },
      async setChatMuted(cid, muted) {
        await later(null);
        const me = uid();
        if (!chatMember(cid, me)) throw new Error('forbidden');
        const r = db.chat_reads.find(x => x.competition_id === cid && x.user_id === me);
        if (r) r.muted = !!muted; else db.chat_reads.push({ competition_id: cid, user_id: me, read_at: new Date().toISOString(), muted: !!muted });
        save();
        return !!muted;
      },
      onChatChange(ids, fn) {
        const entry = { ids: new Set(ids || []), fn };
        chatListeners.add(entry);
        return () => chatListeners.delete(entry);
      },
      async createCompetition({ name, emoji, mode, rotation, penalties, startDate, endDate }) {
        await later(null);
        const start = startDate || isoDate(new Date());
        const c = { id: newId('c'), name, emoji, mode, invite_code: code6(), rotation_enabled: !!rotation, penalties_enabled: !!penalties,
          work_enabled: false, weight_enabled: false, start_date: start, end_date: endDate || null, archived_at: null,
          created_by: uid(), created_at: new Date().toISOString() };
        db.competitions.push(c);
        db.members.push({ competition_id: c.id, user_id: uid(), role: 'owner', team: mode === '2v2' ? 'A' : null, joined_at: c.created_at, left_at: null });
        db.penalty_config.push({ competition_id: c.id, enabled: !!penalties, amount_cents: 500, rule_mode: 'per_week_aggregate' });
        db.rotation_config.push({ competition_id: c.id, enabled: !!rotation, start_date: isoDate(mondayOf(new Date(start + 'T00:00:00'))) });
        const p = db.profiles.find(x => x.id === uid());
        if (p && !p.main_competition_id) p.main_competition_id = c.id;
        save(); return clone(c);
      },
      async previewCompetition(code) {
        const c = db.competitions.find(x => x.invite_code === String(code).trim().toUpperCase() && !x.archived_at && x.mode !== 'solo');
        if (!c) return later(null);
        const ms = activeMembers(c.id);
        return later({ id: c.id, name: c.name, emoji: c.emoji, mode: c.mode, capacity: capacity(c.mode),
          already_member: ms.some(m => m.user_id === uid()),
          members: ms.map(m => { const p = profileOf(m.user_id); return { display_name: p.display_name, team: m.team, avatar_url: p.avatar_url, color: p.color }; }) });
      },
      // Wie join_competition: voll/Team voll/ungültiges Team, 2 vs 2 ohne Wahl
      // ins kleinere Team, Wiedereintritt reaktiviert die alte Zeile.
      async joinCompetition(code, team = null) {
        await later(null);
        const c = db.competitions.find(x => x.invite_code === String(code).trim().toUpperCase() && !x.archived_at && x.mode !== 'solo');
        if (!c) throw fail('invalid_code');
        const ms = activeMembers(c.id);
        if (ms.some(m => m.user_id === uid())) return c.id;
        if (ms.length >= capacity(c.mode)) throw fail('competition_full');
        let t = null;
        if (c.mode === '2v2') {
          if (team && !['A', 'B'].includes(team)) throw fail('invalid_team');
          const count = (x) => ms.filter(m => m.team === x).length;
          t = team || (count('A') <= count('B') ? 'A' : 'B');
          if (count(t) >= 2) throw fail('team_full');
        }
        const row = { competition_id: c.id, user_id: uid(), role: 'member', team: t, joined_at: new Date().toISOString(), left_at: null };
        const old = db.members.find(m => m.competition_id === c.id && m.user_id === uid());
        if (old) Object.assign(old, row); else db.members.push(row);
        const p = db.profiles.find(x => x.id === uid());
        if (p && !p.main_competition_id) p.main_competition_id = c.id;
        save(); emitAll();
        return c.id;
      },
      async updateCompetition(cid, patch) {
        const c = db.competitions.find(x => x.id === cid); Object.assign(c, patch, { work_enabled: false });
        if ('penalties_enabled' in patch) { const pc = db.penalty_config.find(x => x.competition_id === cid); if (pc) pc.enabled = patch.penalties_enabled; }
        save(); emitAll(); return later(c);
      },
      async setMemberTeam(cid, userId, team) { const m = db.members.find(x => x.competition_id === cid && x.user_id === userId); if (m) m.team = team; save(); emitAll(); },
      async removeMember(cid, userId) { const m = db.members.find(x => x.competition_id === cid && x.user_id === userId); if (m) m.left_at = new Date().toISOString(); save(); emitAll(); },
      async leaveCompetition(cid) { return base.removeMember(cid, uid()); },
      async regenerateInviteCode(cid) { const c = db.competitions.find(x => x.id === cid); c.invite_code = code6(); save(); emitAll(); return later(c.invite_code); },

      async getStatsBundle(ids) {
        const set = new Set(ids);
        return later(window.PTData.sportsOnlyBundle({
          members: db.members.filter(m => set.has(m.competition_id)).map(m => ({ ...m, profile: profileOf(m.user_id) })),
          challenges: db.weekly_challenges.filter(c => set.has(c.competition_id)).map(normCh),
          sets: db.sets.filter(s => set.has(s.competition_id)).map(withAthlete),
          categories: db.categories.map(localizeCategory),
        }));
      },
      async getDashboard(ids, fromWeek) {
        const set = new Set(ids);
        const challenges = db.weekly_challenges.filter(c => set.has(c.competition_id) && c.week_start >= fromWeek);
        const chIds = new Set(challenges.map(c => c.id));
        return later(window.PTData.sportsOnlyBundle({
          members: db.members.filter(m => set.has(m.competition_id)).map(m => ({ ...m, profile: profileOf(m.user_id) })),
          challenges: challenges.map(normCh),
          sets: db.sets.filter(s => chIds.has(s.challenge_id)).map(withAthlete),
          categories: db.categories.map(localizeCategory),
        }));
      },
      async getFeedAll(ids, since, limit = 300) {
        const set = new Set(ids);
        const rows = db.sets.filter(s => set.has(s.competition_id) && s.created_at >= since)
          .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
        return later(rows.map(s => {
          const ch = db.weekly_challenges.find(c => c.id === s.challenge_id);
          const category = ch && localizeCategory(db.categories.find(c => c.id === ch.category_id));
          return { ...withAthlete(s), challenge: ch ? { ...normCh(ch), category } : null, category,
            reactions: db.reactions.filter(r => r.set_id === s.id).map(withAthlete) };
        }));
      },
      async getPenaltyOverview(ids) {
        const set = new Set(ids);
        const of = (table) => db[table].filter(x => set.has(x.competition_id));
        return later({
          penalties: of('penalties').map(p => ({ ...withAthlete(p), paid_by: p.paid_by_user })),
          payouts: of('payouts').map(withAthlete),
          closures: of('week_closures').map(c => ({ competition_id: c.competition_id, week_start: c.week_start })),
          challengeWeeks: of('weekly_challenges').map(c => ({ competition_id: c.competition_id, week_start: c.week_start })),
        });
      },
      // tables wie data.js; im Demo-Modus meldet jede Änderung einer Challenge.
      onCompetitionsChange(ids, fn) {
        let timer = null;
        const ping = () => { clearTimeout(timer); timer = setTimeout(fn, 120); };
        for (const cid of ids) {
          if (!compListeners.has(cid)) compListeners.set(cid, new Set());
          compListeners.get(cid).add(ping);
        }
        return () => { clearTimeout(timer); for (const cid of ids) compListeners.get(cid)?.delete(ping); };
      },
      // Wie data.js: eine Zeile pro Wochenziel, alle mit derselben log_id
      async logEverywhere({ targets, values, note = null, createdAt = null, skip = [] }) {
        const me = uid();
        if (!targets.length) throw fail('invalid_value');
        if (values.duration_minutes == null && !(values.reps > 0)) throw fail('invalid_value');
        const log = newId('log');
        const at = createdAt || new Date().toISOString();
        // Wie log_set: gewertete Übungen auch in alle anderen eigenen Challenges
        // mit derselben Übung dieser Woche (außer skip)
        const all = [...targets];
        const firstCh = db.weekly_challenges.find(w => w.id === targets[0].challenge_id);
        const firstCat = firstCh && db.categories.find(c => c.id === firstCh.category_id);
        if (firstCat?.ranked && values.duration_minutes == null) {
          for (const t of logTargets(me, firstCh.category_id, firstCh.week_start)) {
            if (skip.includes(t.competition_id) || all.some(x => x.challenge_id === t.challenge_id)) continue;
            all.push({ challenge_id: t.challenge_id, competition_id: t.competition_id });
          }
        }
        const rows = all.map((t, i) => {
          const row = { id: newId('s'), challenge_id: t.challenge_id, competition_id: t.competition_id, user_id: me, log_id: log,
            reps: values.reps ?? null, duration_minutes: values.duration_minutes ?? null,
            note: note && String(note).trim() ? String(note).trim() : null, created_at: at };
          if (i === 0 && values.project_tag_id) Object.assign(row, { project_tag_id: values.project_tag_id, tool_tag_id: values.tool_tag_id ?? null });
          db.sets.push(row);
          return row;
        });
        applyParts(rows[0]);
        save(); emitAll();
        return later(withAthlete(rows[0]));
      },
      async myPeople() {
        const me = uid();
        const comps = db.members.filter(m => m.user_id === me && !m.left_at)
          .map(m => db.competitions.find(c => c.id === m.competition_id))
          .filter(c => c && c.mode !== 'solo' && !c.archived_at);
        const byId = {};
        for (const c of comps) for (const m of activeMembers(c.id)) {
          const e = byId[m.user_id] ||= { ...profileOf(m.user_id), ranking_opt_in: db.profiles.find(x => x.id === m.user_id)?.ranking_opt_in ?? null, competitionIds: [] };
          e.competitionIds.push(c.id);
        }
        return later(Object.values(byId));
      },
      async upsertDeviceToken() { return null; },
      async deleteDeviceToken() {},
      forCompetition(cid) { return competitionAPI(cid, uid); },

      // ── Rangliste (wie die RPCs der Migration monthly_ranking) ─────
      async getRankingSettings() { return later(db.ranking_settings); },
      async getRankedCategories() { return later(db.categories.filter(c => c.ranked && !c.competition_id).map(localizeCategory)); },
      async rankingMonth(month) { return later(rankingMonth(uid(), month)); },
      // Wie die Migration weekly_ranking: Summen aus den abgeschlossenen Wochen
      async rankingTotals({ from = null, to = null } = {}) {
        const me = uid();
        const rows = PTRanking.totals(visibleWeekResults(me), { from, to, cats: db.categories });
        return later(rows.map(r => ({ ...r, ...profileFields(me, r.user_id) })));
      },
      async rankingWeek(week) { return later(rankingWeek(uid(), week)); },
      async rankingClosedWeeks() { return later(db.ranking_week_closures.map(c => c.week).sort().reverse()); },
      async rankingProfileWeeks(userId) {
        const me = uid();
        return later(visibleWeekResults(me).filter(r => r.user_id === userId && r.points > 0)
          .sort((a, b) => b.week.localeCompare(a.week) || a.rank - b.rank));
      },
      async closeDueWeeks() {
        let n = 0;
        for (let w = PTRanking.startWeek(db.ranking_settings.start_month); PTRanking.weekCloseDeadline(w) <= new Date(); w = PTRanking.addWeeks(w, 1)) {
          if (db.ranking_week_closures.some(x => x.week === w)) continue;
          db.ranking_week_closures.push({ week: w, closed_at: new Date().toISOString() });
          for (const b of liveBoardWeek(w)) { db.weekly_results.push({ week: w, ...b }); n++; }
        }
        if (n) save();
        return later(n);
      },
      async rankingProfile(userId) {
        const me = uid();
        return later(visibleResults(me).filter(r => r.user_id === userId && r.points > 0)
          .sort((a, b) => b.month.localeCompare(a.month) || a.rank - b.rank));
      },
      async seasonChampions() {
        return later(PTRanking.seasonChampions(visibleWeekResults(uid()),
          PTRanking.closedMonthsFromWeeks(db.ranking_week_closures.map(c => c.week)), db.categories));
      },
      async closeDueMonths() {
        let n = 0;
        for (let m = db.ranking_settings.start_month; PTRanking.closeDeadline(m) <= new Date(); m = PTRanking.addMonths(m, 1)) {
          if (db.month_closures.some(x => x.month === m)) continue;
          db.month_closures.push({ month: m, closed_at: new Date().toISOString() });
          for (const b of liveBoard(m)) { db.monthly_results.push({ month: m, ...b }); n++; }
        }
        if (n) save();
        return later(n);
      },
      async logTargets(categoryId, weekStart) { return later(logTargets(uid(), categoryId, weekStart)); },
      async logFreeSet({ categoryId, reps, note = null, createdAt = null }) {
        const me = uid();
        const cat = db.categories.find(c => c.id === categoryId);
        if (!cat?.ranked) throw fail('not_ranked');
        if (!(reps > 0)) throw fail('invalid_value');
        const at = createdAt || new Date().toISOString();
        const ws = isoDate(mondayOf(new Date(at)));
        let ch = logTargets(me, categoryId, ws)[0];
        let chId = ch?.challenge_id;
        if (!chId) {
          let solo = db.competitions.find(c => c.mode === 'solo' && c.created_by === me);
          if (!solo) {
            solo = { id: newId('c'), name: 'Freies Training', emoji: '🏋️', mode: 'solo', invite_code: `SOLO-${newId('x')}`, // i18n-ignore: Datenbank-Name
              rotation_enabled: false, penalties_enabled: false, work_enabled: false, start_date: ws, end_date: null,
              archived_at: null, created_by: me, created_at: new Date().toISOString() };
            db.competitions.push(solo);
            db.members.push({ competition_id: solo.id, user_id: me, role: 'owner', team: null, joined_at: solo.created_at, left_at: null });
          }
          let wc = db.weekly_challenges.find(w => w.competition_id === solo.id && w.week_start === ws && w.category_id === categoryId);
          if (!wc) {
            wc = { id: newId('ch'), competition_id: solo.id, week_start: ws, category_id: categoryId, target_reps: 1,
              chosen_by_user: me, chosen_by: me, created_at: new Date().toISOString() };
            db.weekly_challenges.push(wc);
          }
          chId = wc.id;
        }
        const s = insertSet(me, chId, { reps, note, created_at: at });
        save(); emitAll();
        return later(withAthlete(s));
      },
      async setRankingOptIn(on) { return base.updateProfile({ ranking_opt_in: !!on }); },
      async reportRankingEntry({ userId, reason, categoryId = null, month = null }) {
        const me = uid();
        if (userId === me) throw fail('forbidden');
        const cat = reason === 'values' ? categoryId : null, mon = reason === 'values' ? month : null;
        if (!db.ranking_reports.some(r => r.reporter === me && r.user_id === userId && r.reason === reason
          && r.category_id === cat && r.month === mon && !r.resolved_at)) {
          db.ranking_reports.push({ id: newId('rr'), reporter: me, user_id: userId, reason, category_id: cat, month: mon,
            resolution: null, resolved_by: null, resolved_at: null, created_at: new Date().toISOString() });
          save();
        }
      },
      async setBlock(userId, blocked) {
        const me = uid();
        db.user_blocks = db.user_blocks.filter(b => !(b.blocker === me && b.blocked === userId));
        if (blocked) db.user_blocks.push({ blocker: me, blocked: userId, created_at: new Date().toISOString() });
        save();
      },
      async myBlocks() {
        const me = uid();
        return later(db.user_blocks.filter(b => b.blocker === me).map(b => {
          const p = profileOf(b.blocked); return { user_id: p.id, display_name: p.display_name, avatar_url: p.avatar_url, color: p.color };
        }));
      },
      async isRankingAdmin() { return later(db.ranking_admins.includes(uid())); },
      async rankingReportsOpen() {
        if (!db.ranking_admins.includes(uid())) throw fail('forbidden');
        const groups = {};
        for (const r of db.ranking_reports.filter(x => !x.resolved_at)) {
          const k = [r.user_id, r.reason, r.category_id, r.month].join('|');
          const p = profileOf(r.user_id);
          const g = groups[k] ||= { user_id: r.user_id, display_name: p.display_name, avatar_url: p.avatar_url, color: p.color,
            reason: r.reason, category_id: r.category_id, month: r.month, reporters: new Set(), first_at: r.created_at };
          g.reporters.add(r.reporter);
        }
        return later(Object.values(groups).map(g => ({ ...g, reporters: g.reporters.size,
          hidden: rankingHidden(g.user_id, g.category_id, g.month) })));
      },
      async resolveRankingReports({ userId, reason, categoryId = null, month = null, resolution }) {
        for (const r of db.ranking_reports) {
          if (r.user_id === userId && r.reason === reason && r.category_id === categoryId && r.month === month && !r.resolved_at) {
            Object.assign(r, { resolution, resolved_by: uid(), resolved_at: new Date().toISOString() });
          }
        }
        if (resolution === 'removed' && reason === 'profile') { const p = db.profiles.find(x => x.id === userId); if (p) p.avatar_url = null; }
        save();
      },
      // Demo: Konto „löschen“ heißt Beispieldaten verwerfen und abmelden
      async deleteMyAccount() {
        try { localStorage.removeItem(DB_KEY); } catch (e) {}
        db = seed(); save();
        setSession(null, 'SIGNED_OUT');
      },
    };
    return base;
  }

  // ── Rangliste: Hilfen ────────────────────────────────────────────
  const optedIn = (id) => db.profiles.find(p => p.id === id)?.ranking_opt_in === true;
  function rankingHidden(userId, categoryId, month) {
    const rs = db.ranking_reports.filter(r => r.user_id === userId);
    if (rs.some(r => r.resolution === 'removed' && (r.reason === 'profile' || (r.category_id === categoryId && r.month === month)))) return true;
    const open = rs.filter(r => r.reason === 'values' && !r.resolved_at && r.category_id === categoryId && r.month === month);
    return new Set(open.map(r => r.reporter)).size >= 3;
  }
  // „Meine Leute“: gerade gemeinsam in einer laufenden Challenge (beide aktiv)
  function shares(me, other) {
    if (me === other) return true;
    const live = (cid) => { const c = db.competitions.find(x => x.id === cid); return c && c.mode !== 'solo' && !c.archived_at; };
    const mine = new Set(db.members.filter(m => m.user_id === me && !m.left_at && live(m.competition_id)).map(m => m.competition_id));
    return db.members.some(m => m.user_id === other && !m.left_at && mine.has(m.competition_id));
  }
  function profileFields(me, userId) {
    const p = db.profiles.find(x => x.id === userId) || {};
    return { display_name: p.display_name, avatar_url: p.avatar_url, color: p.color, is_me: userId === me,
      is_mine: shares(me, userId), blocked: db.user_blocks.some(b => b.blocker === me && b.blocked === userId) };
  }
  function rankedSets() {
    const chById = Object.fromEntries(db.weekly_challenges.map(w => [w.id, w]));
    return db.sets.map(s => ({ ...s, category_id: chById[s.challenge_id]?.category_id }));
  }
  function liveBoard(month) {
    const values = PTRanking.monthValues({ sets: rankedSets(), categories: db.categories, month });
    return PTRanking.board(values, v => optedIn(v.user_id) && !rankingHidden(v.user_id, v.category_id, month));
  }
  function rankingMonth(me, month) {
    const closed = db.month_closures.some(m => m.month === month);
    const board = closed
      ? db.monthly_results.filter(r => r.month === month && optedIn(r.user_id) && !rankingHidden(r.user_id, r.category_id, month))
      : liveBoard(month);
    const rows = board.map(b => ({ category_id: b.category_id, user_id: b.user_id, value: b.value, rank: b.rank,
      points: b.points, counted: true, ...profileFields(me, b.user_id) }));
    if (!closed) {
      const mine = PTRanking.monthValues({ sets: rankedSets(), categories: db.categories, month })
        .filter(v => v.user_id === me && v.value > 0 && !board.some(b => b.user_id === me && b.category_id === v.category_id));
      for (const v of mine) {
        rows.push({ ...v, rank: PTRanking.hypotheticalRank(board.filter(b => b.category_id === v.category_id), v.value),
          points: 0, counted: false, ...profileFields(me, me) });
      }
    }
    return rows;
  }
  function liveBoardWeek(week) {
    const values = PTRanking.weekValues({ sets: rankedSets(), categories: db.categories, week });
    return PTRanking.board(values, v => optedIn(v.user_id) && !rankingHidden(v.user_id, v.category_id, PTRanking.weekMonth(week)));
  }
  function rankingWeek(me, week) {
    const month = PTRanking.weekMonth(week);
    const closed = db.ranking_week_closures.some(c => c.week === week);
    const board = closed
      ? db.weekly_results.filter(r => r.week === week && optedIn(r.user_id) && !rankingHidden(r.user_id, r.category_id, month))
      : liveBoardWeek(week).map(b => ({ ...b, medal: null }));
    const rows = board.map(b => ({ category_id: b.category_id, user_id: b.user_id, value: b.value, rank: b.rank,
      points: b.points, medal: closed ? b.medal : null, counted: true, ...profileFields(me, b.user_id) }));
    if (!closed) {
      const mine = PTRanking.weekValues({ sets: rankedSets(), categories: db.categories, week })
        .filter(v => v.user_id === me && v.value > 0 && !board.some(b => b.user_id === me && b.category_id === v.category_id));
      for (const v of mine) {
        rows.push({ ...v, rank: PTRanking.hypotheticalRank(board.filter(b => b.category_id === v.category_id), v.value),
          points: 0, medal: null, counted: false, ...profileFields(me, me) });
      }
    }
    return rows;
  }
  function visibleWeekResults(me) {
    return (db.weekly_results || []).filter(r => (optedIn(r.user_id) || r.user_id === me)
      && !rankingHidden(r.user_id, r.category_id, PTRanking.weekMonth(r.week)));
  }
  function visibleResults(me) {
    return db.monthly_results.filter(r => (optedIn(r.user_id) || r.user_id === me) && !rankingHidden(r.user_id, r.category_id, r.month));
  }
  function logTargets(me, categoryId, weekStart) {
    return db.weekly_challenges
      .filter(w => w.category_id === categoryId && w.week_start === weekStart)
      .map(w => ({ w, c: db.competitions.find(c => c.id === w.competition_id) }))
      .filter(({ c }) => c && c.mode !== 'solo' && !c.archived_at
        && db.members.some(m => m.competition_id === c.id && m.user_id === me && !m.left_at))
      .sort((a, b) => String(a.c.created_at).localeCompare(String(b.c.created_at)))
      .map(({ w, c }) => ({ competition_id: c.id, name: c.name, emoji: c.emoji, challenge_id: w.id }));
  }
  // Wie log_set: Satz auf das Wochenziel, bei gewerteten Übungen auch in alle
  // anderen eigenen Challenges mit derselben Übung der Woche (außer skip).
  function insertSet(me, challengeId, payload, skip = []) {
    const ch = db.weekly_challenges.find(w => w.id === challengeId);
    const row = { competition_id: ch.competition_id, user_id: me, reps: null, duration_minutes: null, note: null,
      created_at: new Date().toISOString(), ...payload, challenge_id: challengeId, log_id: newId('log') };
    const first = { id: newId('s'), ...row };
    db.sets.push(first);
    const cat = db.categories.find(c => c.id === ch.category_id);
    if (cat?.ranked && row.duration_minutes == null) {
      for (const t of logTargets(me, ch.category_id, ch.week_start)) {
        if (t.competition_id === ch.competition_id || skip.includes(t.competition_id)) continue;
        db.sets.push({ ...row, id: newId('s'), competition_id: t.competition_id, challenge_id: t.challenge_id });
      }
    }
    applyParts(first);
    return first;
  }

  // Wie der Trigger sync_workout_parts (Migrationen workout_parts und
  // workout_parts_rounds): Ein Pflicht-Workout mit Teilübungen (20-Min-AMRAP)
  // bekommt pro Runde und Teilübung einen Satz in jedem Wochenziel dieser
  // Übung derselben Woche, je Übung als Block (Migration workout_parts_blocks)
  // gleichmäßig in den 20 Minuten vor dem Eintrag.
  const catOfSet = (s) => {
    const ch = db.weekly_challenges.find(w => w.id === s.challenge_id);
    return ch && db.categories.find(c => c.id === ch.category_id);
  };
  const partRows = (s) => db.sets.filter(x => x.source_log_id === s.log_id && x.user_id === s.user_id);
  function applyParts(s) {
    if (s.source_log_id || !(s.reps > 0)) return;
    const ch = db.weekly_challenges.find(w => w.id === s.challenge_id);
    const rounds = Math.min(s.reps, 100);
    const end = new Date(s.created_at).getTime();
    const dayStart = new Date(s.created_at); dayStart.setHours(0, 0, 0, 0);
    const parts = window.PTExercises?.partsOf(catOfSet(s), 1) || [];
    const slots = rounds * parts.length;
    parts.forEach((part, block) => {
      const pc = db.categories.find(c => c.competition_id == null && c.name === part.name);
      if (!pc) return;
      for (const t of logTargets(s.user_id, pc.id, ch.week_start)) {
        for (let i = 1; i <= rounds; i++) {
          const log = `${s.log_id}:${pc.id}:${i}`;
          if (db.sets.some(x => x.log_id === log && x.challenge_id === t.challenge_id)) continue;
          const at = Math.max(dayStart.getTime(), end - (slots - (block * rounds + i)) * (20 * 60000 / slots));
          db.sets.push({ id: newId('s'), challenge_id: t.challenge_id, competition_id: t.competition_id, user_id: s.user_id,
            reps: part.per, duration_minutes: null, note: null, created_at: new Date(at).toISOString(),
            log_id: log, source_log_id: s.log_id });
        }
      }
    });
  }
  // Runden oder Datum geändert: Rundensätze neu anlegen
  function syncParts(s) {
    if (s.source_log_id || !partRows(s).length) return;
    const gone = new Set(partRows(s).map(x => x.id));
    db.sets = db.sets.filter(x => !gone.has(x.id));
    applyParts(s);
  }

  function membersOf(cid) {
    return db.members.filter(m => m.competition_id === cid)
      .sort((a, b) => String(a.joined_at).localeCompare(String(b.joined_at)))
      .map(m => ({ user_id: m.user_id, role: m.role, team: m.team, joined_at: m.joined_at, left_at: m.left_at, paused_at: m.paused_at || null, profile: profileOf(m.user_id) }));
  }

  const compListeners = new Map();
  const weightListeners = new Set();
  const chatListeners = new Set();
  const chatMember = (cid, userId) => db.members.find(m => m.competition_id === cid && m.user_id === userId && !m.left_at);
  // Wie Realtime: nur an Leute, die die Nachricht lesen dürften (hier: die angemeldete Person).
  function emitChat(row) {
    const m = chatMember(row.competition_id, me());
    if (!m || row.created_at < m.joined_at) return;
    for (const l of chatListeners) if (l.ids.has(row.competition_id)) setTimeout(() => l.fn(clone(row)), 0);
  }
  // Nach eigener Nachricht antwortet manchmal jemand aus der Challenge (Demo-Live).
  let chatReplyTimer = null;
  function simulateChatReply(cid) {
    try { if (localStorage.getItem(LIVE_KEY) === '0') return; } catch (e) {}
    if (chatReplyTimer || Math.random() < 0.3) return;
    const others = db.members.filter(m => m.competition_id === cid && !m.left_at && m.user_id !== me());
    if (!others.length) return;
    chatReplyTimer = setTimeout(() => {
      chatReplyTimer = null;
      const who = pick(others).user_id;
      const body = pick([tr('Bin dabei! 🔥'), tr('Klingt gut 💪'), tr('Deal 👍'), tr('Haha, ok 😄'), tr('Ich trag’s nachher ein.')]);
      const row = { id: newId('msg'), competition_id: cid, user_id: who, body, created_at: new Date().toISOString(), deleted_at: null, deleted_by: null };
      db.chat_messages.push(row);
      save(); emitChat(row);
    }, 3500 + Math.random() * 4000);
  }
  function emitAll() { for (const set of compListeners.values()) set.forEach(fn => setTimeout(fn, 0)); }

  function competitionAPI(cid, uid) {
    if (!compListeners.has(cid)) compListeners.set(cid, new Set());
    const listeners = compListeners.get(cid);
    const emit = () => { save(); listeners.forEach(fn => setTimeout(fn, 0)); };
    const byWeek = (a, b) => b.week_start.localeCompare(a.week_start) || String(a.created_at).localeCompare(String(b.created_at));
    const mine = (table) => db[table].filter(x => x.competition_id === cid);
    const crud = (table, prefix) => ({
      add(row) { const r = { id: newId(prefix), competition_id: cid, created_at: new Date().toISOString(), ...row }; db[table].push(r); emit(); return later(r); },
      update(rid, patch) { const r = db[table].find(x => x.id === rid); if (r) Object.assign(r, patch); emit(); return later(r); },
      remove(rid) { db[table] = db[table].filter(x => x.id !== rid); emit(); return later(null); },
    });
    const tagsP = crud('project_tags', 'pt'), tagsT = crud('tool_tags', 'tt'), slots = crud('plan_slots', 'ps');

    const api = {
      mode: 'demo', client: null, competitionId: cid, mondayOf, isoDate,
      async getCompetition() { return later(db.competitions.find(c => c.id === cid)); },
      async getMembers() { return later(membersOf(cid)); },

      async getCategories() { return later(db.categories.filter(c => !c.competition_id || c.competition_id === cid).map(localizeCategory)); },
      async addCategory(name, emoji = '💪', kind = 'sports') {
        const c = { id: newId('cat'), name, emoji, kind: kind === 'time' ? 'time' : 'sports', challenge_type: 'standard', competition_id: cid, created_by: uid(), created_at: new Date().toISOString() };
        db.categories.push(c); emit(); return later(c);
      },
      async updateCategory(id, patch) {
        const c = db.categories.find(x => x.id === id && x.competition_id === cid);
        if (!c) throw new Error(tr('Standard-Kategorien können nicht bearbeitet werden.'));
        Object.assign(c, patch); emit(); return later(c);
      },
      async deleteCategory(id) {
        const c = db.categories.find(x => x.id === id && x.competition_id === cid);
        if (!c) throw new Error(tr('Standard-Kategorien können nicht gelöscht werden.'));
        if (db.weekly_challenges.some(w => w.category_id === id)) throw new Error(tr('Kategorie wird genutzt – nicht löschbar'));
        db.categories = db.categories.filter(x => x.id !== id); emit();
      },

      async getProjectTags() { return later(mine('project_tags')); },
      addProjectTag: (name, emoji = '📁') => tagsP.add({ name, emoji }),
      updateProjectTag: (id, patch) => tagsP.update(id, patch),
      deleteProjectTag: (id) => tagsP.remove(id),
      async getToolTags() { return later(mine('tool_tags')); },
      addToolTag: (name, emoji = '🔧') => tagsT.add({ name, emoji }),
      updateToolTag: (id, patch) => tagsT.update(id, patch),
      deleteToolTag: (id) => tagsT.remove(id),

      async getChallengeForWeek(ws) { return later(mine('weekly_challenges').filter(c => c.week_start === ws).map(normCh)); },
      async upsertChallenge(payload) {
        const row = { category_id: payload.category_id, target_reps: payload.target_reps, chosen_by_user: payload.chosen_by || uid(),
          ...(payload.target_runs == null ? {} : { target_runs: window.PTData.workoutTargetRuns(payload) }) };
        let c = payload.id ? db.weekly_challenges.find(x => x.id === payload.id)
          : mine('weekly_challenges').find(x => x.week_start === payload.week_start && x.category_id === payload.category_id);
        // Wie data.js: Übung nicht mehr wechseln, sobald es Sätze gibt.
        if (payload.id && c && row.category_id != null && c.category_id !== row.category_id
          && db.sets.some(s => s.challenge_id === c.id)) throw appError('category_locked');
        if (c) Object.assign(c, row);
        else { c = { id: newId('ch'), competition_id: cid, week_start: payload.week_start, created_at: new Date().toISOString(), ...row }; db.weekly_challenges.push(c); }
        emit(); return later(normCh(c));
      },
      // Wie data.js: mit Sätzen nicht löschen (in Supabase nähme die Kaskade sie mit).
      async deleteChallenge(id) {
        if (db.sets.some(s => s.challenge_id === id)) throw appError('has_sets');
        db.weekly_challenges = db.weekly_challenges.filter(x => x.id !== id); emit();
      },
      async listChallenges() { return later(mine('weekly_challenges').sort(byWeek).map(normCh)); },

      async listSets(challengeId) {
        return later(db.sets.filter(s => s.challenge_id === challengeId).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(withAthlete));
      },
      async addSet({ athlete, skip, ...payload }) {
        const s = insertSet(uid(), payload.challenge_id, payload, skip || []);
        emit(); emitAll(); return later(withAthlete(s));
      },
      // Wie der Trigger sync_log_siblings: Änderungen gelten für alle Zeilen der log_id
      async updateSet(id, patch) {
        const { athlete, ...rest } = patch; const s = db.sets.find(x => x.id === id); Object.assign(s, rest);
        const shared = {};
        for (const k of ['reps', 'duration_minutes', 'created_at', 'note']) if (k in rest) shared[k] = rest[k];
        for (const x of db.sets) if (x.log_id === s.log_id && x.user_id === s.user_id && x.id !== s.id) Object.assign(x, shared);
        if ('reps' in rest || 'created_at' in rest) syncParts(s);
        emit(); emitAll(); return later(withAthlete(s));
      },
      async deleteSet(id) {
        const s = db.sets.find(x => x.id === id);
        const gone = new Set(db.sets.filter(x => x.id === id || (s && x.log_id === s.log_id && x.user_id === s.user_id)
          || (s && !s.source_log_id && x.source_log_id === s.log_id && x.user_id === s.user_id)).map(x => x.id));
        db.sets = db.sets.filter(x => !gone.has(x.id)); db.reactions = db.reactions.filter(r => !gone.has(r.set_id)); emit(); emitAll();
      },
      async recentFeed(limit = 50) {
        const rows = mine('sets').sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
        return later(rows.map(s => {
          const ch = db.weekly_challenges.find(c => c.id === s.challenge_id);
          const category = ch && localizeCategory(db.categories.find(c => c.id === ch.category_id));
          return { ...withAthlete(s), challenge: ch ? { ...normCh(ch), category } : null, category,
            reactions: db.reactions.filter(r => r.set_id === s.id).map(withAthlete) };
        }));
      },
      async getAllSets() { return later(mine('sets').sort((a, b) => b.created_at.localeCompare(a.created_at)).map(withAthlete)); },
      async logTargets(categoryId, weekStart) { return later(logTargets(uid(), categoryId, weekStart)); },
      async addReaction({ set_id, emoji }) {
        if (db.reactions.some(r => r.set_id === set_id && r.user_id === uid() && r.emoji === emoji)) return null;
        const r = { id: newId('r'), set_id, user_id: uid(), emoji }; db.reactions.push(r); emit(); return later(withAthlete(r));
      },
      async removeReaction({ set_id, emoji }) {
        db.reactions = db.reactions.filter(r => !(r.set_id === set_id && r.user_id === uid() && r.emoji === emoji)); emit();
      },

      async getPlanSlots() { return later(mine('plan_slots').sort((a, b) => a.week_index - b.week_index || a.position - b.position)); },
      addPlanSlot: (p) => slots.add({ week_index: p.week_index, category_id: p.category_id, start_target: p.start_target || 100, bonus_max: p.bonus_max ?? 0, position: p.position || 0 }),
      updatePlanSlot: (id, patch) => slots.update(id, patch),
      deletePlanSlot: (id) => slots.remove(id),
      async getRotationConfig() {
        let r = db.rotation_config.find(x => x.competition_id === cid);
        if (!r) { r = { competition_id: cid, enabled: true, start_date: isoDate(mondayOf(new Date())) }; db.rotation_config.push(r); save(); }
        return later(r);
      },
      async setRotationConfig(patch) { const r = await api.getRotationConfig(); Object.assign(db.rotation_config.find(x => x.competition_id === cid), patch); emit(); return later({ ...r, ...patch }); },

      async getPenaltyConfig() {
        let p = db.penalty_config.find(x => x.competition_id === cid);
        if (!p) { p = { competition_id: cid, enabled: false, amount_cents: 500, rule_mode: 'per_week_aggregate' }; db.penalty_config.push(p); save(); }
        return later(p);
      },
      async setPenaltyConfig(patch) {
        const { _by, ...rest } = patch;
        await api.getPenaltyConfig();
        const p = db.penalty_config.find(x => x.competition_id === cid); Object.assign(p, rest);
        if (patch.enabled === true) {
          const monday = isoDate(mondayOf(new Date()));
          const weeks = [...new Set(mine('weekly_challenges').filter(c => c.week_start < monday).map(c => c.week_start))];
          for (const w of weeks) if (!mine('week_closures').some(x => x.week_start === w)) db.week_closures.push({ competition_id: cid, week_start: w, closed_by_user: uid() });
        }
        emit(); return later(p);
      },
      async previewWeekClose(ws) {
        const cfg = await api.getPenaltyConfig();
        if (!cfg.enabled) return { penalties: [], cfg };
        const chs = mine('weekly_challenges').filter(c => c.week_start === ws);
        const ss = db.sets.filter(s => chs.some(c => c.id === s.challenge_id)).map(withAthlete);
        const sports = window.PTData.sportsOnlyBundle({ categories: db.categories, challenges: chs, sets: ss });
        annotateWorkouts(sports.sets, sports.challenges, sports.categories);
        const parts = participantsFor(membersOf(cid), ws);
        const pens = [];
        for (const m of parts) pens.push(...computePenalties(sports.challenges, sports.sets, m.user_id, cfg, parts.length));
        return { penalties: pens, cfg };
      },
      async closeWeek(ws) {
        if (mine('week_closures').some(x => x.week_start === ws)) throw new Error(tr('Woche bereits abgeschlossen'));
        db.week_closures.push({ competition_id: cid, week_start: ws, closed_by_user: uid(), workout_targets_version: 2, created_at: new Date().toISOString() });
        const { penalties } = await api.previewWeekClose(ws);
        for (const p of penalties) db.penalties.push({ id: newId('p'), competition_id: cid, week_start: ws, user_id: p.athlete, challenge_id: p.challenge_id,
          amount_cents: p.amount_cents, rule_mode: p.rule_mode, paid: false, paid_at: null, paid_by_user: null, note: null, created_at: new Date().toISOString() });
        emit(); return { closed: true };
      },
      async reopenWeek(ws) {
        db.penalties = db.penalties.filter(p => !(p.competition_id === cid && p.week_start === ws && !p.paid));
        db.week_closures = db.week_closures.filter(c => !(c.competition_id === cid && c.week_start === ws)); emit();
      },
      async listPenalties() {
        return later(mine('penalties').sort((a, b) => b.week_start.localeCompare(a.week_start)).map(p => ({ ...withAthlete(p), paid_by: p.paid_by_user })));
      },
      async markPenaltyPaid(id, { note }) {
        const p = db.penalties.find(x => x.id === id); Object.assign(p, { paid: true, paid_at: new Date().toISOString(), paid_by_user: uid(), note: note ?? null });
        emit(); return later(withAthlete(p));
      },
      async unmarkPenaltyPaid(id) {
        const p = db.penalties.find(x => x.id === id); Object.assign(p, { paid: false, paid_at: null, paid_by_user: null }); emit(); return later(withAthlete(p));
      },
      async deletePenalty(id) { db.penalties = db.penalties.filter(x => x.id !== id); emit(); },
      async listClosures() { return later(mine('week_closures').sort((a, b) => b.week_start.localeCompare(a.week_start))); },
      async listOpenClosures() {
        const monday = isoDate(mondayOf(new Date()));
        const closed = new Set(mine('week_closures').map(c => c.week_start));
        return later([...new Set(mine('weekly_challenges').filter(c => c.week_start < monday && !closed.has(c.week_start)).map(c => c.week_start))].sort());
      },
      async listPayouts() { return later(mine('payouts').sort((a, b) => b.paid_at.localeCompare(a.paid_at)).map(withAthlete)); },
      async addPayout({ athlete, amount_cents, note }) {
        const p = { id: newId('po'), competition_id: cid, user_id: athlete, amount_cents, note: note || null, paid_at: new Date().toISOString() };
        db.payouts.push(p); emit(); return later(withAthlete(p));
      },
      async deletePayout(id) { db.payouts = db.payouts.filter(x => x.id !== id); emit(); },

      onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    };
    return api;
  }

  // ── Live-Simulation ───────────────────────────────────────────────
  // Damit sich der Live-Feed wie im Echtbetrieb anfühlt, loggt ab und zu ein
  // anderes Mitglied der offenen Challenge einen Satz oder reagiert auf deinen
  // letzten. Nur bei sichtbarer App und aktiver Session.
  // Abschalten: PTDemo.live(false) bzw. localStorage pt_demo_live = '0'.
  const LIVE_KEY = 'pt_demo_live';
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function simulateTick() {
    try { if (localStorage.getItem(LIVE_KEY) === '0') return; } catch (e) {}
    if (!session || document.visibilityState !== 'visible') return;
    const open = [...compListeners.entries()].filter(([, l]) => l.size > 0).map(([cid]) => cid);
    if (!open.length) return;
    const cid = pick(open);
    const monday = isoDate(mondayOf(new Date()));
    const others = db.members.filter(m => m.competition_id === cid && !m.left_at && m.user_id !== me());
    const challs = db.weekly_challenges.filter(c => c.competition_id === cid && c.week_start === monday && db.categories
      .some(cat => cat.id === c.category_id && (cat.challenge_type || 'standard') === 'standard'));
    if (!others.length || !challs.length) return;
    const who = pick(others).user_id;
    const myLatest = db.sets.filter(s => s.competition_id === cid && s.user_id === me())
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (myLatest && Math.random() < 0.25) {
      const emoji = pick(['🔥', '💪', '👏', '😤']);
      if (db.reactions.some(r => r.set_id === myLatest.id && r.user_id === who && r.emoji === emoji)) return;
      db.reactions.push({ id: newId('r'), set_id: myLatest.id, user_id: who, emoji });
    } else {
      const ch = pick(challs);
      const work = db.categories.find(cat => cat.id === ch.category_id)?.kind === 'work';
      db.sets.push({ id: newId('s'), challenge_id: ch.id, competition_id: cid, user_id: who, log_id: newId('log'),
        reps: work ? null : pick([5, 6, 8, 10, 12, 15]),
        duration_minutes: work ? pick([15, 25, 30, 45]) : null,
        note: null, created_at: new Date().toISOString() });
    }
    save();
    compListeners.get(cid).forEach(fn => setTimeout(fn, 0));
  }
  (function schedule() {
    setTimeout(() => { simulateTick(); schedule(); }, 18000 + Math.random() * 17000);
  })();

  // ── Beitritt simulieren ───────────────────────────────────────────
  // Nach „Einladung senden“ tritt nach ein paar Sekunden eine freie Seed-Person
  // bei (in 2 vs 2 ins kleinere Team, bei Gleichstand ins gegnerische).
  const joinTimers = new Map();
  function simulateJoin(cid, delay = 6000) {
    if (joinTimers.has(cid)) return;
    joinTimers.set(cid, setTimeout(() => {
      joinTimers.delete(cid);
      const c = db.competitions.find(x => x.id === cid);
      if (!c || c.archived_at) return;
      const ms = activeMembers(cid);
      if (ms.length >= capacity(c.mode)) return;
      const order = ['u-jonas', 'u-lea', 'u-max', 'u-sara', 'u-tim', 'u-benny'];
      const who = order.find(id => id !== me() && !ms.some(m => m.user_id === id));
      if (!who) return;
      const count = (t) => ms.filter(m => m.team === t).length;
      const team = c.mode === '2v2' ? (count('B') <= count('A') ? 'B' : 'A') : null;
      const old = db.members.find(m => m.competition_id === cid && m.user_id === who);
      const row = { competition_id: cid, user_id: who, role: 'member', team, joined_at: new Date().toISOString(), left_at: null };
      if (old) Object.assign(old, row); else db.members.push(row);
      save(); emitAll();
    }, delay));
  }

  // ── Eine Woche vorspulen ─────────────────────────────────────────
  // Schiebt alle Datumswerte 7 Tage zurück: die laufende Woche wird zur Vorwoche
  // (z. B. für den Rückblick nach Woche 1).
  const DATE_KEYS = ['created_at', 'start_date', 'end_date', 'archived_at', 'joined_at', 'left_at', 'week_start', 'paid_at', 'day', 'paused_at', 'read_at', 'deleted_at'];
  function shiftValue(v, days) {
    if (typeof v !== 'string' || !v) return v;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return addDays(v, days);
    const t = Date.parse(v);
    return Number.isFinite(t) ? new Date(t + days * 86400000).toISOString() : v;
  }
  function shiftWeek(weeks = 1) {
    for (const [table, rows] of Object.entries(db)) {
      if (!Array.isArray(rows) || table === 'categories') continue;
      for (const row of rows) for (const k of DATE_KEYS) if (k in row) row[k] = shiftValue(row[k], -7 * weeks);
    }
    save();
  }

  window.PTData.init = () => createDemoAPI();
  window.PTDemo = {
    reset() { localStorage.removeItem(DB_KEY); localStorage.removeItem(USER_KEY); clearDemoState(); location.reload(); },
    live(on = true) { try { localStorage.setItem(LIVE_KEY, on ? '1' : '0'); } catch (e) {} },
    simulateJoin,
    shiftWeek(weeks = 1) { shiftWeek(weeks); location.reload(); },
    exit() { leaveDemo(); },
  };

  // Knopf über der Tab-Leiste: zeigt, dass das Demo-Daten sind, und führt zur eigenen
  // Registrierung. Nur mit Tab-Leiste sichtbar (in Onboarding-Screens liegt unten der
  // Hauptknopf); unter Sheets (z-index 100). Für App-Store-Screenshots ausblenden:
  // localStorage pt:shots = '1'.
  const showBadge = () => {
    try { if (localStorage.getItem('pt:shots') === '1') return; } catch (e) {}
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pt-demo-badge';
    el.textContent = tr('Demo · Eigene Challenge starten →');
    // Liegt nah an ‚Workout starten‘: ein Fehltipp soll die Demo nicht beenden.
    el.addEventListener('click', () => { if (confirm(tr('Demo beenden und eigene Challenge starten?'))) leaveDemo(); });
    el.setAttribute('style', 'position:fixed;left:50%;transform:translateX(-50%);z-index:60;' +
      // Tab-Leiste endet 84 px über dem Rand, .app-main hat 120 px Luft: dazwischen passt der Knopf.
      // --pt-ad-h: Höhe eines AdMob-Banners über der Tab-Leiste (www/ads.js), sonst 0.
      'bottom:calc(env(safe-area-inset-bottom,0px) + 88px + var(--pt-ad-h,0px));height:28px;padding:0 14px;border:none;border-radius:999px;' +
      'background:var(--grad,#1C1B2E);color:#fff;font:700 13px/28px system-ui,sans-serif;white-space:nowrap;' +
      'box-shadow:0 8px 24px rgba(28,27,46,.28);cursor:pointer;-webkit-tap-highlight-color:transparent');
    document.body.appendChild(el);
    const sync = () => { el.style.display = document.querySelector('.tabbar') ? '' : 'none'; };
    sync();
    setInterval(sync, 700);
  };
  if (document.body) showBadge(); else document.addEventListener('DOMContentLoaded', showBadge);
})();
