import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ArrowLeft, ChevronRight, Crown, ListOrdered, Skull, Trash2, Undo2 } from 'lucide-preact';
import { HOLES, PICKABLE, SPECIALS, dartLabel, points, type Dart } from '../engine/board';
import { checkouts, isDoubleDouble } from '../engine/checkout';
import { CLASSES, SKILLS, type SkillId } from '../engine/dartpg-data';
import { castNeeds, castState } from '../engine/dartpg';
import { TEXT_LINE, TURN_LINE, fit } from '../engine/fit';
import { CRICKET, addAction, bullFor, canUndo, firstOrder, isHole8Check, newLeg, nextOrder, orderByScore, outFor, replaceDart, replay, startFor, undo, type LegResult, type MatchView } from '../engine/match';
import { blankCheck, callRest, canCheck, isSignature, detectInLeg, earlyDouble, detectTurn, isBlank, laySingle, littler, misdialed, quasi106, street, tacticalZero, thrown111 } from '../engine/specials';
import { average, computeStats } from '../engine/stats';
import { MODE_NAMES, OUT_NAMES, isDart, type Action, type Cast, type Match, type OutMode, type RedoVia, type TurnView } from '../engine/types';
import { TEST, db, findMatch, isAdmin, isMain, longBreak, profile, removeMatch, saveMatch, useDb, viewOf, type Sizes } from '../store';
import { Avatar, Page, Sheet, Stepper, back, num, pct, swap } from './bits';
import { allergyFx, announce, blankFx, casinoFx, checkFx, checkGlow, dartFx, deuxFx, ragequitFx, earlyFx, fabiFx, kizFx, misdialedFx, play, scoreFx, scoreGlow, specialFx, waitFx, type Fx } from './effects';
import { CheckButtons } from './Checks';
import { TestSetup } from './TestSetup';
import { Highlights } from './Highlights';
import { Pad } from './Pad';
import { Bulls, startMatch } from './Setup';

/** Was der Stand im Leg je Modus bedeutet. „Rund um die Uhr“ hat keinen Rest. */
export const UNIT: Partial<Record<Match['cfg']['mode'], string>> = { x01: 'Rest', cricket: 'Punkte', killer: 'Leben', dartpg: 'SP' };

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
  fortitude: 'Bounce Out wiederholen', convergence: 'Überworfenen Dart wiederholen', chronoshift: 'Wiederholen (Chronoshift)',
  temporal: 'Wiederholen (5 MP)', second: 'Second Chance (4 MP)',
};

/** Eingekreistes X als Grafik: Die Schriften von Android 5 kennen das Zeichen dafür nicht */
const Closed = () => (
  <svg class="closed" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" /><path d="M8 7.5L16 16.5M16 7.5L8 16.5" /></svg>
);

/** Fegefeuer: Wer auf 2 Rest steht, brennt. */
const Flames = () => (
  <svg class="flames" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true">
    {Array.from({ length: 11 }, (_, i) => <path key={i} style={{ transformOrigin: `${i * 20}px 60px` }} fill={i % 2 ? '#f08a1c' : '#d8391a'} d={`M${i * 20 - 17} 60q-4-20 9-${26 + ((i * 7) % 5) * 5}q0 12 8 14q8-9 4-24q18 18 13 ${36 + ((i * 7) % 5) * 5}Z`} />)}
  </svg>
);

/** Schriftzug über dem Feld, nur kurz und ohne eigenen Platz, damit das Feld nicht wächst */
function Purgatory() {
  const [on, setOn] = useState(true);
  useEffect(() => { const t = setTimeout(() => setOn(false), 2500); return () => clearTimeout(t); }, []);
  return on ? <div class="purgatory"><span>Fegefeuer</span></div> : null;
}

const bigOf = (mode: Match['cfg']['mode'], n: number) => (mode === 'atc' ? (n > 21 ? '✓' : n === 21 ? 'Bull' : n) : n);

/** Größe eines Elements. Nach jedem Rendern verglichen, weil im Hochformat auch das Eingabefeld seine Höhe ändern kann. */
export function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const measure = () => {
    const e = ref.current;
    if (!e) return;
    const s = getComputedStyle(e);
    const w = e.offsetWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    const h = e.offsetHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
    setSize((x) => (Math.abs(x[0] - w) < 1 && Math.abs(x[1] - h) < 1 ? x : [w, h]));
  };
  useLayoutEffect(measure);
  useEffect(() => {
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  }, []);
  return [ref, size] as const;
}

/** Spielerfelder, so groß wie der Platz es zulässt */
export function Scores({ m, v, order, cur, still }: { m: Match; v: MatchView; order: string[]; cur: Current; still?: boolean }) {
  const [ref, [w, h]] = useSize();
  const { mode } = m.cfg;
  const s = db.settings;
  const size = (k: keyof Sizes) => s.size[k] / 100;
  if (mode === 'cricket') {
    const col = (w - 60) / order.length;
    const text = Math.max(15, Math.min(col * 0.13, h * 0.05, 34));
    const name = Math.min(text * size('name'), Math.max(text, col * 0.22));
    const total = Math.max(26, Math.min(h * 0.13, col * 0.32, 130));
    const points = Math.min(total * size('rest'), Math.max(total, Math.min(col * 0.45, h * 0.3)));
    // Vergrößerte Punkte und Namen nehmen den Zeilen darunter Platz weg
    const more = Math.max(0, points - total + (name - text) * 1.4);
    const mark = Math.max(15, Math.min(((h * 0.74 - more) / 7) * 0.74, col * 0.5, 80));
    return <div ref={ref} class="scores cricket" style={{ fontSize: `${name}px` }}><CricketTable m={m} v={v} order={order} mark={mark} points={points} /></div>;
  }
  // Mindestens so breit wie der Startwert, damit die Größe im Leg nicht springt
  const digits = Math.max(...order.map((p) => Math.max(String(bigOf(mode, v.leg.score[p])).length, mode === 'x01' || mode === 'dartpg' ? String(startFor(m.cfg, p)).length : 1)));
  // Die wichtigste Zeile zuerst, was nicht passt, fällt von hinten weg
  const lines: Line[] = [];
  if (s.turnAt !== 'pad') lines.push('turn');
  if (s.showLast || (mode !== 'x01' && mode !== 'atc')) lines.push('last');
  if ((s.showAvg && mode === 'x01') || s.showDarts) lines.push('info');
  const f = fit(w || 360, h || 300, order.length, digits, lines.map((l) => (l === 'turn' ? TURN_LINE : TEXT_LINE)), s.arrange,
    { rest: size('rest'), name: size('name'), lines: lines.map(size) });
  return (
    <div ref={ref} class={`scores ${mode}`} style={{ gridTemplateColumns: `repeat(${f.cols}, minmax(0, 1fr))`, ...(f.min ? { gridAutoRows: `minmax(${f.min}px, 1fr)` } : {}), fontSize: `${m.cfg.sets > 1 ? Math.max(15, f.name * 0.86) : f.name}px` }}>
      {order.map((p) => <Score key={p} m={m} v={v} p={p} compact={f.row} lines={lines.slice(0, f.lines)} sizes={f.sizes} rest={f.rest} cur={cur} still={still} />)}
    </div>
  );
}

type Line = 'turn' | 'last' | 'info';
/** Laufende Aufnahme, für das Eingabefeld und das Spielerfeld */
export interface Current { p: string; slots: number; darts: Dart[]; values: (number | undefined)[]; sum: number; bust: boolean }

/** Die drei Darts der laufenden Aufnahme und ihre Summe */
function TurnRow({ cur, past, by, size = 1 }: { cur?: Pick<Current, 'slots' | 'darts' | 'values' | 'sum' | 'bust'>; past?: boolean; by?: string; size?: number }) {
  return (
    <div class={`turn${past ? ' past' : ''}${by ? ' kept' : ''}`} style={size === 1 ? undefined : { fontSize: `${size}em` }}>
      {Array.from({ length: cur?.slots ?? 3 }, (_, i) => {
        const d = cur?.darts[i];
        const val = cur?.values[i];
        return <span key={i} class={(d ? 'thrown' : '') + (d && dartLabel(d).length > 3 ? ' long' : '')}>{d ? dartLabel(d) : ''}{val !== undefined && d && val !== points(d) && <small>{val}</small>}</span>;
      })}
      <output>{cur?.bust ? <em class="bust">Überworfen</em> : cur ? cur.sum : ''}{by && <small>{by}</small>}</output>
    </div>
  );
}

/** Aufnahme über dem Eingabefeld. `by` = Name, wenn die fertige Aufnahme stehen bleibt, während schon der Nächste dran ist */
export function PadTurn({ cur, by }: { cur: Current; by?: string }) {
  const [ref, [w]] = useSize();
  // So breit wird die Zeile in normaler Größe, Schriften wie in style.css
  const flat = innerWidth > innerHeight;
  const wide = (w - 24) / (flat ? innerHeight * 0.56 : 160);
  // Im Querformat müssen darunter noch alle Tasten Platz haben
  const high = flat ? (innerHeight - 320) / (innerHeight * 0.13) : 2;
  const size = Math.min(db.settings.size.turn / 100, Math.max(1, Math.min(wide, high)));
  return <div ref={ref} aria-live="polite" style={{ '--turn': String(size) }}><TurnRow cur={cur} by={by} /></div>;
}

function Score({ m, v, p, compact, lines, sizes, rest, cur, still }: { m: Match; v: MatchView; p: string; compact: boolean; lines: Line[]; sizes: number[]; rest: number; cur: Current; still?: boolean }) {
  const sizeOf = (l: Line) => sizes[lines.indexOf(l) + 1];
  const sub = (l: Line) => (sizeOf(l) === 1 ? undefined : { fontSize: `${0.8 * sizeOf(l)}em` }); // 0.8em wie .sub
  const leg = v.leg;
  const active = leg.current === p && !leg.winner;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (active && !still) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [active]);
  const mine = leg.turns.filter((t) => t.p === p);
  const last = [...mine].reverse().find((t) => !t.open);
  // Steht die letzte Aufnahme schon in den Feldern darüber, zeigt die Zeile „Vorige Aufnahme“ die davor
  const prev = lines.includes('turn') && cur.p !== p ? mine.filter((t) => !t.open).slice(-2, -1)[0] : last;
  const pts = mine.reduce((s, t) => ({ points: s.points + t.scored, darts: s.darts + (t.bust ? 3 : t.darts.length) }), { points: 0, darts: 0 });
  const thrown = mine.reduce((n, t) => n + t.darts.length, 0);
  const mode = m.cfg.mode;
  const dead = mode === 'killer' && leg.score[p] <= 0;
  const hero = m.cfg.heroes[p];
  const hell = mode === 'x01' && leg.score[p] === 2;
  return (
    <div ref={ref} class={`score${active ? ' on' : ''}${hell ? ' hell' : ''}${dead ? ' dead' : ''}${compact ? ' compact' : ''}`} aria-current={active ? 'true' : undefined}>
      {hell && <Flames />}
      <div class="who" style={sizes[0] === 1 ? undefined : { fontSize: `${sizes[0]}em` }}><Avatar id={p} /><b>{profile(p).name}</b>
        {mode === 'killer' && leg.killer[p] && !dead && <Skull size="1em" aria-label="Killer" />}
        <span class="won">{m.cfg.sets > 1 && <i title="Sätze">{v.sets[p]}</i>}{(m.cfg.legs > 1 || m.cfg.sets > 1) && <i class="l" title="Legs">{v.setLegs[p]}</i>}</span></div>
      <output class="rest" style={{ fontSize: `${rest}px` }}>{bigOf(mode, leg.score[p])}</output>
      {lines.includes('turn') && (cur.p === p ? <TurnRow cur={cur} size={sizeOf('turn')} />
        // Wer wartet, sieht hier seine letzte Aufnahme, bis er wieder dran ist
        : last ? <TurnRow past size={sizeOf('turn')} cur={{ slots: Math.max(3, last.darts.length), darts: last.darts, values: [], sum: last.scored, bust: last.bust }} /> : <TurnRow size={sizeOf('turn')} />)}
      {lines.includes('last') && <div class="sub" style={sub('last')}>
        {mode === 'killer' ? <>Zahl {leg.numbers[p]}, {dead ? 'ausgeschieden' : `noch ${leg.score[p]} Leben`}</>
          : mode === 'dartpg' && hero ? <span class="mana"><em style={{ width: `${(100 * (leg.mana[p] ?? 0)) / CLASSES[hero.cls].maxMp}%` }} /><b>{CLASSES[hero.cls].name}</b><b>{leg.mana[p]}/{CLASSES[hero.cls].maxMp} MP</b></span>
            : prev ? <><b class={prev.bust ? 'bust' : ''}>{prev.bust ? 'Überworfen' : mode === 'x01' ? prev.scored : `${prev.scored} Treffer`}</b> <span class="darts">{prev.darts.map(dartLabel).join(' ')}</span></> : last ? 'Erste Aufnahme' : 'Noch kein Wurf'}
      </div>}
      {hell && <Purgatory />}
      {lines.includes('info') && <div class="sub info" style={sub('info')}>{mode === 'x01' && db.settings.showAvg && <span>Ø {pts.darts ? num(average(pts)) : '–'}</span>}{db.settings.showDarts && <span>{thrown === 1 ? '1 Dart' : `${thrown} Darts`}</span>}</div>}
    </div>
  );
}

function CricketTable({ m, v, order, mark, points }: { m: Match; v: MatchView; order: string[]; mark: number; points: number }) {
  const { leg } = v;
  return (
    <table class="cricket">
      <thead><tr><td />{order.map((p) => <th key={p} scope="col" class={leg.current === p && !leg.winner ? 'on' : ''}>
        <span><Avatar id={p} />{profile(p).name}</span><b style={{ fontSize: `${points}px` }}>{leg.score[p]}</b>
        {(m.cfg.legs > 1 || m.cfg.sets > 1) && <small>{m.cfg.sets > 1 && `Sätze ${v.sets[p]}, `}Legs {v.setLegs[p]}</small>}</th>)}</tr></thead>
      <tbody style={{ fontSize: `${mark}px` }}>{CRICKET.map((n) => {
        const shut = order.every((p) => (leg.marks[p][n] ?? 0) >= 3);
        return <tr key={n} class={shut ? 'shut' : ''}><th scope="row">{n === 25 ? 'Bull' : n}</th>
          {order.map((p) => { const k = leg.marks[p][n] ?? 0; return <td key={p} class={k >= 3 ? 'full' : ''} aria-label={`${k} von 3`}>{k < 3 ? ['', '/', 'X'][k] : <Closed />}</td>; })}</tr>;
      })}</tbody>
    </table>
  );
}

export function SpecialSheet({ onPick, onClose }: { onPick: (d: Dart) => void; onClose: () => void }) {
  const [hole, setHole] = useState(false);
  if (hole) return (
    <Sheet title="Loch welcher Zahl?" onClose={onClose}>
      <div class="holes">{HOLES.map((n) => <button key={n} onClick={() => onPick({ s: 0, m: 1, x: 'hole', n })}>{n}</button>)}</div>
    </Sheet>
  );
  return (
    <Sheet title="Spezialwurf" onClose={onClose}>
      <p class="hint">Zählt 0 Punkte und landet in der Statistik.</p>
      <div class="pick">{PICKABLE.map((x) => <button key={x} onClick={() => (x === 'hole' ? setHole(true) : onPick({ s: 0, m: 1, x }))}><span>{SPECIALS[x]}</span></button>)}</div>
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
    else { saveMatch(r.match); setSel(undefined); }
  };
  if (ask) return (
    <Sheet title="Spielverlauf ändert sich" onClose={() => setAsk(undefined)}>
      <p>Mit dieser Korrektur passen {ask.dropped === 1 ? 'ein späterer Dart' : `${ask.dropped} spätere Darts`} nicht mehr zum Spiel und {ask.dropped === 1 ? 'wird' : 'werden'} entfernt. Stand, Sieger und Statistik werden neu berechnet.</p>
      <button class="primary" onClick={() => { saveMatch(ask.match); onClose(); }}>Korrigieren und Darts entfernen</button>
      <button class="quiet" onClick={() => setAsk(undefined)}>Abbrechen</button>
    </Sheet>
  );
  if (sel && special) return <SpecialSheet onClose={() => setSpecial(false)} onPick={(d) => { setSpecial(false); apply(d); }} />;
  if (sel) return (
    <Sheet title={sel.old ? `Statt ${dartLabel(sel.old)}` : 'Fehlender Dart'} onClose={() => setSel(undefined)}>
      <Pad layout={db.settings.pad} perRow={db.settings.perRow} onDart={apply} onSpecial={() => setSpecial(true)} />
    </Sheet>
  );
  return (
    <Sheet title="Alle Würfe" onClose={onClose}>
      {v.legs.length > 1 && <label class="field"><span>Leg</span><select value={li} onChange={(e) => setLi(Number(e.currentTarget.value))}>
        {v.legs.map((l, i) => <option key={i} value={i}>{m.cfg.sets > 1 ? `Satz ${v.setOf[i] + 1}, ` : ''}Leg {i + 1}{l.winner ? ` (${profile(l.winner).name})` : ''}</option>)}
      </select></label>}
      <p class="hint">Tippe auf einen Dart, um ihn zu korrigieren.{m.done && !isMain() && !isAdmin() && ' Auf diesem Gerät muss der Admin das Match danach prüfen, bis dahin zählt es nicht.'}</p>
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
  const { score } = v.leg;
  const unit = m.players.length > 1 && UNIT[m.cfg.mode];
  // Bei gleichen Legs der bessere Stand zuerst
  const rank = orderByScore(m.cfg, m.players, v.leg).reverse();
  const rows = [...m.players].sort((a, b) => +(b === v.winner) - +(a === v.winner) || v.sets[b] - v.sets[a] || v.legWins[b] - v.legWins[a] || rank.indexOf(a) - rank.indexOf(b))
    .map((p) => ({ p, s: computeStats([m], p, viewOf) }));
  const x = m.cfg.mode === 'x01';
  return (
    <div class="scroll"><p class="thrown">Geworfene Darts: <b>{rows.reduce((n, { s }) => n + s.darts, 0)}</b></p><table class="data">
      <thead><tr><th>Spieler</th>{m.cfg.sets > 1 && <th>Sätze</th>}<th>Legs</th>{unit && <th>{unit}</th>}<th>Darts</th>{x ? <><th>Average</th><th>First 9</th><th>Check-out</th><th>100+</th><th>140+</th><th>180</th></> : m.cfg.mode === 'cricket' && <th>MPR</th>}</tr></thead>
      <tbody>{rows.map(({ p, s }) => (
        <tr key={p}><th scope="row">{profile(p).name}{p === v.winner && <Crown size={16} aria-label="Sieger" />}</th>{m.cfg.sets > 1 && <td>{v.sets[p]}</td>}<td>{v.legWins[p]}</td>{unit && <td>{score[p]}</td>}<td>{s.darts}</td>
          {x ? <><td>{num(average(s.x01), 2)}</td><td>{num(average(s.first9), 2)}</td><td>{pct(s.checkout)}</td><td>{s.over[100]}</td><td>{s.over[140]}</td><td>{s.over[180]}</td></>
            : m.cfg.mode === 'cricket' && <td>{num(s.mpr.rounds ? s.mpr.marks / s.mpr.rounds : undefined, 2)}</td>}</tr>
      ))}</tbody>
    </table></div>
  );
}

function Finished({ m, v }: { m: Match; v: MatchView }) {
  const [log, setLog] = useState(false);
  const [sure, setSure] = useState(false);
  const [bull, setBull] = useState<{ order: string[]; bull: string[][] }>();
  const test = m.id === TEST;
  const solo = m.players.length < 2;
  const begin = (order: string[], bulls?: string[][]) => swap('game-' + startMatch(m.cfg, order, undefined, bulls, test));
  const check = !!m.wait && isAdmin();
  const again = () => {
    const base = m.legs[0].order;
    begin([...base.slice(1), base[0]]);
  };
  /** Der schlechteste Stand beginnt, nach langer Pause wird ausgebullt */
  const next = () => {
    const f = firstOrder(m.legs[m.legs.length - 1].order, !test && longBreak() ? 'bull' : 'last', false, m);
    if (f.bull.length) setBull(f);
    else begin(f.order);
  };
  return (
    <Page title={`${profile(v.winner!).name} gewinnt`} foot={m.tour
      ? <button class="primary" onClick={() => swap('tour-' + m.tour!.id)}>Zum Turnier</button>
      : <>{solo ? <button class="primary" onClick={again}>Nochmal</button> : <><button class="primary" onClick={next}>Nächstes Spiel</button><button onClick={again}>Revanche</button></>}<button onClick={() => swap('home')}>Menü</button></>}>
      <p class="hint">{describe(m)}. {test ? 'Testspiel, zählt nirgends mit.' : !m.tour && !solo && '„Nächstes Spiel“ lässt den schlechtesten Stand beginnen, bei gleichem Rest wird ausgebullt. „Revanche“ gibt den Anwurf reihum weiter.'}</p>
      {m.wait && (check ? <CheckButtons list={[m]} onGone={back} /> : <p class="waits">Wartet auf die Prüfung durch den Admin und zählt bis dahin nicht zur Statistik.</p>)}
      {test ? <Summary m={m} v={v} /> : <Highlights m={m} v={v}><Summary m={m} v={v} /></Highlights>}
      <div class="actions">
        <button onClick={() => setLog(true)}><ListOrdered size={20} />Würfe ansehen und korrigieren</button>
        <button onClick={() => saveMatch(undo(m))}><Undo2 size={20} />Letzten Dart zurücknehmen</button>
        <button class="danger" onClick={() => { if (!sure) return setSure(true); removeMatch(m); back(); }}><Trash2 size={20} />{sure ? 'Wirklich löschen?' : 'Match löschen'}</button>
      </div>
      {log && <Log m={m} v={v} onClose={() => setLog(false)} />}
      {bull && <Bulls title="Ausbullen fürs nächste Spiel" order={bull.order} groups={bull.bull} onClose={() => setBull(undefined)} onDone={begin} />}
    </Page>
  );
}

/** Alle Wege zum Check, auf Wunsch */
function Ways({ rest, darts, out, onClose }: { rest: number; darts: number; out: OutMode; onClose: () => void }) {
  const only = rest === 106 && darts === 3 && out !== 'single';
  const list = checkouts(rest, darts, out, 12);
  return (
    <Sheet title={`Wege für ${rest}`} onClose={onClose}>
      {only ? <><p class="only">D8 D25 D20</p><p>Bei 106 gibt es nur diesen einen Weg. Alles andere ist Gerede.</p></>
        : <><p class="hint">Mit {darts === 1 ? 'einem Dart' : `${darts} Darts`}, der bequemste zuerst.</p><ol class="ways">{list.map((r, i) => <li key={i}>{r.darts.map(dartLabel).join('  ')}{isDoubleDouble(r.darts) && <small>Double-Double</small>}</li>)}</ol></>}
    </Sheet>
  );
}

/** Verpasste Single zum Legen: meistens still, ab der zweiten in einer Aufnahme öfter und groß. Wer Lars heißt, bekommt sie immer, eine 0 besonders. */
function allergy(t: TurnView, out: OutMode, lars: boolean): Fx | undefined {
  const again = t.darts.filter((d, i) => laySingle(d, t.rests[i], out) === 'miss').length > 1;
  if (!lars && Math.random() > (again ? 0.5 : 0.12)) return;
  return allergyFx(again || (lars && !points(t.darts[t.darts.length - 1])));
}

/** Wer dran ist, wirft lange nicht: nach 3 Minuten ein Hinweis, bei Björn (Kartoffel) schon nach einer. Jede Eingabe stellt die Uhr zurück. */
function Nudge({ m, p }: { m: Match; p: string }) {
  useEffect(() => {
    const later = (minutes: number, potato: boolean) => setTimeout(() => {
      if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]')) play([waitFx(potato)]);
    }, minutes * 60000);
    const timers = [later(3, false)];
    if (/kartoffel|björn/i.test(profile(p).name)) timers.push(later(1, true));
    return () => timers.forEach(clearTimeout);
  }, [m, p]);
  return null;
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
  const m = findMatch(id);
  const [log, setLog] = useState(false);
  const [special, setSpecial] = useState(false);
  const [hole, setHole] = useState<Dart>();
  const [bull, setBull] = useState<string[][]>();
  const [quit, setQuit] = useState(false);
  /** Der Effekt des Siegwurfs läuft noch, das Ergebnisfenster wartet so lange */
  const [hold, setHold] = useState(0);
  const [ways, setWays] = useState(false);
  const [testing, setTesting] = useState(false);
  useEffect(() => {
    if (!hold) return;
    const t = setTimeout(() => setHold(0), hold);
    return () => clearTimeout(t);
  }, [hold]);
  const fresh = m?.quit && m.legs.length === 1 && !m.legs[0].turns.length ? { gone: profile(m.quit).name, first: profile(m.legs[0].order[0]).name } : undefined;
  useEffect(() => { if (fresh) play([ragequitFx(fresh.gone, fresh.first)]); }, [id]);
  if (!m) return <Page title="Spiel"><p class="empty">Dieses Match gibt es nicht mehr.</p></Page>;
  const v = viewOf(m);
  if (m.done && v.winner) return <Finished m={m} v={v} />;
  const leg = v.leg;
  const order = m.legs[m.legs.length - 1].order;
  const { mode } = m.cfg;
  const pg = leg.pg?.turn;
  const last = leg.turns[leg.turns.length - 1];

  const keep = (x: Match) => saveMatch({ ...x, last: Date.now() });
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
    const x01 = mode === 'x01';
    const mine = nl.turns.filter((x) => x.p === p);
    const out = outFor(m.cfg, p);
    const { name } = profile(p);
    const lit = x01 ? t.darts.slice(thrown).map((_, i) => littler(t, thrown + i, out)).find(Boolean) : undefined;
    const story = x01 ? detectInLeg(mine, mine.length - 1, out, () => canCheck(nl.score, p, (o) => outFor(m.cfg, o))) : [];
    const told = (kind: string) => story.find((s) => s.kind === kind);
    const laid = told('Gut gelegt');
    const math = told('Mathe-Mann') ?? told('Verlesen');
    const single = told('Single Out');
    // Bei Fabi immer, egal in welcher Aufnahme und Reihenfolge. Alle anderen müssen ihn genau treffen und sehen ihn nur ab und zu.
    const fabi = /fabi|hellcho+se?me/i.test(name.replace(/[^a-z]/gi, ''));
    const isFabi = fabi ? isSignature(t) : story.some((s) => s.name === 'Fabi, bist du es?') && Math.random() < 0.3;
    const allergic = x01 && t.darts.slice(thrown).some((d, i) => laySingle(d, t.rests[thrown + i], out) === 'miss') ? allergy(t, out, /lars/i.test(name)) : undefined;
    // Nur beim Wurf selbst, nicht noch einmal bei den nächsten Darts der Aufnahme
    const doubleIn = thrown ? undefined : told('Double In');
    const nils = /nils|nisl/i.test(name);
    const potato = /björn|kartoffel/i.test(name);
    // D20 fällt immer auf, jedes andere Double nur ab und zu
    const soon = x01 ? t.darts.filter((_, i) => i >= thrown && earlyDouble(t, i)) : [];
    const early = soon.find((d) => d.s === 20) ?? (Math.random() < 0.25 ? soon[0] : undefined);
    const tactical = x01 && !t.open && tacticalZero(t);
    const named = detectTurn(t);
    const check = x01 && t.won;
    const glow = check ? checkGlow(t) : x01 && !t.open && !t.bust ? scoreGlow(t.scored) : undefined;
    const fx: Fx[] = [];
    if (lit === 'hit') fx.push(specialFx({ kind: 'Littler', name: 'Gelittlert!' }, glow));
    else if (lit) fx.push(specialFx({ kind: 'Kein Littler', name: 'HIER WIRD NICHT GELITTLERT!!1' }));
    else if (check && quasi106(mine, mine.length - 1)) fx.push(specialFx({ kind: '106', name: 'Quasi 106!' }, glow));
    else if (told('Casino')) fx.push(casinoFx(glow, check ? `${t.before} gecheckt` : named?.name));
    else if (isFabi) fx.push(fabiFx(fabi, glow));
    else if (single) fx.push(specialFx(single));
    else if (named?.kind === 'Deuxty-deux' && !t.bust) fx.push(deuxFx(glow));
    else if (named) fx.push(specialFx(named, glow, check ? `${t.before} gecheckt` : named.sub), ...(laid ? [specialFx(laid)] : []));
    else if (check) fx.push(checkFx(t));
    else if (math) fx.push(specialFx(math));
    else if (laid) fx.push(specialFx(laid, glow));
    else if (doubleIn) fx.push(specialFx(doubleIn));
    else if (allergic) fx.push(allergic);
    else if (a.x) fx.push(dartFx(a.x));
    else if (isBlank(t)) { if (!blankCheck(t, mode)) fx.push(blankFx()); }
    else if (misdialed(t.darts) && Math.random() < 0.3) fx.push(misdialedFx());
    else if (glow) fx.push(scoreFx(t.scored, glow));
    // Kommt oft vor, darum nur ab und zu. Bei Nils immer, auch nach einem anderen Effekt.
    if (tactical && (nils || (!fx.length && !early && Math.random() < 0.25))) fx.push(specialFx({ kind: 'Taktische Null', name: 'Taktische Null' }));
    if (early && (!doubleIn || nils || potato)) fx.push(earlyFx(nils ? 'Nils' : potato ? 'Björn' : name, early));
    if (nl.winner && fx.length && db.settings.effects) setHold(fx[0].ms);
    if (x01 && !nl.winner) {
      const rest = nl.score[p];
      const moved = rest !== leg.score[p];
      // Immer, wenn die Zahl zu sehen ist, aber nur einmal je Aufnahme
      const call = moved || (!t.open && t.before === rest) ? callRest(rest) : undefined;
      const made = thrown111(t);
      if (made) fx.push(specialFx(made));
      if (call && call.name !== made?.name && !(isFabi && rest === 257)) fx.push(rest === 187 && Math.random() < 0.35 ? kizFx() : specialFx(call));
      const row = !t.open && t.after !== t.before ? street(nl.score, p) : undefined;
      if (row) fx.push(specialFx(row));
    }
    play(fx);
  };
  const dart = (d: Dart) => {
    if (isHole8Check(m.cfg, leg, d)) setHole(d);
    else act(d);
  };
  const back1 = () => { if (canUndo(m)) keep(undo(m)); };
  const nextLeg = (o: string[], thrown?: string[][]) => { setBull(undefined); keep({ ...m, legs: [...m.legs, newLeg(m.cfg, o, thrown)] }); };

  const turn = last?.open || (leg.winner && last) ? last : undefined;
  const slots = pg?.setups.includes('one') ? 1 : pg && (turn?.darts.length ?? 0) >= 3 && !pg.finished ? 4 : Math.max(3, turn?.darts.length ?? 0);
  const left = slots - (turn?.darts.length ?? 0);
  const out = pg ? (leg.pg!.st.heroes[leg.current].cls === 'monk' ? 'single' : 'master') : outFor(m.cfg, leg.current);
  const routes = (mode === 'x01' && !leg.winner) || (pg && !pg.finished) ? checkouts(leg.score[leg.current], left, out) : [];
  const mark = mode === 'cricket' ? CRICKET : mode === 'atc' ? [leg.score[leg.current]] : mode === 'killer'
    ? order.filter((p) => leg.score[p] > 0 && (leg.killer[leg.current] ? p !== leg.current : p === leg.current)).map((p) => leg.numbers[p]) : undefined;
  const cur: Current = { p: turn?.p ?? leg.current, slots, darts: turn?.darts ?? [], values: pg?.values ?? [], sum: turn?.scored ?? 0, bust: !!turn?.bust };
  const kept = !turn && last && db.settings.keepTurn ? last : undefined;
  // Cricket hat eine Tabelle statt Spielerfeldern
  const slim = db.settings.turnAt === 'tile' && mode !== 'cricket';
  const setNo = v.setOf[v.setOf.length - 1] + 1;
  const legNo = v.setOf.filter((s) => s === setNo - 1).length;

  return (
    <div class={`game ${mode}`}>
      <header class="bar">
        <button class="icon" aria-label="Spiel unterbrechen" onClick={() => setQuit(true)}><ArrowLeft /></button>
        <h1>{mode === 'x01' ? `${m.cfg.start} ${OUT_NAMES[m.cfg.out]}` : MODE_NAMES[mode]}<small>{m.cfg.sets > 1 && `Satz ${setNo}, `}Leg {legNo}</small></h1>
        {m.id === TEST && <button class="testing" onClick={() => setTesting(true)}>Testspiel</button>}
        <button class="icon" aria-label="Alle Würfe ansehen und korrigieren" onClick={() => setLog(true)}><ListOrdered /></button>
      </header>
      <Scores m={m} v={v} order={order} cur={cur} />
      {order.length > 1 && !leg.winner && <Nudge m={m} p={leg.current} />}
      <div class={`input${slim ? ' slim' : ''}`} style={{ '--way': String(db.settings.size.way / 100) }}>
        {!slim && (kept ? <PadTurn by={profile(kept.p).name} cur={{ p: kept.p, slots: Math.max(3, kept.darts.length), darts: kept.darts, values: [], sum: kept.scored, bust: kept.bust }} /> : <PadTurn cur={cur} />)}
        {routes[0] ? <button class="route" aria-label={`${routes[0].darts.map(dartLabel).join(' ')}, andere Wege zeigen`} onClick={() => setWays(true)}>
          <b>{routes[0].darts.map(dartLabel).join('  ')}</b>{routes.slice(1).map((r, i) => <span key={i}>{r.darts.map(dartLabel).join(' ')}</span>)}<em>Wege<ChevronRight size={18} /></em></button>
          : (mode === 'x01' || mode === 'dartpg') && <p class="route">{last && !last.open && last.notes.length ? last.notes.join('. ') : fresh ? `Durch den RAGEQUIT von ${fresh.gone} fängt nun ${fresh.first} an` : `${profile(leg.current).name} wirft`}</p>}
        {pg && <Skills leg={leg} act={act} />}
        <div class="padbox"><Pad layout={db.settings.pad} under={db.settings.under} perRow={db.settings.perRow} onDart={dart} onSpecial={() => setSpecial(true)} onUndo={back1}
          blanks={left} onBlank={() => act(...Array.from({ length: left }, () => ({ s: 0, m: 1 as const })))} disabled={!!leg.winner || !!pg?.finished} mark={mark} /></div>
      </div>

      {leg.winner && !hold && !log && !bull && <Sheet title={v.winner ? `${profile(leg.winner).name} gewinnt das Match` : `Leg für ${profile(leg.winner).name}`} onClose={() => undefined} must>
        {mode === 'x01' && last && <p>{last.before} gecheckt mit {last.darts.map(dartLabel).join(' ')}. Leg mit {leg.turns.filter((t) => t.p === leg.winner).reduce((n, t) => n + t.darts.length, 0)} Darts gewonnen.</p>}
        {v.winner ? <Summary m={m} v={v} /> : <p>Stand: {order.map((p) => `${profile(p).name} ${m.cfg.sets > 1 ? v.sets[p] + ':' : ''}${v.setLegs[p]}`).join(', ')}</p>}
        {!v.winner && order.length > 1 && UNIT[mode] && <p>{UNIT[mode]}: {order.map((p) => `${profile(p).name} ${leg.score[p]}`).join(', ')}</p>}
        {!v.winner && <p>Darts im Leg: {order.map((p) => `${profile(p).name} ${leg.turns.reduce((n, t) => n + (t.p === p ? t.darts.length : 0), 0)}`).join(', ')}</p>}
        {v.winner ? <button class="primary" onClick={() => saveMatch({ ...m, done: Date.now() })}>Match beenden</button>
          : <button class="primary" onClick={() => { const who = bullFor(m, v); if (who.length) setBull(who); else nextLeg(nextOrder(m, v)); }}>Nächstes Leg</button>}
        <button class="quiet" onClick={back1}><Undo2 size={20} />Falsch eingegeben, zurück</button>
      </Sheet>}
      {bull && <Bulls title={bull[0].length < order.length ? 'Gleicher Rest, ausbullen' : 'Ausbullen fürs nächste Leg'} order={nextOrder(m, v)} groups={bull} onClose={() => setBull(undefined)} onDone={nextLeg} />}
      {special && <SpecialSheet onClose={() => setSpecial(false)} onPick={(d) => { setSpecial(false); dart(d); }} />}
      {ways && routes[0] && <Ways rest={leg.score[leg.current]} darts={left} out={out} onClose={() => setWays(false)} />}
      {hole && <HoleCheck onNo={() => { act(hole); setHole(undefined); }} onYes={() => { act({ ...hole, c: 1 }); setHole(undefined); }} />}
      {log && <Log m={m} v={v} onClose={() => setLog(false)} />}
      {testing && <TestSetup m={m} v={v} onClose={() => setTesting(false)} />}
      {quit && <Sheet title="Spiel unterbrechen" onClose={() => setQuit(false)}>
        <p>Jeder Dart ist schon gespeichert, auch wenn die App geschlossen wird. Weiter geht es im Menü unter „Weiterspielen“.</p>
        <button class="primary" onClick={() => swap(m.tour ? 'tour-' + m.tour.id : 'home')}>Speichern und später fortsetzen</button>
        {m.id !== TEST && !m.tour && order.length > 1 && <p class="hint">Auch wenn du das Match löschst, bleibt die Reihenfolge für „Neues Spiel“ erhalten.</p>}
        <button class="quiet danger" onClick={() => { removeMatch(m); swap(m.tour ? 'tour-' + m.tour.id : 'home'); }}>{m.id === TEST ? 'Testspiel löschen' : 'Match löschen, ohne Statistik'}</button>
      </Sheet>}
    </div>
  );
}
