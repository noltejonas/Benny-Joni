/* global React, PTData, PTWeight, PTHaptics, Avatar, Sheet, Icon, useElementWidth, sideFill, sideIndexByUser, tr, PTi18n */
// Gewicht: schmale Zeile auf „Heute“, Eingabe-Sheet und Verlaufskarte in den
// Stats. Bewusst unaufdringlich: keine Push-Mitteilung, kein Vollbild. Bis
// mittags und solange heute noch kein Wert da ist, steht die Zeile oben auf
// „Heute“, sonst ganz unten. Rechenlogik: www/weight-model.js (PTWeight).

// Farbe pro Person: wie die Seite in der Challenge (Seite 0/1 folgen dem
// Theme), sonst die Profilfarbe.
function weightColorOf(sides = [], people = []) {
  const bySide = sideIndexByUser(sides);
  const sideOf = Object.fromEntries(sides.map(s => [s.index, s]));
  return (userId) => {
    const i = bySide[userId];
    const side = i != null ? sideOf[i] : null;
    if (side && side.userIds.length === 1) return sideFill(side);
    const p = people.find(x => x.id === userId);
    return p?.isMe ? 'var(--side0)' : p?.profile?.color || 'var(--text-3)';
  };
}

const weightFirstName = (person) => (person.isMe ? tr('Du') : (person.profile?.display_name || '?').split(/\s+/)[0]);

// ─── Zeile auf „Heute“ ──────────────────────────────────────────────────────
function WeightStrip({ me, rows, people, today, onOpen }) {
  const mine = PTWeight.summary(rows, me, { today });
  const others = people.filter(p => !p.isMe);
  const done = mine.today != null;
  const morning = PTWeight.isMorning();
  const sub = done
    ? (mine.week != null
      ? tr('Du {kg} · {delta} zur Vorwoche', { kg: PTWeight.fmtKg(mine.today.kg), delta: PTWeight.fmtDelta(mine.week) })
      : tr('Du {kg}', { kg: PTWeight.fmtKg(mine.today.kg) }))
    : morning ? tr('Heute morgen wiegen') : tr('Heute noch nicht gewogen');
  // Rechts: die anderen mit ihrem heutigen Wert (bei vielen nur, wie viele schon)
  const othersToday = others.map(p => ({ p, row: rows.find(r => r.user_id === p.id && r.day === today) }));
  const weighedCount = othersToday.filter(x => x.row).length;
  return (
    <button type="button" className={`wt-strip${done ? ' is-done' : ''}`} onClick={onOpen}
      aria-label={tr('Gewicht eintragen und ansehen')}>
      <span className="wt-strip-icon" aria-hidden="true">⚖️</span>
      <span className="rd-row-text">
        <span className="rd-row-name">{tr('Gewicht')}</span>
        <span className="rd-row-sub">{sub}</span>
      </span>
      {others.length > 0 && others.length <= 2 && (
        <span className="wt-strip-others">
          {othersToday.map(({ p, row }) => (
            <span key={p.id} className={`wt-strip-other${row ? '' : ' is-open'}`}>
              <Avatar userId={p.id} profile={p.profile} size={22} />
              <span className="mono">{row ? PTi18n.number(row.kg, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '–'}</span>
            </span>
          ))}
        </span>
      )}
      {others.length > 2 && (
        <span className="wt-strip-count mono">{tr('{done}/{total} heute', { done: weighedCount + (done ? 1 : 0), total: others.length + 1 })}</span>
      )}
      {done
        ? <span className="rd-check" aria-hidden="true"><Icon name="check" size={16} strokeWidth={3} /></span>
        : <span className="wt-strip-add" aria-hidden="true"><Icon name="plus" size={18} strokeWidth={2.5} /></span>}
    </button>
  );
}

// ─── Eintragen ──────────────────────────────────────────────────────────────
// audience: Challenges, deren Mitglieder den Wert sehen (Modul „Gewicht“).
function WeightSheet({ open, onClose, api, me, rows, people, audience = [], today, onSaved, onToast, onOpenStats }) {
  const initial = PTWeight.suggestion(rows, me, today);
  const [text, setText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [consent, setConsent] = React.useState(false);
  const mine = PTWeight.summary(rows, me, { today });
  // Gewicht ist ein Gesundheitsdatum (Art. 9 DSGVO): vor dem ersten Eintrag
  // ausdrücklich einwilligen. Wer alle Einträge löscht, widerruft und wird
  // beim nächsten Mal wieder gefragt.
  const needsConsent = mine.count === 0;
  React.useEffect(() => {
    if (!open) return;
    setText(initial != null ? PTi18n.number(initial, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }) : '');
    setError('');
    setConsent(false);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;

  const value = PTWeight.parseKg(text);
  const step = (d) => {
    const base = value ?? initial ?? 80;
    const next = Math.round((base + d) * 10) / 10;
    setText(PTi18n.number(next, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }));
    setError('');
  };
  async function save() {
    if (value == null) { setError(tr('Bitte ein Gewicht zwischen 20 und 400 kg eingeben.')); return; }
    if (needsConsent && !consent) { setError(tr('Bitte zuerst die Einwilligung bestätigen.')); return; }
    setBusy(true);
    try {
      const row = await api.saveWeight({ day: today, kg: value });
      onSaved?.(row);
      PTHaptics.tap();
      onToast?.(tr('Gewicht gespeichert: {kg}', { kg: PTWeight.fmtKg(value) }));
      onClose();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function removeAll() {
    if (!confirm(tr('Alle deine Gewichtseinträge löschen? Das lässt sich nicht rückgängig machen.'))) return;
    setBusy(true);
    try {
      await api.deleteAllWeights();
      onSaved?.(null, { all: true });
      onToast?.(tr('Alle Gewichtseinträge gelöscht'));
      onClose();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!confirm(tr('Heutigen Eintrag löschen?'))) return;
    setBusy(true);
    try { await api.deleteWeight(today); onSaved?.(null); onToast?.(tr('Eintrag gelöscht')); onClose(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  return (
    <Sheet open={open} onClose={onClose}>
      <div className="wt-sheet">
        <h2 className="wt-title">{tr('Gewicht')}</h2>
        <p className="wt-sub">{tr('Einmal am Tag, morgens nach dem Aufstehen.')} · {PTi18n.day(today, { weekday: 'short', day: 'numeric', month: 'short' })}</p>

        <div className="wt-input-row">
          <button type="button" className="wt-step" onClick={() => step(-0.1)} aria-label={tr('0,1 kg weniger')} disabled={busy}>−</button>
          <label className="wt-input-wrap">
            <input className="wt-input mono" type="text" inputMode="decimal" autoComplete="off" enterKeyHint="done"
              aria-label={tr('Gewicht in kg')} placeholder="00,0" value={text} disabled={busy}
              onChange={e => { setText(e.target.value.replace(/[^\d.,]/g, '').slice(0, 5)); setError(''); }}
              onFocus={e => e.target.select()}
              onKeyDown={e => { if (e.key === 'Enter') save(); }} />
            <span className="wt-unit">kg</span>{/* i18n-ignore: Einheit */}
          </label>
          <button type="button" className="wt-step" onClick={() => step(0.1)} aria-label={tr('0,1 kg mehr')} disabled={busy}>+</button>
        </div>
        {error && <div className="wt-error" role="alert">{error}</div>}

        {needsConsent && (
          <label className="wt-consent">
            <input type="checkbox" checked={consent} onChange={e => { setConsent(e.target.checked); setError(''); }} />
            <span>{audience.length
              ? tr('Ich willige ein, dass mein Gewicht gespeichert und allen in {names} angezeigt wird. Widerruf jederzeit, indem ich meine Einträge lösche.', { names: audience.map(c => `${c.emoji} ${c.name}`).join(', ') })
              : tr('Ich willige ein, dass mein Gewicht gespeichert wird. Widerruf jederzeit, indem ich meine Einträge lösche.')}</span>
          </label>
        )}

        <button type="button" className="btn wt-save" onClick={save} disabled={busy || value == null || (needsConsent && !consent)}>
          {mine.today ? tr('Ändern') : tr('Speichern')}
        </button>
        {mine.today && (
          <button type="button" className="btn-link wt-delete" onClick={remove} disabled={busy}>{tr('Heutigen Eintrag löschen')}</button>
        )}

        <div className="label wt-today-label">{tr('Heute')}</div>
        <ul className="wt-today">
          {people.map(p => {
            const s = PTWeight.summary(rows, p.id, { today });
            return (
              <li key={p.id}>
                <Avatar userId={p.id} profile={p.profile} size={32} />
                <span className="wt-today-name">{weightFirstName(p)}</span>
                <span className={`wt-today-kg mono${s.today ? '' : ' is-open'}`}>
                  {s.today ? PTWeight.fmtKg(s.today.kg) : tr('noch nicht')}
                </span>
                <span className="wt-today-delta mono">{s.week != null ? PTWeight.fmtDelta(s.week) : ''}</span>
              </li>
            );
          })}
        </ul>
        {onOpenStats && (
          <button type="button" className="btn btn-secondary wt-stats-btn" onClick={() => { onClose(); onOpenStats(); }}>
            <Icon name="stats" size={18} /> {tr('Verlauf ansehen')}
          </button>
        )}

        <p className="wt-note">
          {audience.length
            ? tr('Sichtbar für alle in: {names}.', { names: audience.map(c => `${c.emoji} ${c.name}`).join(', ') })
            : tr('Nur für dich sichtbar.')}
          {' '}{tr('Dein Gewicht ist ein Gesundheitsdatum. Du kannst Einträge jederzeit löschen.')}
        </p>
        {mine.count > 0 && (
          <button type="button" className="btn-link wt-delete-all" onClick={removeAll} disabled={busy}>
            {tr('Alle meine Gewichtseinträge löschen')}
          </button>
        )}
      </div>
    </Sheet>
  );
}

// ─── Verlauf ────────────────────────────────────────────────────────────────
// Linie pro Person, Punkte an den Tagen mit Wert. mode 'kg': absolute Werte,
// 'delta': Veränderung gegen den ersten Wert im Zeitraum (fair bei
// unterschiedlichem Gewicht).
function WeightChart({ series, people, colorOf, fromDay, today, mode = 'kg' }) {
  const [ref, W] = useElementWidth();
  const H = 176, TOP = 12, BOTTOM = 24, RIGHT = 56, LEFT = 4;
  const days = Math.max(1, Math.round((new Date(today + 'T00:00:00') - new Date(fromDay + 'T00:00:00')) / 86400000));
  const pts = series.map(list => {
    const base = list[0]?.kg;
    return list.map(r => ({ day: r.day, v: mode === 'delta' ? Math.round((r.kg - base) * 10) / 10 : r.kg }));
  });
  const all = pts.flat().map(p => p.v);
  if (!all.length) return <div className="wt-chart-empty">{tr('Noch keine Werte in diesem Zeitraum.')}</div>;
  let lo = Math.min(...all), hi = Math.max(...all);
  if (mode === 'delta') { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  const pad = Math.max(0.5, (hi - lo) * 0.15);
  lo = Math.floor((lo - pad) * 2) / 2; hi = Math.ceil((hi + pad) * 2) / 2;
  const plotW = Math.max(1, W - RIGHT - LEFT);
  const xOf = (day) => LEFT + (Math.round((new Date(day + 'T00:00:00') - new Date(fromDay + 'T00:00:00')) / 86400000) / days) * plotW;
  const yOf = (v) => TOP + ((hi - v) / Math.max(0.1, hi - lo)) * (H - TOP - BOTTOM);
  const fmtAxis = (v) => (mode === 'delta' ? PTWeight.fmtDelta(v).replace(' kg', '') : PTi18n.number(v, { maximumFractionDigits: 1 }));
  const ticks = [hi, Math.round(hi + lo) / 2, lo];
  // Endbeschriftung ohne Überlappung
  const labels = people.map((p, i) => ({ p, list: pts[i] })).filter(x => x.list.length)
    .map(({ p, list }) => ({ p, y: yOf(list[list.length - 1].v), v: list[list.length - 1].v }))
    .sort((a, b) => a.y - b.y);
  for (let k = 1; k < labels.length; k++) labels[k].y = Math.max(labels[k].y, labels[k - 1].y + 13);
  const dotted = days <= 45;
  const fmtDate = (iso) => PTi18n.day(iso, { day: 'numeric', month: 'numeric' });

  return (
    <div ref={ref} className="stats-chart">
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label={mode === 'delta' ? tr('Gewichtsveränderung pro Person') : tr('Gewicht pro Person')}>
          {ticks.map((v, k) => (
            <g key={k}>
              <line x1={LEFT} x2={LEFT + plotW} y1={yOf(v)} y2={yOf(v)} stroke={mode === 'delta' && v === 0 ? 'var(--text-4)' : 'var(--line)'} strokeWidth="1" />
              <text x={LEFT} y={yOf(v) - 4} fontSize="10" fill="var(--text-3)" className="mono">{fmtAxis(v)}</text>
            </g>
          ))}
          {mode === 'delta' && lo < 0 && hi > 0 && (
            <line x1={LEFT} x2={LEFT + plotW} y1={yOf(0)} y2={yOf(0)} stroke="var(--text-4)" strokeWidth="1" />
          )}
          <text x={LEFT} y={H - 7} fontSize="10" fill="var(--text-3)">{fmtDate(fromDay)}</text>
          <text x={LEFT + plotW} y={H - 7} fontSize="10" fill="var(--text-3)" textAnchor="end">{tr('heute')}</text>
          {people.map((p, i) => {
            const list = pts[i];
            if (!list.length) return null;
            const color = colorOf(p.id);
            return (
              <g key={p.id}>
                <path d={list.map((r, k) => `${k ? 'L' : 'M'}${xOf(r.day).toFixed(1)},${yOf(r.v).toFixed(1)}`).join('')}
                  fill="none" stroke={color} strokeWidth={p.isMe ? 2.75 : 1.75} strokeLinejoin="round" strokeLinecap="round" />
                {(dotted ? list : list.slice(-1)).map(r => (
                  <circle key={r.day} cx={xOf(r.day)} cy={yOf(r.v)} r={p.isMe ? 3 : 2.5} fill={color} stroke="var(--surface)" strokeWidth="1.5" />
                ))}
              </g>
            );
          })}
          {labels.map(({ p, y }) => (
            <text key={p.id} x={LEFT + plotW + 6} y={y + 4} fontSize="11" fontWeight={p.isMe ? 800 : 600} fill={colorOf(p.id)}>
              {weightFirstName(p)}
            </text>
          ))}
        </svg>
      )}
    </div>
  );
}

const WEIGHT_RANGES = [
  { key: '30', label: () => tr('30 Tage'), days: 30 },
  { key: '90', label: () => tr('90 Tage'), days: 90 },
  { key: 'all', label: () => tr('Alles'), days: null },
];

// Karte in den Stats: Verlauf und pro Person Stand, Veränderung, Wiegetage.
// since: Start der Challenge (Veränderung „seit Start“), sonst erster Wert.
function WeightStatsCard({ rows, people, colorOf, today, since = null, onOpen }) {
  const [range, setRange] = React.useState('30');
  const [mode, setMode] = React.useState(people.length > 1 ? 'delta' : 'kg');
  const ids = people.map(p => p.id);
  const firstDay = rows.filter(r => ids.includes(r.user_id)).reduce((a, r) => (!a || r.day < a ? r.day : a), null);
  if (!firstDay) {
    return (
      <section className="card wt-card" aria-label={tr('Gewicht')}>
        <div className="stats-head"><span className="label">{tr('Gewicht')}</span></div>
        <div className="wt-chart-empty">{tr('Noch kein Gewicht eingetragen. Einmal am Tag morgens wiegen, dann steht hier der Verlauf.')}</div>
        {onOpen && <button type="button" className="btn btn-secondary wt-stats-btn" onClick={onOpen}>{tr('Gewicht eintragen')}</button>}
      </section>
    );
  }
  const r = WEIGHT_RANGES.find(x => x.key === range);
  const start = since && since > firstDay ? since : firstDay;
  const fromDay = r.days ? [PTData.addDays(today, -(r.days - 1)), start].sort().pop() : start;
  const series = PTWeight.series(rows, ids, { fromDay, today });

  return (
    <section className="card wt-card" aria-label={tr('Gewicht')}>
      <div className="stats-head">
        <span className="label">{tr('Gewicht')}</span>
        {people.length > 1 && (
          <span className="segmented wt-mode" role="tablist" aria-label={tr('Darstellung')}>
            <button role="tab" aria-selected={mode === 'delta'} className={mode === 'delta' ? 'active' : ''} onClick={() => setMode('delta')}>±</button>
            <button role="tab" aria-selected={mode === 'kg'} className={mode === 'kg' ? 'active' : ''} onClick={() => setMode('kg')}>kg</button>{/* i18n-ignore: Einheit */}
          </span>
        )}
      </div>
      <div className="rk-chips wt-ranges" role="group" aria-label={tr('Zeitraum')}>
        {WEIGHT_RANGES.map(x => (
          <button key={x.key} className={`rk-chip ${range === x.key ? 'active' : ''}`} aria-pressed={range === x.key}
            onClick={() => setRange(x.key)}>{x.label()}</button>
        ))}
      </div>
      <WeightChart series={series} people={people} colorOf={colorOf} fromDay={fromDay} today={today} mode={mode} />
      <table className="stats-table wt-table">
        <thead>
          <tr><th /><th>{tr('Aktuell')}</th><th>{since ? tr('Seit Start') : tr('Gesamt')}</th><th>{tr('7 Tage')}</th><th>{tr('Gewogen')}</th></tr>
        </thead>
        <tbody>
          {people.map(p => {
            const s = PTWeight.summary(rows, p.id, { today, since });
            return (
              <tr key={p.id} className={p.isMe ? 'is-me' : ''}>
                <td><span className="stats-who"><Avatar userId={p.id} profile={p.profile} size={24} /><span>{weightFirstName(p)}</span></span></td>
                <td className="mono">{s.last ? PTWeight.fmtKg(s.last.kg).replace(' kg', '') : '–'}</td>
                <td className="mono">{s.change != null ? PTWeight.fmtDelta(s.change).replace(' kg', '') : '–'}</td>
                <td className="mono">{s.week != null ? PTWeight.fmtDelta(s.week).replace(' kg', '') : '–'}</td>
                <td className="mono" aria-label={tr('{n} von 7 Tagen gewogen', { n: s.daysWeighed7 })}>{s.daysWeighed7}/7</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="wt-foot">{tr('Werte in kg, „Gewogen“ zählt die letzten sieben Tage.')}</div>
    </section>
  );
}

Object.assign(window, { WeightStrip, WeightSheet, WeightChart, WeightStatsCard, weightColorOf });
