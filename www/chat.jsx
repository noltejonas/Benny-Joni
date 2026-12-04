/* global React, PTChat, PTPeople, PTFeed, PTOnboarding, PTi18n, Avatar, Icon, Sheet, tr, trn */
// Chat pro Challenge: Knopf in der Kopfzeile (mit Zahl ungelesener Nachrichten)
// und ein Vollbild über der App. Rechenlogik in chat-model.js (PTChat),
// Regeln in der Migration 20261204120000_challenge_chat.sql.
//
// Datenschutz (Entscheidung Oktober: kein Kontakt unter Fremden):
// - Nur aktive Mitglieder der Challenge lesen mit, neue erst ab Beitritt.
// - Antippen einer Nachricht: Kopieren, Löschen (eigene; als Ersteller alle),
//   Melden (Mail an den Support) und Blockieren (Nachrichten eingeklappt,
//   keine Mitteilungen zwischen euch).
// - Keine Links, keine Bilder: nur Text.

const CHAT_HEARTBEAT_MS = 30000;
const CHAT_NEAR_BOTTOM = 140;

function chatHaptic() {
  const H = window.PTCelebrationHaptics;
  try { H?.Haptics?.impact({ style: H.ImpactStyle.Light }); } catch (e) {}
}

// ─── Übersicht: ungelesen, stumm, live ──────────────────────────────────────
// Lädt chat_overview() und hört auf neue Nachrichten aller Challenges. Jede
// Zeile geht als Ereignis 'pt:chat-row' an ein offenes ChatScreen weiter.
// status: 'ok' (Knopf zeigen), 'missing' (Server kennt den Chat noch nicht:
// Migration fehlt → ausblenden) oder 'unknown' (erste Antwort steht aus).
// Der Knopf erscheint erst, wenn der Server den Chat bestätigt hat; danach
// merkt sich das Gerät das (CHAT_OK_KEY), damit er beim nächsten Start sofort
// da ist statt kurz zu fehlen. Fehlt der Chat, prüft die App bei jeder
// Rückkehr in den Vordergrund und bei Netz-Rückkehr erneut.
const CHAT_OK_KEY = 'pt:chat-ok';
function chatOkCached() {
  try { return localStorage.getItem(CHAT_OK_KEY) === '1'; } catch (e) { return false; }
}
function useChatOverview(api, ids) {
  const key = (ids || []).join(',');
  const [overview, setOverview] = React.useState([]);
  const [status, setStatus] = React.useState(() => (chatOkCached() ? 'ok' : 'unknown'));
  const refresh = React.useCallback(async () => {
    if (!api?.chatOverview) { setStatus('missing'); return; }
    try {
      const ov = await api.chatOverview();
      if (ov === null) {
        setStatus('missing');
        try { localStorage.removeItem(CHAT_OK_KEY); } catch (e) {}
      } else {
        setStatus('ok');
        setOverview(ov);
        try { localStorage.setItem(CHAT_OK_KEY, '1'); } catch (e) {}
      }
    } catch (e) { /* offline oder Serverfehler: letzten Stand behalten */ }
  }, [api]);
  React.useEffect(() => { refresh(); }, [refresh, key]);
  // Rückkehr aus dem Hintergrund oder Netz wieder da: neu zählen (Realtime
  // liefert Verpasstes nicht nach) bzw. erneut prüfen, ob es den Chat jetzt gibt.
  React.useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', refresh);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', refresh);
    };
  }, [refresh]);
  React.useEffect(() => {
    if (status !== 'ok' || !api?.onChatChange || !key) return;
    let timer = null;
    const off = api.onChatChange(key.split(','), (row) => {
      window.dispatchEvent(new CustomEvent('pt:chat-row', { detail: row }));
      clearTimeout(timer);
      timer = setTimeout(refresh, 400);
    });
    return () => { clearTimeout(timer); off(); };
  }, [api, key, status, refresh]);
  return { overview, status, available: status === 'ok', refresh };
}

// ─── Knopf in der Kopfzeile ─────────────────────────────────────────────────
function ChatButton({ unread = 0, onClick }) {
  const label = unread > 0
    ? trn(unread, 'Chat, {n} ungelesene Nachricht', 'Chat, {n} ungelesene Nachrichten')
    : tr('Chat');
  return (
    <button type="button" className="chat-btn" onClick={onClick} aria-label={label}>
      <Icon name="chat" size={22} strokeWidth={2} />
      {unread > 0 && <span className="chat-btn-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
    </button>
  );
}

// Tastatur auf dem iPhone: Das Vollbild folgt dem sichtbaren Bereich
// (visualViewport), damit die Eingabe über der Tastatur bleibt.
function useVisualViewport(ref) {
  React.useEffect(() => {
    const vv = window.visualViewport;
    const el = ref.current;
    if (!vv || !el) return;
    const apply = () => {
      el.style.height = `${vv.height}px`;
      el.style.transform = `translateY(${vv.offsetTop}px)`;
      el.classList.toggle('is-keyboard', window.innerHeight - vv.height > 120);
    };
    apply();
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    return () => { vv.removeEventListener('resize', apply); vv.removeEventListener('scroll', apply); };
  }, [ref]);
}

function chatClock(iso) {
  return PTi18n.time(iso, { hour: '2-digit', minute: '2-digit' });
}

// ─── Vollbild ───────────────────────────────────────────────────────────────
function ChatScreen({ api, me, comps, initialId, overview = [], onRefresh, onClose, onToast }) {
  const rootRef = React.useRef(null);
  const listRef = React.useRef(null);
  const inputRef = React.useRef(null);
  useVisualViewport(rootRef);

  const [activeId, setActiveId] = React.useState(initialId || comps[0]?.id);
  // Push-Tap auf eine andere Challenge, während der Chat offen ist: dorthin wechseln
  React.useEffect(() => { if (initialId) setActiveId(initialId); }, [initialId]);
  const active = comps.find(c => c.id === activeId) || comps[0];
  const [byComp, setByComp] = React.useState({}); // cid → { list, more, loaded }
  const [members, setMembers] = React.useState({}); // cid → Mitglieder
  const [drafts, setDrafts] = React.useState({});
  const [error, setError] = React.useState('');
  const [actionFor, setActionFor] = React.useState(null);
  const [newBelow, setNewBelow] = React.useState(0);
  // Blockiert: Liste auf dem Gerät (Feed) plus die des Kontos (set_block, auch
  // von einem anderen Gerät oder aus der Rangliste).
  const [blocked, setBlockedIds] = React.useState(() => PTFeed?.blockedIds?.() || []);
  const [accountBlocked, setAccountBlocked] = React.useState([]);
  React.useEffect(() => {
    let alive = true;
    Promise.resolve(api.myBlocks?.()).then(rows => { if (alive) setAccountBlocked((rows || []).map(r => r.user_id)); }).catch(() => {});
    return () => { alive = false; };
  }, [api]);
  const isBlocked = React.useCallback((id) => blocked.includes(id) || accountBlocked.includes(id), [blocked, accountBlocked]);
  const draft = drafts[active?.id] || '';
  const state = byComp[active?.id] || { list: [], more: false, loaded: false };
  const ov = overview.find(o => o.competition_id === active?.id);
  const [muted, setMuted] = React.useState(!!ov?.muted);
  React.useEffect(() => { setMuted(!!ov?.muted); }, [active?.id, ov?.muted]);
  const myRole = (members[active?.id] || []).find(m => m.user_id === me)?.role;
  const activeMembers = (members[active?.id] || []).filter(m => !m.left_at);

  // Android: Zurück-Taste schließt erst das Menü, dann den Chat (statt die App)
  const closeRef = React.useRef(null);
  React.useEffect(() => {
    let alive = true, handle = null;
    (window.PTAppReady || Promise.resolve(null)).then(async (mod) => {
      if (!mod?.App || !alive) return;
      try {
        handle = await mod.App.addListener('backButton', () => closeRef.current?.());
        if (!alive) handle?.remove?.();
      } catch (e) {}
    });
    return () => { alive = false; handle?.remove?.(); };
  }, []);

  // Hintergrund nicht mitscrollen; Toasts oben statt hinter der Tastatur
  React.useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('chat-open');
    return () => { document.body.style.overflow = prev; document.body.classList.remove('chat-open'); };
  }, []);

  // Stand jemand unten im Verlauf, bleibt er unten, wenn die Liste kleiner wird
  // (Tastatur geht auf, Eingabe wird mehrzeilig).
  const stickRef = React.useRef(true);
  React.useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { if (stickRef.current) el.scrollTop = el.scrollHeight; });
    ro.observe(el);
    return () => ro.disconnect();
  }, [active?.id]);
  const nearBottom = () => {
    const el = listRef.current;
    return !el || el.scrollHeight - el.scrollTop - el.clientHeight < CHAT_NEAR_BOTTOM;
  };
  const toBottom = (smooth = false) => {
    const el = listRef.current;
    if (!el) return;
    stickRef.current = true;
    requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    });
    setNewBelow(0);
  };

  const markRead = React.useCallback((cid) => {
    if (!cid || document.visibilityState === 'hidden') return;
    Promise.resolve(api.markChatRead?.(cid)).then(() => onRefresh?.()).catch(() => {});
  }, [api, onRefresh]);

  // Challenge gewechselt: Mitglieder und letzte Nachrichten laden
  React.useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const cid = active.id;
    setError('');
    setNewBelow(0);
    (async () => {
      try {
        const [ms, list] = await Promise.all([
          api.forCompetition(cid).getMembers(),
          api.listChat(cid, { limit: PTChat.PAGE }),
        ]);
        if (cancelled) return;
        PTPeople.set(ms.map(m => m.profile).filter(Boolean));
        setMembers(prev => ({ ...prev, [cid]: ms }));
        setByComp(prev => ({ ...prev, [cid]: { list: PTChat.merge(prev[cid]?.list, list), more: list.length >= PTChat.PAGE, loaded: true } }));
        toBottom();
        markRead(cid);
      } catch (e) {
        if (!cancelled) {
          setByComp(prev => ({ ...prev, [cid]: { ...(prev[cid] || { list: [], more: false }), loaded: true } }));
          setError(PTChat.errorText(e) === tr('Nachricht konnte nicht gesendet werden.') ? tr('Chat konnte nicht geladen werden.') : PTChat.errorText(e));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [active?.id, api]);

  // Live: neue und gelöschte Nachrichten (App.jsx leitet Realtime weiter)
  React.useEffect(() => {
    const onRow = (e) => {
      const row = e.detail;
      if (!row?.competition_id) return;
      const here = row.competition_id === active?.id;
      const stick = here && nearBottom();
      setByComp(prev => {
        const cur = prev[row.competition_id];
        if (!cur) return prev; // noch nicht geöffnet: lädt beim Öffnen
        return { ...prev, [row.competition_id]: { ...cur, list: PTChat.merge(cur.list, row) } };
      });
      if (!here) return;
      if (row.user_id === me || stick) toBottom(true);
      else if (!row.deleted_at) setNewBelow(n => n + 1);
      if (row.user_id !== me) markRead(row.competition_id);
    };
    window.addEventListener('pt:chat-row', onRow);
    return () => window.removeEventListener('pt:chat-row', onRow);
  }, [active?.id, me, markRead]);

  // Solange der Chat offen ist: „gelesen“ auffrischen (dann kommt keine
  // Mitteilung, während man mitliest; siehe CHAT_ACTIVE_SECONDS in notify-set).
  React.useEffect(() => {
    if (!active) return;
    const t = setInterval(() => markRead(active.id), CHAT_HEARTBEAT_MS);
    const onVis = () => { if (document.visibilityState === 'visible') markRead(active.id); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); };
  }, [active?.id, markRead]);

  const close = () => {
    if (active) markRead(active.id);
    onClose?.();
  };
  closeRef.current = () => (actionFor ? setActionFor(null) : close());

  async function loadOlder() {
    const cid = active.id;
    const first = state.list.find(m => !m.pending);
    if (!first) return;
    const el = listRef.current;
    const before = el ? el.scrollHeight - el.scrollTop : 0;
    try {
      const older = await api.listChat(cid, { before: first.created_at, limit: PTChat.PAGE });
      setByComp(prev => ({ ...prev, [cid]: { ...prev[cid], list: PTChat.merge(prev[cid]?.list, older), more: older.length >= PTChat.PAGE } }));
      requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - before; });
    } catch (e) { onToast?.(tr('Chat konnte nicht geladen werden.')); }
  }

  const setDraft = (text) => setDrafts(prev => ({ ...prev, [active.id]: text }));

  async function send(text = draft, retryOf = null) {
    const cid = active.id;
    if (PTChat.check(text) !== 'ok') {
      if (PTChat.check(text) === 'long') onToast?.(tr('Die Nachricht ist zu lang (höchstens 1000 Zeichen).'));
      return;
    }
    const body = PTChat.clean(text);
    const tempId = retryOf || `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const temp = { id: tempId, competition_id: cid, user_id: me, body, created_at: new Date().toISOString(), pending: true, failed: false };
    setByComp(prev => ({ ...prev, [cid]: { ...(prev[cid] || { more: false, loaded: true }), list: PTChat.merge(prev[cid]?.list, temp) } }));
    if (!retryOf) setDraft('');
    toBottom(true);
    chatHaptic();
    try {
      const row = await api.sendChat(cid, body);
      setByComp(prev => ({ ...prev, [cid]: { ...prev[cid], list: PTChat.merge(prev[cid]?.list, { ...row, tempId, pending: false, failed: false }) } }));
      markRead(cid);
    } catch (e) {
      setByComp(prev => ({ ...prev, [cid]: { ...prev[cid], list: PTChat.merge(prev[cid]?.list, { ...temp, pending: false, failed: true }) } }));
      onToast?.(PTChat.errorText(e));
    }
    inputRef.current?.focus();
  }

  function discard(m) {
    setByComp(prev => ({ ...prev, [m.competition_id]: { ...prev[m.competition_id], list: prev[m.competition_id].list.filter(x => x.id !== m.id) } }));
  }

  async function toggleMute() {
    const next = !muted;
    setMuted(next);
    try {
      await api.setChatMuted(active.id, next);
      onToast?.(next ? tr('Chat stumm: keine Mitteilungen mehr') : tr('Mitteilungen für den Chat an'));
      onRefresh?.();
    } catch (e) {
      setMuted(!next);
      onToast?.(PTChat.errorText(e));
    }
  }

  async function remove(m) {
    if (!confirm(m.user_id === me ? tr('Nachricht für alle löschen?') : tr('Nachricht von {name} für alle löschen?', { name: PTPeople.firstNameOf(m.user_id) }))) return;
    setActionFor(null);
    try {
      const row = await api.deleteChat(m.id);
      setByComp(prev => ({ ...prev, [m.competition_id]: { ...prev[m.competition_id], list: PTChat.merge(prev[m.competition_id]?.list, row) } }));
      onToast?.(tr('Nachricht gelöscht'));
    } catch (e) { onToast?.(PTChat.errorText(e)); }
  }

  function copy(m) {
    setActionFor(null);
    try {
      navigator.clipboard?.writeText(m.body).then(() => onToast?.(tr('Kopiert')), () => {});
    } catch (e) {}
  }

  function report(m) {
    setActionFor(null);
    const info = { kind: 'chat', messageId: m.id, userId: m.user_id, challengeId: m.competition_id, note: m.body };
    try { PTOnboarding?.reportContent?.(info); } catch (e) { console.warn('Melden', e); }
  }

  async function toggleBlock(userId) {
    setActionFor(null);
    const on = !isBlocked(userId);
    if (!on) setAccountBlocked(list => list.filter(id => id !== userId));
    const name = PTPeople.firstNameOf(userId);
    if (on && !confirm(tr('{name} blockieren? Ihr bekommt keine Mitteilungen mehr voneinander, und die Nachrichten von {name} werden eingeklappt.', { name }))) return;
    setBlockedIds(PTFeed?.setBlocked?.(userId, on) || []);
    try { await api.setBlock?.(userId, on); } catch (e) { /* lokal gilt es trotzdem */ }
    onToast?.(on ? tr('{name} blockiert', { name }) : tr('{name} entblockt', { name }));
    onRefresh?.();
  }

  const rows = React.useMemo(() => PTChat.rows(state.list, { me, isBlocked }), [state.list, me, isBlocked]);
  const [revealed, setRevealed] = React.useState({});
  const othersCount = Math.max(0, activeMembers.length - 1);
  const memberLine = activeMembers.length
    ? activeMembers.slice(0, 4).map(m => (m.user_id === me ? tr('Du') : PTPeople.firstNameOf(m.user_id))).join(', ')
      + (activeMembers.length > 4 ? ` +${activeMembers.length - 4}` : '')
    : '';
  // Nach dem Senden (Entwurf leer) schrumpft das Eingabefeld wieder auf eine Zeile.
  React.useEffect(() => { if (!draft && inputRef.current) inputRef.current.style.height = ''; }, [draft]);
  const canSend = PTChat.check(draft) === 'ok';
  const length = Array.from(draft).length;
  const suggestion = tr('Welche Übungen nehmen wir nächste Woche?');

  if (!active) return null;
  return (
    <div className="chat-screen" ref={rootRef} role="dialog" aria-modal="true" aria-label={tr('Chat: {name}', { name: active.name })}>
      <header className="chat-head">
        <button type="button" className="chat-icon-btn chat-back" onClick={close} aria-label={tr('Chat schließen')}>
          <Icon name="chevron" size={22} strokeWidth={2.5} />
        </button>
        <div className="chat-head-text">
          <div className="chat-head-title"><span aria-hidden="true">{active.emoji}</span> {active.name}</div>
          <div className="chat-head-sub">{memberLine}</div>
        </div>
        <button type="button" className={`chat-icon-btn${muted ? ' is-muted' : ''}`} onClick={toggleMute}
          aria-pressed={muted} aria-label={muted ? tr('Mitteilungen für den Chat einschalten') : tr('Chat stummschalten')}>
          <Icon name={muted ? 'bellOff' : 'bell'} size={20} />
        </button>
      </header>

      {comps.length > 1 && (
        <div className="chat-tabs" role="tablist" aria-label={tr('Challenge wählen')}>
          {comps.map(c => {
            const o = overview.find(x => x.competition_id === c.id);
            const n = c.id === active.id ? 0 : (o?.unread || 0);
            return (
              <button key={c.id} type="button" role="tab" aria-selected={c.id === active.id}
                className={`chat-tab${c.id === active.id ? ' is-active' : ''}`} onClick={() => setActiveId(c.id)}>
                <span aria-hidden="true">{c.emoji}</span>
                <span className="chat-tab-name">{c.name}</span>
                {n > 0 && <span className={`chat-tab-count${o?.muted ? ' is-muted' : ''}`}>{n > 99 ? '99+' : n}</span>}
              </button>
            );
          })}
        </div>
      )}

      <div className="chat-list" ref={listRef} onScroll={() => {
        stickRef.current = nearBottom();
        if (newBelow && stickRef.current) setNewBelow(0);
      }}>
        <p className="chat-privacy">
          <Icon name="shield" size={14} />
          <span>{tr('Nur Mitglieder dieser Challenge lesen mit. Wer neu dazukommt, sieht Nachrichten ab dem Beitritt.')}</span>
        </p>
        {state.more && (
          <button type="button" className="chat-older" onClick={loadOlder}>{tr('Ältere Nachrichten laden')}</button>
        )}
        {!state.loaded && <div className="chat-loading" aria-live="polite">{tr('Lädt …')}</div>}
        {error && <div className="chat-error" role="alert">{error}</div>}
        {state.loaded && !error && state.list.length === 0 && (
          <div className="chat-empty">
            <div className="chat-empty-emoji" aria-hidden="true">💬</div>
            <div className="chat-empty-title">{tr('Noch keine Nachrichten')}</div>
            <div className="chat-empty-text">
              {othersCount > 0
                ? tr('Sprecht euch ab, zum Beispiel welche Übungen nächste Woche auf die Liste kommen.')
                : tr('Sobald jemand beitritt, könnt ihr euch hier absprechen.')}
            </div>
            {othersCount > 0 && (
              <button type="button" className="chat-suggest" onClick={() => { setDraft(suggestion); inputRef.current?.focus(); }}>
                {suggestion}
              </button>
            )}
          </div>
        )}
        {rows.map(r => {
          if (r.type === 'day') return <div key={r.key} className="chat-day"><span>{r.label}</span></div>;
          const m = r.m;
          const name = PTPeople.firstNameOf(m.user_id);
          const showHidden = r.hidden && !revealed[m.id];
          return (
            <div key={r.key} className={`chat-row${r.mine ? ' is-mine' : ''}${r.first ? ' is-first' : ''}${r.last ? ' is-last' : ''}`}>
              {!r.mine && (
                <div className="chat-ava">{r.last && <Avatar userId={m.user_id} size={28} />}</div>
              )}
              <div className="chat-col">
                {!r.mine && r.first && <div className="chat-name">{name}</div>}
                {r.deleted ? (
                  <div className="chat-bubble is-deleted">
                    <span className="chat-text">{tr('Nachricht gelöscht')}</span>
                  </div>
                ) : showHidden ? (
                  <button type="button" className="chat-bubble is-hidden" onClick={() => setRevealed(v => ({ ...v, [m.id]: true }))}>
                    <span className="chat-text">{tr('Nachricht einer blockierten Person · anzeigen')}</span>
                  </button>
                ) : (
                  <button type="button" className={`chat-bubble${m.pending ? ' is-pending' : ''}${m.failed ? ' is-failed' : ''}`}
                    onClick={() => (m.failed ? null : m.pending ? null : setActionFor(m))}
                    aria-label={tr('{name} um {time}: {text}', { name: r.mine ? tr('Du') : name, time: chatClock(m.created_at), text: m.body })}>
                    <span className="chat-text">{m.body}</span>
                    <span className="chat-time" aria-hidden="true">{m.pending ? tr('sendet …') : chatClock(m.created_at)}</span>
                  </button>
                )}
                {m.failed && (
                  <div className="chat-failed">
                    {tr('Nicht gesendet.')}{' '}
                    <button type="button" onClick={() => send(m.body, m.id)}>{tr('Nochmal')}</button>
                    {' · '}
                    <button type="button" onClick={() => discard(m)}>{tr('Verwerfen')}</button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {newBelow > 0 && (
        <button type="button" className="chat-new-pill" onClick={() => toBottom(true)}>
          ↓ {trn(newBelow, '{n} neue Nachricht', '{n} neue Nachrichten')}
        </button>
      )}

      <form className="chat-compose" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea ref={inputRef} className="chat-input" rows={1} value={draft}
          maxLength={PTChat.MAX_LEN * 2 + 50 /* UTF-16: Emojis zählen hier doppelt */}
          placeholder={tr('Nachricht an {name}', { name: active.name })}
          aria-label={tr('Nachricht schreiben')}
          onChange={(e) => {
            setDraft(e.target.value);
            const el = e.target; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
          }}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }} />
        {length > PTChat.MAX_LEN - 100 && (
          <span className={`chat-count mono${length > PTChat.MAX_LEN ? ' is-over' : ''}`}>{PTChat.MAX_LEN - length}</span>
        )}
        <button type="submit" className="chat-send" disabled={!canSend} aria-label={tr('Senden')}>
          <Icon name="send" size={20} strokeWidth={2.2} />
        </button>
      </form>

      <Sheet open={!!actionFor} onClose={() => setActionFor(null)}>
        {actionFor && (
          <div className="chat-actions">
            <div className="chat-actions-quote">
              <span className="chat-actions-who">{actionFor.user_id === me ? tr('Du') : PTPeople.nameOf(actionFor.user_id)} · {chatClock(actionFor.created_at)}</span>
              <span className="chat-actions-text">{actionFor.body}</span>
            </div>
            <button type="button" className="chat-action" onClick={() => copy(actionFor)}>
              <Icon name="copy" size={20} /> {tr('Kopieren')}
            </button>
            {(actionFor.user_id === me || myRole === 'owner') && (
              <button type="button" className="chat-action is-danger" onClick={() => remove(actionFor)}>
                <Icon name="trash" size={20} /> {actionFor.user_id === me ? tr('Löschen') : tr('Als Ersteller löschen')}
              </button>
            )}
            {actionFor.user_id !== me && (
              <>
                <button type="button" className="chat-action" onClick={() => report(actionFor)}>
                  <Icon name="info" size={20} /> {tr('Melden')}
                </button>
                <button type="button" className="chat-action is-danger" onClick={() => toggleBlock(actionFor.user_id)}>
                  <Icon name="eyeOff" size={20} /> {isBlocked(actionFor.user_id)
                    ? tr('{name} entblocken', { name: PTPeople.firstNameOf(actionFor.user_id) })
                    : tr('{name} blockieren', { name: PTPeople.firstNameOf(actionFor.user_id) })}
                </button>
              </>
            )}
            <button type="button" className="btn btn-secondary chat-action-cancel" onClick={() => setActionFor(null)}>{tr('Abbrechen')}</button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

Object.assign(window, { ChatButton, ChatScreen, useChatOverview });
