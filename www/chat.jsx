/* global React, PTChat, PTPeople, PTFeed, PTOnboarding, PTi18n, Avatar, Icon, Sheet, tr, trn */
// Chat pro Challenge: Knopf in der Kopfzeile (mit Zahl ungelesener Nachrichten)
// und ein Vollbild über der App. Rechenlogik in chat-model.js (PTChat),
// Regeln in der Migration 20261204120000_challenge_chat.sql.
//
// Datenschutz (Entscheidung Oktober: kein Kontakt unter Fremden):
// - Nur aktive Mitglieder der Challenge lesen mit, neue erst ab Beitritt.
// - Nachricht lange drücken (wie bei WhatsApp): Kopieren, Löschen (eigene; als
//   Ersteller alle), Melden (Mail an den Support) und Blockieren (Nachrichten
//   eingeklappt, keine Mitteilungen zwischen euch).
// - Keine Links, keine Bilder: nur Text.

const CHAT_HEARTBEAT_MS = 30000;
const CHAT_NEAR_BOTTOM = 140;   // so nah am Ende gilt man als „unten“ (bleibt beim Neuen unten)
const CHAT_FAB_DISTANCE = 400;  // ab hier erscheint der ↓-Knopf
const CHAT_LONG_PRESS_MS = 420;
const CHAT_INPUT_MAX = 140;     // Eingabe wächst bis etwa 6 Zeilen, dann scrollt sie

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
        // Nur bei Änderung setzen: Jede neue Übersicht rendert die ganze App neu.
        setOverview(prev => (JSON.stringify(prev) === JSON.stringify(ov) ? prev : ov));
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

// Natives Keyboard-Plugin (nur in der App). Mit resize "native" schrumpft die
// WebView selbst über der Tastatur (capacitor.config.json); dann braucht es
// keine Rechnerei und nichts ruckelt.
function chatKeyboard() {
  try {
    const C = window.Capacitor;
    return C?.isNativePlatform?.() ? C.Plugins?.Keyboard || null : null;
  } catch (e) { return null; }
}

// Ohne native Größenänderung (Browser, ältere Builds) folgt das Vollbild dem
// sichtbaren Bereich (visualViewport). Nur bei echten Änderungen und höchstens
// einmal pro Frame schreiben, damit Scrollen nicht ins Stocken kommt.
function useVisualViewport(ref) {
  React.useEffect(() => {
    const vv = window.visualViewport;
    const el = ref.current;
    if (!vv || !el) return;
    let frame = 0, lastH = -1, lastTop = -1;
    const apply = () => {
      frame = 0;
      const h = Math.round(vv.height);
      const top = Math.round(vv.offsetTop);
      if (h !== lastH) { el.style.height = `${h}px`; lastH = h; }
      if (top !== lastTop) { el.style.transform = top ? `translate3d(0, ${top}px, 0)` : ''; lastTop = top; }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(apply); };
    apply();
    vv.addEventListener('resize', schedule);
    vv.addEventListener('scroll', schedule);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener('resize', schedule);
      vv.removeEventListener('scroll', schedule);
    };
  }, [ref]);
}

// Hintergrund festhalten, solange der Chat offen ist (chat.css: overflow und
// overscroll an html/body). Bewusst ohne position: fixed am body: Das verschiebt
// auf dem iPhone die Seite, und der erste Tipp ins Eingabefeld ginge verloren.
function useScrollLock() {
  React.useLayoutEffect(() => {
    // iOS schiebt die Seite beim Tippen; danach wieder an dieselbe Stelle.
    const y = window.scrollY || 0;
    document.documentElement.classList.add('chat-open');
    document.body.classList.add('chat-open');
    return () => {
      document.documentElement.classList.remove('chat-open');
      document.body.classList.remove('chat-open');
      window.scrollTo(0, y);
    };
  }, []);
}

function chatClock(iso) {
  return PTi18n.time(iso, { hour: '2-digit', minute: '2-digit' });
}

// Langes Drücken öffnet das Menü (Finger bewegt sich nicht, Liste scrollt nicht).
// Rechtsklick tut dasselbe; Enter/Leertaste für die Tastatur.
function useLongPress(onLong) {
  const timer = React.useRef(0);
  const start = React.useRef(null);
  const cancel = (e) => {
    clearTimeout(timer.current);
    timer.current = 0;
    e?.currentTarget?.classList?.remove('is-pressing');
  };
  return {
    onPointerDown(e) {
      if (e.button > 0) return;
      const el = e.currentTarget;
      start.current = { x: e.clientX, y: e.clientY };
      el.classList.add('is-pressing');
      timer.current = setTimeout(() => {
        timer.current = 0;
        el.classList.remove('is-pressing');
        chatHaptic();
        onLong();
      }, CHAT_LONG_PRESS_MS);
    },
    onPointerMove(e) {
      if (!timer.current || !start.current) return;
      if (Math.abs(e.clientX - start.current.x) > 8 || Math.abs(e.clientY - start.current.y) > 8) cancel(e);
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu(e) { e.preventDefault(); cancel(e); onLong(); },
    onKeyDown(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onLong(); } },
  };
}

// ─── Eine Nachricht ─────────────────────────────────────────────────────────
// memo: Beim Tippen und bei neuen Nachrichten rendern nur geänderte Zeilen neu.
const ChatMessage = React.memo(function ChatMessage({ r, revealed, onAction, onReveal, onRetry, onDiscard }) {
  const m = r.m;
  const press = useLongPress(() => onAction(m));
  const name = PTPeople.firstNameOf(m.user_id);
  const hidden = r.hidden && !revealed;
  let bubble;
  if (r.deleted) {
    bubble = (
      <div className="chat-bubble is-deleted">
        <span className="chat-text">{tr('Nachricht gelöscht')}</span>
      </div>
    );
  } else if (hidden) {
    bubble = (
      <button type="button" className="chat-bubble is-hidden" onClick={() => onReveal(m.id)}>
        <span className="chat-text">{tr('Nachricht einer blockierten Person · anzeigen')}</span>
      </button>
    );
  } else {
    const interactive = !m.pending && !m.failed;
    bubble = (
      <div className={`chat-bubble${m.pending ? ' is-pending' : ''}${m.failed ? ' is-failed' : ''}`}
        {...(interactive ? press : {})}
        role={interactive ? 'button' : undefined} tabIndex={interactive ? 0 : undefined}
        aria-label={tr('{name} um {time}: {text}', { name: r.mine ? tr('Du') : name, time: chatClock(m.created_at), text: m.body })}>
        <span className="chat-text">{m.body}</span>
        <span className="chat-time" aria-hidden="true">{m.pending ? tr('sendet …') : chatClock(m.created_at)}</span>
      </div>
    );
  }
  return (
    <div className={`chat-row${r.mine ? ' is-mine' : ''}${r.first ? ' is-first' : ''}${r.last ? ' is-last' : ''}`}>
      {!r.mine && <div className="chat-ava">{r.last && <Avatar userId={m.user_id} size={28} />}</div>}
      <div className="chat-col">
        {!r.mine && r.first && <div className="chat-name">{name}</div>}
        {bubble}
        {m.failed && (
          <div className="chat-failed">
            {tr('Nicht gesendet.')}{' '}
            <button type="button" onClick={() => onRetry(m)}>{tr('Nochmal')}</button>
            {' · '}
            <button type="button" onClick={() => onDiscard(m)}>{tr('Verwerfen')}</button>
          </div>
        )}
      </div>
    </div>
  );
}, (a, b) => a.r.m === b.r.m && a.r.first === b.r.first && a.r.last === b.r.last && a.r.hidden === b.r.hidden
  && a.r.mine === b.r.mine && a.revealed === b.revealed && a.onAction === b.onAction && a.onReveal === b.onReveal
  && a.onRetry === b.onRetry && a.onDiscard === b.onDiscard);

// ─── Eingabe ────────────────────────────────────────────────────────────────
// Eigener Zustand: Tippen rendert nur dieses Feld neu, nicht den Verlauf.
// Entwürfe je Challenge liegen in draftsRef. Das Feld wächst mit dem Text
// (auch bei eingefügtem Text, Vorschlag oder Wechsel der Challenge).
const ChatComposer = React.forwardRef(function ChatComposer({ cid, name, draftsRef, onSend, onFocusChange }, ref) {
  const inputRef = React.useRef(null);
  const [value, setValue] = React.useState(() => draftsRef.current[cid] || '');
  React.useEffect(() => { setValue(draftsRef.current[cid] || ''); }, [cid]);
  const update = (v) => { draftsRef.current[cid] = v; setValue(v); };
  React.useImperativeHandle(ref, () => ({
    setText(v) { update(v); inputRef.current?.focus(); },
    focus() { inputRef.current?.focus(); },
    blur() { inputRef.current?.blur(); },
    isFocused() { return document.activeElement === inputRef.current; },
  }));
  React.useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const border = el.offsetHeight - el.clientHeight;
    const want = el.scrollHeight + border;
    el.style.height = `${Math.min(want, CHAT_INPUT_MAX)}px`;
    el.style.overflowY = want > CHAT_INPUT_MAX ? 'auto' : 'hidden';
  }, [value]);

  const submit = () => {
    if (PTChat.check(value) === 'long') { onSend(null, 'long'); return; }
    if (PTChat.check(value) !== 'ok') return;
    const text = value;
    update('');
    onSend(text);
  };
  const length = Array.from(value).length;
  const canSend = PTChat.check(value) === 'ok';
  return (
    <form className="chat-compose" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <textarea ref={inputRef} className="chat-input" rows={1} value={value}
        maxLength={PTChat.MAX_LEN * 2 + 50 /* UTF-16: Emojis zählen hier doppelt */}
        placeholder={tr('Nachricht an {name}', { name })}
        aria-label={tr('Nachricht schreiben')}
        enterKeyHint="enter"
        onChange={(e) => update(e.target.value)}
        onFocus={() => onFocusChange?.(true)}
        onBlur={() => onFocusChange?.(false)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } }} />
      {length > PTChat.MAX_LEN - 100 && (
        <span className={`chat-count mono${length > PTChat.MAX_LEN ? ' is-over' : ''}`}>{PTChat.MAX_LEN - length}</span>
      )}
      {/* Fokus bleibt im Feld, die Tastatur bleibt offen (wie bei WhatsApp). */}
      <button type="submit" className="chat-send" disabled={!canSend} aria-label={tr('Senden')}
        onMouseDown={(e) => e.preventDefault()}
        onTouchEnd={(e) => { e.preventDefault(); if (canSend) submit(); }}>
        <Icon name="send" size={20} strokeWidth={2.2} />
      </button>
    </form>
  );
});

// ─── Vollbild ───────────────────────────────────────────────────────────────
function ChatScreen({ api, me, comps, initialId, overview = [], onRefresh, onClose, onToast }) {
  const rootRef = React.useRef(null);
  const listRef = React.useRef(null);
  const contentRef = React.useRef(null);
  const composerRef = React.useRef(null);
  const draftsRef = React.useRef({});
  useVisualViewport(rootRef);
  useScrollLock();

  const [activeId, setActiveId] = React.useState(initialId || comps[0]?.id);
  // Push-Tap auf eine andere Challenge, während der Chat offen ist: dorthin wechseln
  React.useEffect(() => { if (initialId) setActiveId(initialId); }, [initialId]);
  const active = comps.find(c => c.id === activeId) || comps[0];
  const cidRef = React.useRef(active?.id);
  cidRef.current = active?.id;
  const [byComp, setByComp] = React.useState({}); // cid → { list, more, loaded }
  const [members, setMembers] = React.useState({}); // cid → Mitglieder
  const [error, setError] = React.useState('');
  const [actionFor, setActionFor] = React.useState(null);
  const [newBelow, setNewBelow] = React.useState(0);
  const [far, setFar] = React.useState(false); // weit oben → ↓-Knopf
  const [revealed, setRevealed] = React.useState({});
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
  const state = byComp[active?.id] || { list: [], more: false, loaded: false };
  const moreRef = React.useRef(false);
  moreRef.current = state.loaded && state.more;
  const ov = overview.find(o => o.competition_id === active?.id);
  const [muted, setMuted] = React.useState(!!ov?.muted);
  React.useEffect(() => { setMuted(!!ov?.muted); }, [active?.id, ov?.muted]);
  const myRole = (members[active?.id] || []).find(m => m.user_id === me)?.role;
  const activeMembers = (members[active?.id] || []).filter(m => !m.left_at);

  // Tastatur: Eingabe-Leiste von iOS („^ v ✓“) im Chat ausblenden; Zustand als
  // Klasse (unten kein Abstand für den Home-Balken, solange sie offen ist).
  const setKeyboard = React.useCallback((open) => {
    rootRef.current?.classList.toggle('is-keyboard', !!open);
  }, []);
  React.useEffect(() => {
    const K = chatKeyboard();
    if (!K) return;
    const handles = [];
    let alive = true;
    try { K.setAccessoryBarVisible?.({ isVisible: false }); } catch (e) {}
    (async () => {
      try {
        for (const [evt, open] of [['keyboardWillShow', true], ['keyboardWillHide', false]]) {
          const h = await K.addListener(evt, () => setKeyboard(open));
          if (alive) handles.push(h); else h?.remove?.();
        }
      } catch (e) {}
    })();
    return () => {
      alive = false;
      handles.forEach(h => h?.remove?.());
      try { K.setAccessoryBarVisible?.({ isVisible: true }); } catch (e) {}
    };
  }, [setKeyboard]);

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

  // ── Scrollen ───────────────────────────────────────────────────────────
  // Die Liste ist von unten verankert (chat.css: flex-direction column-reverse).
  // scrollTop 0 heißt „ganz unten“, nach oben wird er negativ. Dadurch hält der
  // Browser selbst die neueste Nachricht unten, wenn die Liste kleiner wird
  // (Tastatur, mehrzeilige Eingabe) und wenn oben Ältere dazukommen.
  const fromBottom = () => {
    const el = listRef.current;
    return el ? Math.max(0, -el.scrollTop) : 0;
  };
  const stickRef = React.useRef(true); // unten? (für „n neue Nachrichten“)
  const farRef = React.useRef(false);
  const toBottom = React.useCallback((smooth = false) => {
    const el = listRef.current;
    stickRef.current = true;
    setNewBelow(0);
    if (!el) return;
    if (smooth) el.scrollTo({ top: 0, behavior: 'smooth' });
    else el.scrollTop = 0;
  }, []);
  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const dist = fromBottom();
    stickRef.current = dist < CHAT_NEAR_BOTTOM;
    const isFar = dist > CHAT_FAB_DISTANCE;
    if (isFar !== farRef.current) { farRef.current = isFar; setFar(isFar); }
    if (stickRef.current) setNewBelow(n => (n ? 0 : n));
    // Oben angekommen: Ältere nachladen (Abstand zum oberen Ende)
    if (el.scrollHeight - el.clientHeight - dist < 300 && moreRef.current) loadOlderRef.current();
  };
  // Nach unten ziehen schließt die Tastatur (wie bei WhatsApp)
  const touchY = React.useRef(null);
  const listTouch = {
    onTouchStart(e) { touchY.current = e.touches[0]?.clientY ?? null; },
    onTouchMove(e) {
      if (touchY.current == null || !composerRef.current?.isFocused()) return;
      if ((e.touches[0]?.clientY ?? 0) - touchY.current > 24) { composerRef.current.blur(); touchY.current = null; }
    },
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
    toBottom();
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

  // Unten kommt etwas dazu, während man weiter oben liest: Ansicht festhalten
  // (sonst rückte der Text um die Höhe der neuen Nachricht nach oben). Wer unten
  // ist, bleibt durch column-reverse ohnehin unten; Ältere oben verschieben nichts.
  const rows = React.useMemo(() => PTChat.rows(state.list, { me, isBlocked }), [state.list, me, isBlocked]);
  const lastIdRef = React.useRef(null);
  const heightRef = React.useRef(0);
  React.useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const lastId = state.list[state.list.length - 1]?.id || null;
    const grew = el.scrollHeight - heightRef.current;
    if (lastIdRef.current && lastId !== lastIdRef.current && grew > 0 && !stickRef.current) {
      el.scrollTop -= grew;
    }
    lastIdRef.current = lastId;
    heightRef.current = el.scrollHeight;
  }, [rows]);
  React.useLayoutEffect(() => { lastIdRef.current = null; heightRef.current = 0; }, [active?.id]);

  // Live: neue und gelöschte Nachrichten (App.jsx leitet Realtime weiter)
  React.useEffect(() => {
    const onRow = (e) => {
      const row = e.detail;
      if (!row?.competition_id) return;
      const here = row.competition_id === cidRef.current;
      if (here && row.user_id === me) stickRef.current = true;
      setByComp(prev => {
        const cur = prev[row.competition_id];
        if (!cur) return prev; // noch nicht geöffnet: lädt beim Öffnen
        return { ...prev, [row.competition_id]: { ...cur, list: PTChat.merge(cur.list, row) } };
      });
      if (!here) return;
      if (!stickRef.current && !row.deleted_at && row.user_id !== me) setNewBelow(n => n + 1);
      if (row.user_id !== me) markRead(row.competition_id);
    };
    window.addEventListener('pt:chat-row', onRow);
    return () => window.removeEventListener('pt:chat-row', onRow);
  }, [me, markRead]);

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

  // Ältere Nachrichten: automatisch, sobald man oben ankommt. Die sichtbare
  // Stelle bleibt dank column-reverse von selbst stehen.
  const loadingOlder = React.useRef(false);
  async function loadOlder() {
    const cid = active.id;
    const first = state.list.find(m => !m.pending);
    if (!first || loadingOlder.current) return;
    loadingOlder.current = true;
    try {
      const older = await api.listChat(cid, { before: first.created_at, limit: PTChat.PAGE });
      setByComp(prev => ({ ...prev, [cid]: { ...prev[cid], list: PTChat.merge(prev[cid]?.list, older), more: older.length >= PTChat.PAGE } }));
    } catch (e) { onToast?.(tr('Chat konnte nicht geladen werden.')); }
    finally { loadingOlder.current = false; }
  }
  const loadOlderRef = React.useRef(loadOlder);
  loadOlderRef.current = loadOlder;

  const putRow = React.useCallback((cid, row) => {
    setByComp(prev => ({ ...prev, [cid]: { ...(prev[cid] || { more: false, loaded: true }), list: PTChat.merge(prev[cid]?.list, row) } }));
  }, []);

  const send = React.useCallback(async (text, problem, retryOf = null) => {
    if (problem === 'long') { onToast?.(tr('Die Nachricht ist zu lang (höchstens 1000 Zeichen).')); return; }
    const cid = cidRef.current;
    const body = PTChat.clean(text);
    if (!cid || !body) return;
    const tempId = retryOf || `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const temp = { id: tempId, competition_id: cid, user_id: me, body, created_at: new Date().toISOString(), pending: true, failed: false };
    toBottom();
    putRow(cid, temp);
    chatHaptic();
    try {
      const row = await api.sendChat(cid, body);
      putRow(cid, { ...row, tempId, pending: false, failed: false });
      markRead(cid);
    } catch (e) {
      putRow(cid, { ...temp, pending: false, failed: true });
      onToast?.(PTChat.errorText(e));
    }
  }, [api, me, markRead, onToast, putRow, toBottom]);

  const onRetry = React.useCallback((m) => send(m.body, null, m.id), [send]);
  const onDiscard = React.useCallback((m) => {
    setByComp(prev => ({ ...prev, [m.competition_id]: { ...prev[m.competition_id], list: prev[m.competition_id].list.filter(x => x.id !== m.id) } }));
  }, []);
  const onAction = React.useCallback((m) => { composerRef.current?.blur(); setActionFor(m); }, []);
  const onReveal = React.useCallback((id) => setRevealed(v => ({ ...v, [id]: true })), []);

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
      putRow(m.competition_id, row);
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

  const othersCount = Math.max(0, activeMembers.length - 1);
  const memberLine = activeMembers.length
    ? activeMembers.slice(0, 4).map(m => (m.user_id === me ? tr('Du') : PTPeople.firstNameOf(m.user_id))).join(', ')
      + (activeMembers.length > 4 ? ` +${activeMembers.length - 4}` : '')
    : '';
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

      <div className="chat-list" ref={listRef} onScroll={onScroll} {...listTouch}>
        <div className="chat-content" ref={contentRef}>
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
                <button type="button" className="chat-suggest" onClick={() => composerRef.current?.setText(suggestion)}>
                  {suggestion}
                </button>
              )}
            </div>
          )}
          {rows.map(r => (r.type === 'day'
            ? <div key={r.key} className="chat-day"><span>{r.label}</span></div>
            : <ChatMessage key={r.key} r={r} revealed={!!revealed[r.m.id]}
                onAction={onAction} onReveal={onReveal} onRetry={onRetry} onDiscard={onDiscard} />))}
        </div>
      </div>

      {far && (
        <button type="button" className="chat-fab" onClick={() => toBottom(true)}
          aria-label={newBelow > 0 ? trn(newBelow, '{n} neue Nachricht', '{n} neue Nachrichten') : tr('Zu den neuesten Nachrichten')}>
          <Icon name="down" size={22} strokeWidth={2.5} />
          {newBelow > 0 && <span className="chat-fab-count">{newBelow > 99 ? '99+' : newBelow}</span>}
        </button>
      )}
      {!far && newBelow > 0 && (
        <button type="button" className="chat-new-pill" onClick={() => toBottom(true)}>
          ↓ {trn(newBelow, '{n} neue Nachricht', '{n} neue Nachrichten')}
        </button>
      )}

      <ChatComposer ref={composerRef} cid={active.id} name={active.name} draftsRef={draftsRef}
        onSend={send}
        onFocusChange={(f) => { if (!chatKeyboard()) setKeyboard(f && 'ontouchstart' in window); }} />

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
