import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ArrowLeft, ChevronRight, Crown, ListOrdered, Skull, Trash2, Undo2 } from 'lucide-preact';
import { SPECIALS, dartLabel, points, type Dart, type Special } from '../engine/board';
import { checkouts } from '../engine/checkout';
import { CLASSES, SKILLS, type SkillId } from '../engine/dartpg-data';
import { castNeeds, castState } from '../engine/dartpg';
import { CRICKET, addAction, canUndo, isHole8Check, newLeg, nextOrder, outFor, replaceDart, replay, undo, type LegResult, type MatchView } from '../engine/match';
import { detectTurn, isBlank, littler, schnapszahl } from '../engine/specials';
import { average, computeStats } from '../engine/stats';
import { MODE_NAMES, OUT_NAMES, isDart, type Action, type Cast, type Match, type RedoVia } from '../engine/types';
import { db, profile, remove, save, useDb, viewOf } from '../store';
import { Avatar, Page, Sheet, Stepper, back, go, num, pct, swap } from './bits';
import { announce, blankEffect, celebrate, dartEffect } from './effects';
import { Pad } from './Pad';
import { newTitles } from './Player';
import { BullSheet, startMatch } from './Setup';

export const describe = (m: Match) => {
  const c = m.cfg;
  const what = c.mode === 'x01' ? `${c.start} ${OUT_NAMES[c.out]}` : MODE_NAMES[c.mode];
  return `${what}, ${c.sets > 1 ? `${c.sets} Gewinnsätze à ` : ''}${c.legs} ${c.legs === 1 ? 'Gewinnleg' : 'Gewinnlegs'}`;
};

/** Stand eines laufenden Matches in einer Zeile, für die Liste der gespeicherten Spiele. */
export const standing = (m: Match) => {
  const v = viewOf(m);
  const many = m.cfg.legs > 1 || m.cfg.sets > 1;
  return m.legs[0].order.map((p) => {
    const n = v.leg.score[p];
    const now = m.cfg.mode === 'atc' ? (n > 20 ? 'Bull' : n) : m.cfg.mode === 'killer' ? `${n} Leben` : n;
    return `${profile(p).name} ${now}${many ? ` (${m.cfg.sets > 1 ? `${v.sets[p]}:` : ''}${v.setLegs[p]})` : ''}`;
  }).join(', ');
};

const REDO: Record<RedoVia, string> = {
  fortitude: 'Abpraller wiederholen', convergence: 'Überworfenen Dart wiederholen', chronoshift: 'Wiederholen (Chronoshift)',
  temporal: 'Wiederholen (5 MP)', second: 'Second Chance (4 MP)',
};

function Score({ m, v, p, compact }: { m: Match; v: MatchView; p: string; compact: boolean }) {
  const leg = v.leg;
  const active = leg.current === p && !leg.winner;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (active) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [active]);
  const mine = leg.turns.filter((t) => t.p === p);
  const last = [...mine].reverse().find((t) => !t.open);
  const pts = mine.reduce((s, t) => ({ points: s.points + t.scored, darts: s.darts + (t.bust ? 3 : t.darts.length) }), { points: 0, darts: 0 });
  const mode = m.cfg.mode;
  const dead = mode === 'killer' && leg.score[p] <= 0;
  const hero = m.cfg.heroes[p];
  const big = mode === 'atc' ? (leg.score[p] > 21 ? '✓' : leg.score[p] === 21 ? 'Bull' : leg.score[p]) : leg.score[p];
  return (
    <div ref={ref} class={`score${active ? ' on' : ''}${dead ? ' dead' : ''}${compact ? ' compact' : ''}`} aria-current={active ? 'true' : undefined}>
      <div class="who"><Avatar id={p} size={compact ? 32 : 36} /><b>{profile(p).name}</b>
        {mode === 'killer' && leg.killer[p] && !dead && <Skull size={20} aria-label="Killer" />}
        <span class="won">{m.cfg.sets > 1 && <i title="Sätze">{v.sets[p]}</i>}{(m.cfg.legs > 1 || m.cfg.sets > 1) && <i class="l" title="Legs">{v.setLegs[p]}</i>}</span></div>
      <output class="rest">{big}</output>
      <div class="sub">
        {mode === 'killer' ? <>Zahl {leg.numbers[p]}, {dead ? 'ausgeschieden' : `noch ${leg.score[p]} Leben`}</>
          : mode === 'dartpg' && hero ? <span class="mana"><em style={{ width: `${(100 * (leg.mana[p] ?? 0)) / CLASSES[hero.cls].maxMp}%` }} /><b>{CLASSES[hero.cls].name}</b><b>{leg.mana[p]}/{CLASSES[hero.cls].maxMp} MP</b></span>
            : last ? <><b class={last.bust ? 'bust' : ''}>{last.bust ? 'Überworfen' : mode === 'x01' ? last.scored : `${last.scored} Treffer`}</b> <span class="darts">{last.darts.map(dartLabel).join(' ')}</span></> : 'Noch kein Wurf'}
      </div>
      {mode === 'x01' && !compact && <div class="sub">Ø {pts.darts ? num(average(pts)) : '–'}</div>}
    </div>
  );
}

function CricketTable({ m, v, order }: { m: Match; v: MatchView; order: string[] }) {
  const { leg } = v;
  return (
    <table class="cricket">
      <thead><tr><td />{order.map((p) => <th key={p} scope="col" class={leg.current === p && !leg.winner ? 'on' : ''}>
        <span><Avatar id={p} size={24} />{profile(p).name}</span><b>{leg.score[p]}</b>
        {(m.cfg.legs > 1 || m.cfg.sets > 1) && <small>{m.cfg.sets > 1 && `Sätze ${v.sets[p]}, `}Legs {v.setLegs[p]}</small>}</th>)}</tr></thead>
      <tbody>{CRICKET.map((n) => {
        const shut = order.every((p) => (leg.marks[p][n] ?? 0) >= 3);
        return <tr key={n} class={shut ? 'shut' : ''}><th scope="row">{n === 25 ? 'Bull' : n}</th>
          {order.map((p) => { const k = leg.marks[p][n] ?? 0; return <td key={p} class={k >= 3 ? 'full' : ''} aria-label={`${k} von 3`}>{['', '/', 'X', 'Ⓧ'][k]}</td>; })}</tr>;
      })}</tbody>
    </table>
  );
}

function SpecialSheet({ onPick, onClose }: { onPick: (d: Dart) => void; onClose: () => void }) {
  const [hole, setHole] = useState(false);
  if (hole) return (
    <Sheet title="Loch welcher Zahl?" onClose={onClose}>
      <div class="holes">{Array.from({ length: 20 }, (_, i) => i + 1).map((n) => <button key={n} onClick={() => onPick({ s: 0, m: 1, x: 'hole', n })}>{n}</button>)}</div>
    </Sheet>
  );
  return (
    <Sheet title="Spezialwurf" onClose={onClose}>
      <p class="hint">Zählt 0 Punkte und landet in der Statistik.</p>
      <div class="pick">{(Object.keys(SPECIALS) as Special[]).map((x) => <button key={x} onClick={() => (x === 'hole' ? setHole(true) : onPick({ s: 0, m: 1, x }))}><span>{SPECIALS[x]}</span></button>)}</div>
    </Sheet>
  );
}

const SURE = ['Beide Darts stecken in den Löchern der 8?', 'Und es waren wirklich 16 Rest?', 'Haben es alle gesehen? Dann zählt es als Check.'];
function HoleCheck({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  const [i, setI] = useState(0);
  return (
    <Sheet title="8er-Loch-Check" onClose={onNo} must>
      <p>{SURE[i]}</p>
      <button class="primary" key={i} onClick={() => (i < 2 ? setI(i + 1) : onYes())}>Ja ({i + 1} von 3)</button>
      <button class="quiet" onClick={onNo}>Nein, zählt als 0</button>
    </Sheet>
  );
}

/** Alle Aufnahmen des Matches, jeder Dart lässt sich korrigieren. */
function Log({ m, v, onClose }: { m: Match; v: MatchView; onClose: () => void }) {
  const [li, setLi] = useState(v.legs.length - 1);
  const [sel, setSel] = useState<{ t: number; i: number; old?: Dart }>();
  const [ask, setAsk] = useState<{ match: Match; dropped: number }>();
  const [special, setSpecial] = useState(false);
  const leg = v.legs[li];
  const apply = (d: Dart) => {
    const r = replaceDart(m, li, sel!.t, sel!.i, d);
    if (r.dropped) setAsk(r);
    else { save('matches', r.match); setSel(undefined); }
  };
  if (ask) return (
    <Sheet title="Spielverlauf ändert sich" onClose={() => setAsk(undefined)}>
      <p>Mit dieser Korrektur passen {ask.dropped === 1 ? 'ein späterer Dart' : `${ask.dropped} spätere Darts`} nicht mehr zum Spiel und {ask.dropped === 1 ? 'wird' : 'werden'} entfernt. Stand, Sieger und Statistik werden neu berechnet.</p>
      <button class="primary" onClick={() => { save('matches', ask.match); onClose(); }}>Korrigieren und Darts entfernen</button>
      <button class="quiet" onClick={() => setAsk(undefined)}>Abbrechen</button>
    </Sheet>
  );
  if (sel && special) return <SpecialSheet onClose={() => setSpecial(false)} onPick={(d) => { setSpecial(false); apply(d); }} />;
  if (sel) return (
    <Sheet title={sel.old ? `Statt ${dartLabel(sel.old)}` : 'Fehlender Dart'} onClose={() => setSel(undefined)}>
      <Pad layout={db.settings.pad} onDart={apply} onSpecial={() => setSpecial(true)} />
    </Sheet>
  );
  return (
    <Sheet title="Alle Würfe" onClose={onClose}>
      {v.legs.length > 1 && <label class="field"><span>Leg</span><select value={li} onChange={(e) => setLi(Number(e.currentTarget.value))}>
        {v.legs.map((l, i) => <option key={i} value={i}>{m.cfg.sets > 1 ? `Satz ${v.setOf[i] + 1}, ` : ''}Leg {i + 1}{l.winner ? ` (${profile(l.winner).name})` : ''}</option>)}
      </select></label>}
      <p class="hint">Tippe auf einen Dart, um ihn zu korrigieren.</p>
      {!leg.turns.length && <p class="empty">In diesem Leg wurde noch nicht geworfen.</p>}
      <ol class="log">
        {leg.turns.map((t, ti) => {
          const raw = leg.clean.turns[ti].a;
          return (
            <li key={ti}>
              <Avatar id={t.p} size={28} />
              <span class="slots">{raw.map((a, i) => isDart(a)
                ? <button key={i} onClick={() => setSel({ t: ti, i, old: a })}>{dartLabel(a)}</button>
                : 'cast' in a ? <em key={i}>{a.cast === 'fury' ? 'Fury' : SKILLS[a.cast].name}{a.v ? ` ${a.v}` : ''}</em> : 'redo' in a ? <em key={i}>wiederholt</em> : null)}
                {m.cfg.mode !== 'dartpg' && !t.open && !t.bust && !t.won && raw.length < 3 && <button onClick={() => setSel({ t: ti, i: raw.length })} aria-label="Fehlenden Dart ergänzen">+</button>}
              </span>
              <span class={'sum' + (t.bust ? ' bust' : '')}>{t.bust ? 'Überw.' : t.scored}{(m.cfg.mode === 'x01' || m.cfg.mode === 'dartpg') && <small>{t.after}</small>}</span>
              {t.notes.length > 0 && <small class="note">{t.notes.join('. ')}</small>}
            </li>
          );
        }).reverse()}
      </ol>
    </Sheet>
  );
}

function Summary({ m, v }: { m: Match; v: MatchView }) {
  const rows = [...m.players].sort((a, b) => +(b === v.winner) - +(a === v.winner) || v.sets[b] - v.sets[a] || v.legWins[b] - v.legWins[a])
    .map((p) => ({ p, s: computeStats([m], p, viewOf) }));
  const x = m.cfg.mode === 'x01';
  return (
    <div class="scroll"><table class="data">
      <thead><tr><th>Spieler</th>{m.cfg.sets > 1 && <th>Sätze</th>}<th>Legs</th>{x ? <><th>Average</th><th>First 9</th><th>Check-out</th><th>100+</th><th>140+</th><th>180</th></> : <><th>Darts</th>{m.cfg.mode === 'cricket' && <th>MPR</th>}</>}</tr></thead>
      <tbody>{rows.map(({ p, s }) => (
        <tr key={p}><th scope="row">{profile(p).name}{p === v.winner && <Crown size={16} aria-label="Sieger" />}</th>{m.cfg.sets > 1 && <td>{v.sets[p]}</td>}<td>{v.legWins[p]}</td>
          {x ? <><td>{num(average(s.x01), 2)}</td><td>{num(average(s.first9), 2)}</td><td>{pct(s.checkout)}</td><td>{s.over[100]}</td><td>{s.over[140]}</td><td>{s.over[180]}</td></>
            : <><td>{s.darts}</td>{m.cfg.mode === 'cricket' && <td>{num(s.mpr.rounds ? s.mpr.marks / s.mpr.rounds : undefined, 2)}</td>}</>}</tr>
      ))}</tbody>
    </table></div>
  );
}

function Finished({ m, v }: { m: Match; v: MatchView }) {
  const [log, setLog] = useState(false);
  const [sure, setSure] = useState(false);
  // Nur beim neuesten Match, sonst wären alle später verdienten Titel falsch zugeordnet
  const fresh = useMemo(() => (db.matches.some((x) => (x.done ?? 0) > m.done!) ? [] : newTitles(m)), [m]);
  const again = () => {
    const base = m.legs[0].order;
    swap('game-' + startMatch(m.cfg, [...base.slice(1), base[0]]));
  };
  return (
    <Page title={`${profile(v.winner!).name} gewinnt`} foot={m.tour
      ? <button class="primary" onClick={() => swap('tour-' + m.tour!.id)}>Zum Turnier</button>
      : <><button class="primary" onClick={again}>Revanche</button><button onClick={() => swap('home')}>Menü</button></>}>
      <p class="hint">{describe(m)}</p>
      {fresh.length > 0 && <section><h2>Neue Titel</h2><ul class="rows">{fresh.map((t) => <li key={t.p + t.name}><button onClick={() => go('player-' + t.p)}><Avatar id={t.p} /><span>{t.name}<small>{profile(t.p).name}</small></span><ChevronRight /></button></li>)}</ul></section>}
      <Summary m={m} v={v} />
      <div class="actions">
        <button onClick={() => setLog(true)}><ListOrdered size={20} />Würfe ansehen und korrigieren</button>
        <button onClick={() => save('matches', undo(m))}><Undo2 size={20} />Letzten Dart zurücknehmen</button>
        <button class="danger" onClick={() => { if (!sure) return setSure(true); remove('matches', m.id); back(); }}><Trash2 size={20} />{sure ? 'Wirklich löschen?' : 'Match löschen'}</button>
      </div>
      {log && <Log m={m} v={v} onClose={() => setLog(false)} />}
    </Page>
  );
}

function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    const get = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (gone) void l.release(); else lock = l;
      } catch { /* nicht überall erlaubt */ }
    };
    void get();
    document.addEventListener('visibilitychange', get);
    return () => { gone = true; document.removeEventListener('visibilitychange', get); void lock?.release(); };
  }, []);
}

function CastPrompt({ id, onDone, onClose }: { id: Cast['cast']; onDone: (v: number) => void; onClose: () => void }) {
  const need = castNeeds(id);
  const [n, setN] = useState(need === 'total' ? 60 : -5);
  const s = id === 'fury' ? { name: 'Fury', text: CLASSES.berserker.text } : SKILLS[id];
  return (
    <Sheet title={s.name} onClose={onClose}>
      <p class="hint">{s.text}</p>
      {need === 'field' ? <div class="holes">{[...Array.from({ length: 20 }, (_, i) => i + 1), 25].map((k) => <button key={k} onClick={() => onDone(k)}>{k === 25 ? 'Bull' : k}</button>)}</div>
        : need === 'delta' ? <div class="holes">{[-5, -4, -3, -2, -1, 1, 2, 3, 4, 5].map((k) => <button key={k} onClick={() => onDone(k)}>{k > 0 ? '+' : ''}{k}</button>)}</div>
          : <><Stepper label="Zielpunktzahl" value={n} min={21} max={180} onChange={setN} /><button class="primary" onClick={() => onDone(n)}>Ansagen</button></>}
    </Sheet>
  );
}

function Skills({ leg, act }: { leg: LegResult; act: (a: Action) => void }) {
  const [ask, setAsk] = useState<{ id: Cast['cast']; late: boolean }>();
  const { st, turn } = leg.pg!;
  const p = leg.current;
  const h = st.heroes[p];
  const ids: (SkillId | 'fury')[] = [...(h.cls === 'berserker' ? ['fury' as const] : []), ...h.skills.filter((s) => s !== 'second')];
  const cast = (id: Cast['cast'], late: boolean, v?: number) => act({ cast: id, ...(v !== undefined ? { v } : {}), ...(late ? { late: 1 as const } : {}) });
  const curses = st.curses.filter((c) => c.by !== p);
  const waiting = turn.pending.map((x) => (x === 'fury' ? 'Fury' : SKILLS[x].name) + (turn.pendingField ? ` auf ${turn.pendingField === 25 ? 'Bull' : turn.pendingField}` : ''));
  return (
    <div class="skills">
      {(waiting.length > 0 || curses.length > 0 || turn.foresight) && <p>
        {waiting.length > 0 && <>Nächster Dart: {waiting.join(', ')}. </>}
        {turn.foresight && <>Ziel: {turn.foresight}. </>}
        {curses.length > 0 && <span class="bust">Verflucht: {curses.map((c) => (c.field === 25 ? 'Bull' : c.field)).join(', ')}</span>}
      </p>}
      <div class="castrow">
        {ids.map((id) => {
          const s = castState(st, p, turn, id);
          const info = id === 'fury' ? { name: 'Fury', mp: 0, text: CLASSES.berserker.text } : SKILLS[id];
          const why = { ok: '', late: 'Hindsight', used: 'aktiv', mana: `kostet ${info.mp} MP`, timing: id !== 'fury' && SKILLS[id].kind === 'setup' ? 'nur vor Dart 1' : 'vor dem Wurf' }[s];
          return <button key={id} title={info.text} class={s === 'used' ? 'used' : ''} disabled={s !== 'ok' && s !== 'late'}
            onClick={() => (castNeeds(id) ? setAsk({ id, late: s === 'late' }) : cast(id, s === 'late'))}><b>{info.name}</b><small>{why || (info.mp ? `${info.mp} MP` : 'frei')}</small></button>;
        })}
        {turn.redo.map((r) => <button key={r} class="redo" onClick={() => act({ redo: r })}><b>{REDO[r]}</b></button>)}
      </div>
      {turn.finished && <button class="primary" onClick={() => act({ end: 1 })}>{turn.won ? 'Check bestätigen' : turn.bust ? 'Überworfen, weiter' : `${turn.scored} Punkte, weiter`}</button>}
      {ask && <CastPrompt id={ask.id} onClose={() => setAsk(undefined)} onDone={(v) => { setAsk(undefined); cast(ask.id, ask.late, v); }} />}
    </div>
  );
}

export function Game({ id }: { id: string }) {
  useDb();
  useWakeLock();
  const m = db.matches.find((x) => x.id === id);
  const [log, setLog] = useState(false);
  const [special, setSpecial] = useState(false);
  const [hole, setHole] = useState<Dart>();
  const [bull, setBull] = useState(false);
  const [quit, setQuit] = useState(false);
  /** Der Effekt des Siegwurfs läuft noch, das Ergebnisfenster wartet so lange */
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (!hold) return;
    const t = setTimeout(() => setHold(false), 2600);
    return () => clearTimeout(t);
  }, [hold]);
  if (!m) return <Page title="Spiel"><p class="empty">Dieses Match gibt es nicht mehr.</p></Page>;
  const v = viewOf(m);
  if (m.done && v.winner) return <Finished m={m} v={v} />;
  const leg = v.leg;
  const order = m.legs[m.legs.length - 1].order;
  const { mode } = m.cfg;
  const pg = leg.pg?.turn;
  const last = leg.turns[leg.turns.length - 1];

  const keep = (x: Match) => save('matches', { ...x, last: Date.now() });
  const act = (...list: Action[]) => {
    const next = list.reduce((x, a) => addAction(x, a), m);
    if (next === m) return;
    const nv = replay(next);
    const nl = nv.leg;
    const p = leg.current;
    const open = leg.turns[leg.turns.length - 1]?.open;
    const at = leg.turns.length - (open ? 1 : 0);
    const thrown = open ? leg.turns[at].darts.length : 0;
    const t = nl.turns[at];
    keep(next);
    react(list, nl, t, thrown, p);
    if (nl.winner && !leg.winner) announce(profile(nl.winner).name, !!nv.winner);
  };
  const react = (list: Action[], nl: LegResult, t: LegResult['turns'][number] | undefined, thrown: number, p: string) => {
    const a = list[list.length - 1];
    if (!t || !isDart(a)) return;
    const mine = nl.turns.filter((x) => x.p === p);
    const lit = mode === 'x01' ? t.darts.slice(thrown).map((_, i) => littler(mine, mine.length - 1, thrown + i, outFor(m.cfg, p))).find(Boolean) : undefined;
    const named = detectTurn(t);
    if (nl.winner && (lit || named) && db.settings.effects) setHold(true);
    if (lit === 'hit') celebrate({ kind: 'Littler', name: 'Gelittlert!' });
    else if (lit) celebrate({ kind: 'Kein Littler', name: 'HIER WIRD NICHT GELITTLERT!!1' });
    else if (named) celebrate(named);
    else if (a.x) dartEffect(a.x);
    else if (isBlank(t)) blankEffect();
    const schnaps = mode === 'x01' ? schnapszahl(t) : undefined;
    if (schnaps) celebrate(schnaps, lit || named || a.x ? 2700 : 0); // erst den Wurf feiern, dann ansagen
  };
  const dart = (d: Dart) => {
    if (isHole8Check(m.cfg, leg, d)) setHole(d);
    else act(d);
  };
  const back1 = () => { if (canUndo(m)) keep(undo(m)); };
  const nextLeg = (o: string[]) => { setBull(false); keep({ ...m, legs: [...m.legs, newLeg(m.cfg, o)] }); };

  const turn = last?.open || (leg.winner && last) ? last : undefined;
  const slots = pg?.setups.includes('one') ? 1 : pg && (turn?.darts.length ?? 0) >= 3 && !pg.finished ? 4 : Math.max(3, turn?.darts.length ?? 0);
  const left = slots - (turn?.darts.length ?? 0);
  const routes = mode === 'x01' && !leg.winner ? checkouts(leg.score[leg.current], left, outFor(m.cfg, leg.current))
    : pg && !pg.finished ? checkouts(leg.score[leg.current], left, leg.pg!.st.heroes[leg.current].cls === 'monk' ? 'single' : 'master') : [];
  const mark = mode === 'cricket' ? CRICKET : mode === 'atc' ? [leg.score[leg.current]] : mode === 'killer'
    ? order.filter((p) => leg.score[p] > 0 && (leg.killer[leg.current] ? p !== leg.current : p === leg.current)).map((p) => leg.numbers[p]) : undefined;
  const setNo = v.setOf[v.setOf.length - 1] + 1;
  const legNo = v.setOf.filter((s) => s === setNo - 1).length;

  return (
    <div class={`game ${mode}`}>
      <header class="bar">
        <button class="icon" aria-label="Spiel unterbrechen" onClick={() => setQuit(true)}><ArrowLeft /></button>
        <h1>{mode === 'x01' ? `${m.cfg.start} ${OUT_NAMES[m.cfg.out]}` : MODE_NAMES[mode]}<small>{m.cfg.sets > 1 && `Satz ${setNo}, `}Leg {legNo}</small></h1>
        <button class="icon" aria-label="Alle Würfe ansehen und korrigieren" onClick={() => setLog(true)}><ListOrdered /></button>
      </header>
      <div class={`scores n${Math.min(order.length, 3)} ${mode}${order.length === 2 && mode !== 'cricket' ? ' duo' : ''}`}>
        {mode === 'cricket' ? <CricketTable m={m} v={v} order={order} />
          : order.map((p) => <Score key={p} m={m} v={v} p={p} compact={order.length > 2} />)}
      </div>
      <div class="input">
        <div class="turn" aria-live="polite">
          {Array.from({ length: slots }, (_, i) => {
            const d = turn?.darts[i];
            const val = pg && d ? pg.values[i] : undefined;
            return <span key={i} class={d ? 'thrown' : ''}>{d ? dartLabel(d) : ''}{val !== undefined && d && val !== points(d) && <small>{val}</small>}</span>;
          })}
          <output>{turn?.bust ? <em class="bust">Überworfen</em> : turn?.scored ?? 0}</output>
        </div>
        {(mode === 'x01' || mode === 'dartpg') && <p class="route">
          {routes[0] ? <><b>{routes[0].darts.map(dartLabel).join('  ')}</b>{routes.slice(1).map((r, i) => <span key={i}>{r.darts.map(dartLabel).join(' ')}</span>)}</>
            : last && !last.open && last.notes.length ? last.notes.join('. ') : `${profile(leg.current).name} wirft`}
        </p>}
        {pg && <Skills leg={leg} act={act} />}
        <Pad layout={db.settings.pad} onDart={dart} onSpecial={() => setSpecial(true)} onUndo={back1}
          blanks={left} onBlank={() => act(...Array.from({ length: left }, () => ({ s: 0, m: 1 as const })))} disabled={!!leg.winner || !!pg?.finished} mark={mark} />
      </div>

      {leg.winner && !hold && !log && !bull && <Sheet title={v.winner ? `${profile(leg.winner).name} gewinnt das Match` : `Leg für ${profile(leg.winner).name}`} onClose={() => undefined} must>
        {mode === 'x01' && last && <p>{last.before} gecheckt mit {last.darts.map(dartLabel).join(' ')}.</p>}
        {v.winner ? <Summary m={m} v={v} /> : <p>Stand: {order.map((p) => `${profile(p).name} ${m.cfg.sets > 1 ? v.sets[p] + ':' : ''}${v.setLegs[p]}`).join(', ')}</p>}
        {v.winner ? <button class="primary" onClick={() => save('matches', { ...m, done: Date.now() })}>Match beenden</button>
          : <button class="primary" onClick={() => (m.cfg.legOrder === 'bull' && order.length > 1 ? setBull(true) : nextLeg(nextOrder(m, v)))}>Nächstes Leg</button>}
        <button class="quiet" onClick={back1}><Undo2 size={20} />Falsch eingegeben, zurück</button>
      </Sheet>}
      {bull && <BullSheet title="Ausbullen fürs nächste Leg" players={order} onClose={() => setBull(false)} onDone={nextLeg} />}
      {special && <SpecialSheet onClose={() => setSpecial(false)} onPick={(d) => { setSpecial(false); dart(d); }} />}
      {hole && <HoleCheck onNo={() => { act(hole); setHole(undefined); }} onYes={() => { act({ ...hole, c: 1 }); setHole(undefined); }} />}
      {log && <Log m={m} v={v} onClose={() => setLog(false)} />}
      {quit && <Sheet title="Spiel unterbrechen" onClose={() => setQuit(false)}>
        <p>Jeder Dart ist schon gespeichert, auch wenn die App geschlossen wird. Weiter geht es im Menü unter „Weiterspielen“.</p>
        <button class="primary" onClick={() => swap(m.tour ? 'tour-' + m.tour.id : 'home')}>Speichern und später fortsetzen</button>
        <button class="quiet danger" onClick={() => { remove('matches', m.id); swap(m.tour ? 'tour-' + m.tour.id : 'home'); }}>Match löschen, ohne Statistik</button>
      </Sheet>}
    </div>
  );
}
