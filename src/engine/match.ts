import { points, type Dart } from './board';
import { canFinish } from './checkout';
import { CLASSES } from './dartpg-data';
import { beginTurn, commitTurn, evalTurn, startMana, type PgState, type PgTurn } from './dartpg';
import { isDart, type Action, type Config, type Leg, type LegView, type Match, type OutMode, type Turn, type TurnView } from './types';

export const CRICKET = [20, 19, 18, 17, 16, 15, 25];

export interface LegResult extends LegView {
  /** DartPG: laufende Aufnahme */
  pg?: { st: PgState; turn: PgTurn };
  /** Eingaben, die nach einer Korrektur nicht mehr zum Spielverlauf passen */
  dropped: number;
  clean: Leg;
}

export const outFor = (cfg: Config, p: string): OutMode => cfg.handicaps[p]?.out ?? cfg.out;
export const startFor = (cfg: Config, p: string): number => {
  const extra = cfg.handicaps[p]?.start ?? 0;
  if (cfg.mode === 'x01') return Math.max(2, cfg.start + extra);
  if (cfg.mode === 'killer') return Math.max(1, cfg.lives + extra);
  if (cfg.mode === 'cricket') return Math.max(0, extra);
  if (cfg.mode === 'atc') return Math.min(20, Math.max(1, 1 + extra));
  return Math.max(2, CLASSES[cfg.heroes[p]?.cls ?? 'warrior'].sp + extra);
};

const clone = (st: PgState): PgState => ({
  order: st.order,
  heroes: Object.fromEntries(Object.entries(st.heroes).map(([k, h]) => [k, { ...h }])),
  curses: [...st.curses],
  round: [...st.round],
});

export function replayLeg(cfg: Config, leg: Leg): LegResult {
  const { order } = leg;
  const r: LegResult = {
    score: Object.fromEntries(order.map((p) => [p, startFor(cfg, p)])),
    marks: Object.fromEntries(order.map((p) => [p, {}])),
    killer: {},
    numbers: leg.numbers ?? {},
    mana: {},
    turns: [],
    current: order[0],
    dropped: 0,
    clean: { ...leg, turns: [] },
  };
  let pg: PgState | undefined;
  if (cfg.mode === 'dartpg') {
    pg = {
      order,
      curses: [],
      round: [],
      heroes: Object.fromEntries(
        order.map((p) => {
          const hero = cfg.heroes[p] ?? { cls: 'warrior', skills: [] };
          return [p, { ...hero, sp: r.score[p], mana: startMana(hero.cls, cfg.halfMana) }];
        }),
      ),
    };
    beginTurn(pg, order[0]);
  }
  const next = (p: string) => {
    for (let i = 1; i <= order.length; i++) {
      const q = order[(order.indexOf(p) + i) % order.length];
      if (cfg.mode !== 'killer' || r.score[q] > 0) return q;
    }
    return p;
  };

  leg.turns.forEach((turn, ti) => {
    if (r.winner || turn.p !== r.current) {
      r.dropped += turn.a.filter(isDart).length;
      return;
    }
    const isLast = ti === leg.turns.length - 1;
    const p = turn.p;
    const v: TurnView = {
      p, darts: [], rests: [], before: r.score[p], after: r.score[p], scored: 0, bust: false, won: false, open: false, notes: [],
    };
    r.turns.push(v);

    if (pg) {
      const t = evalTurn(pg, p, turn.a);
      r.clean.turns.push(turn);
      Object.assign(v, { darts: t.live.map((l) => l.d), after: t.sp, scored: t.scored, bust: t.bust });
      if (!t.ended && isLast) {
        v.open = true;
        r.pg = { st: clone(pg), turn: t };
        r.score[p] = t.sp;
        r.mana = Object.fromEntries(order.map((o) => [o, o === p ? t.mana : pg.heroes[o].mana]));
        return;
      }
      v.notes = commitTurn(pg, p, t);
      v.after = pg.heroes[p].sp;
      v.won = t.won;
      for (const o of order) r.score[o] = pg.heroes[o].sp;
      if (t.won) r.winner = p;
      else {
        r.current = next(p);
        beginTurn(pg, r.current);
      }
      return;
    }

    let ended = false;
    const kept: Action[] = [];
    for (const d of turn.a) {
      if (!isDart(d)) continue;
      if (ended) {
        r.dropped++;
        continue;
      }
      kept.push(d);
      v.darts.push(d);
      v.rests.push(r.score[p]);
      ended = playDart(cfg, r, v, d) || v.darts.length === 3;
    }
    r.clean.turns.push({ p, a: kept });
    v.after = r.score[p];
    if (r.winner) return;
    if (!ended && isLast) v.open = true;
    else r.current = next(p);
  });

  if (pg && !r.pg) {
    r.mana = Object.fromEntries(order.map((o) => [o, pg.heroes[o].mana]));
    if (!r.winner) r.pg = { st: clone(pg), turn: evalTurn(pg, r.current, []) };
  }
  return r;
}

/** Verbucht einen Dart. Rückgabe true = Aufnahme ist beendet. */
function playDart(cfg: Config, r: LegResult, v: TurnView, d: Dart): boolean {
  const p = v.p;
  const ids = Object.keys(r.score);
  const win = (id: string) => {
    r.winner = id;
    v.won = id === p;
    return true;
  };
  switch (cfg.mode) {
    case 'x01': {
      const out = outFor(cfg, p);
      if (d.c) {
        v.scored += r.score[p];
        r.score[p] = 0;
        return win(p);
      }
      const rest = r.score[p] - points(d);
      if (rest === 0 && canFinish(d, out)) {
        v.scored += points(d);
        r.score[p] = 0;
        return win(p);
      }
      if (rest < (out === 'single' ? 1 : 2)) {
        r.score[p] = v.before;
        v.scored = 0;
        v.bust = true;
        return true;
      }
      r.score[p] = rest;
      v.scored += points(d);
      return false;
    }
    case 'cricket': {
      if (d.x || !CRICKET.includes(d.s)) return false;
      const m = r.marks[p];
      const total = (m[d.s] ?? 0) + d.m;
      const openFoes = ids.filter((o) => o !== p && (r.marks[o][d.s] ?? 0) < 3);
      const extra = Math.max(0, total - 3);
      const counts = cfg.cricket !== 'nopoints' && openFoes.length > 0;
      v.scored += counts ? d.m : d.m - extra;
      m[d.s] = Math.min(3, total);
      if (counts && extra) {
        if (cfg.cricket === 'standard') r.score[p] += extra * d.s;
        else openFoes.forEach((o) => (r.score[o] += extra * d.s));
      }
      const closed = CRICKET.every((n) => m[n] === 3);
      const ahead = ids.every((o) => (cfg.cricket === 'cutthroat' ? r.score[p] <= r.score[o] : r.score[p] >= r.score[o]));
      return closed && (cfg.cricket === 'nopoints' || ahead) ? win(p) : false;
    }
    case 'killer': {
      if (d.x || !d.s) return false;
      const hit = ids.find((o) => r.numbers[o] === d.s);
      if (!hit || r.score[hit] <= 0) return false;
      if (hit === p) {
        if (d.m !== 2) return false;
        if (r.killer[p]) r.score[p]--;
        else r.killer[p] = true;
      } else if (r.killer[p] && (d.m === 2 || cfg.killerAll)) {
        const n = cfg.killerAll ? d.m : 1;
        v.scored += Math.min(n, r.score[hit]);
        r.score[hit] = Math.max(0, r.score[hit] - n);
      }
      const alive = ids.filter((o) => r.score[o] > 0);
      if (alive.length === 1) return win(alive[0]);
      return r.score[p] <= 0;
    }
    default: {
      const target = r.score[p] > 20 ? 25 : r.score[p];
      if (d.x || d.s !== target) return false;
      v.scored++;
      r.score[p]++;
      return target === 25 ? win(p) : false;
    }
  }
}

export interface MatchView {
  legs: LegResult[];
  /** Satznummer jedes Legs */
  setOf: number[];
  sets: Record<string, number>;
  /** Legs im laufenden Satz */
  setLegs: Record<string, number>;
  /** Leg-Siege insgesamt */
  legWins: Record<string, number>;
  winner?: string;
  leg: LegResult;
  dropped: number;
}

/** Legs des zuletzt berechneten offenen Matches. Leg-Objekte werden nie verändert, darum kostet jeder Dart nur das laufende Leg. */
let recent = new Map<Leg, { cfg: Config; r: LegResult }>();

export function replay(m: Match): MatchView {
  const known = recent;
  if (!m.done) recent = new Map();
  const zero = () => Object.fromEntries(m.players.map((p) => [p, 0]));
  const v = { legs: [], setOf: [], sets: zero(), setLegs: zero(), legWins: zero(), dropped: 0 } as unknown as MatchView;
  let set = 0;
  let setDone = false;
  for (const leg of m.legs) {
    const prev = v.legs[v.legs.length - 1];
    if (v.winner || (prev && !prev.winner)) {
      v.dropped += leg.turns.reduce((n, t) => n + t.a.filter(isDart).length, 0);
      continue;
    }
    if (setDone) {
      set++;
      v.setLegs = zero();
      setDone = false;
    }
    const had = known.get(leg);
    const r = had?.cfg === m.cfg ? had.r : replayLeg(m.cfg, leg);
    if (!m.done) recent.set(leg, { cfg: m.cfg, r });
    v.legs.push(r);
    v.setOf.push(set);
    v.dropped += r.dropped;
    if (r.winner) {
      v.legWins[r.winner]++;
      if (++v.setLegs[r.winner] >= m.cfg.legs) {
        setDone = true;
        if (++v.sets[r.winner] >= m.cfg.sets) v.winner = r.winner;
      }
    }
  }
  v.leg = v.legs[v.legs.length - 1];
  return v;
}

/** Entfernt Eingaben, die nach einer Korrektur nicht mehr gelten. */
export const normalise = (m: Match, v = replay(m)): Match => ({ ...m, legs: v.legs.map((l) => l.clean) });

const withLastLeg = (m: Match, turns: Turn[]): Match => ({
  ...m,
  legs: [...m.legs.slice(0, -1), { ...m.legs[m.legs.length - 1], turns }],
});

export function addAction(m: Match, a: Action, v = replay(m)): Match {
  if (v.leg.winner) return m;
  const turns = m.legs[m.legs.length - 1].turns;
  const last = turns[turns.length - 1];
  const open = v.leg.turns[v.leg.turns.length - 1]?.open;
  if (open && last) return withLastLeg(m, [...turns.slice(0, -1), { ...last, a: [...last.a, a] }]);
  return withLastLeg(m, [...turns, { p: v.leg.current, a: [a] }]);
}

export const canUndo = (m: Match) => m.legs.length > 1 || m.legs[0].turns.length > 0;

/** Nimmt die letzte Eingabe zurück, auch über Leg-, Satz- und Matchende hinweg. */
export function undo(m: Match): Match {
  if (!canUndo(m)) return m;
  const { done: _done, ...rest } = m;
  const turns = m.legs[m.legs.length - 1].turns;
  if (!turns.length) return { ...rest, legs: m.legs.slice(0, -1) };
  const last = turns[turns.length - 1];
  const a = last.a.slice(0, -1);
  return withLastLeg(rest, a.length ? [...turns.slice(0, -1), { ...last, a }] : turns.slice(0, -1));
}

/** Ersetzt einen bereits geworfenen Dart oder ergänzt einen fehlenden (index = Anzahl der Eingaben). `dropped` = Darts, die dadurch ungültig werden. */
export function replaceDart(m: Match, leg: number, turn: number, index: number, d: Dart): { match: Match; dropped: number } {
  const { done: _done, ...rest } = m;
  const legs = m.legs.map((l, li) =>
    li !== leg ? l : { ...l, turns: l.turns.map((t, i) => (i !== turn ? t : { ...t, a: index < t.a.length ? t.a.map((x, k) => (k === index ? d : x)) : [...t.a, d] })) },
  );
  const next: Match = { ...rest, legs };
  const v = replay(next);
  const match = normalise(next, v);
  if (v.winner && m.done) match.done = m.done;
  return { match, dropped: v.dropped };
}

export function drawNumbers(players: string[], rnd = Math.random): Record<string, number> {
  const pool = Array.from({ length: 20 }, (_, i) => i + 1);
  return Object.fromEntries(players.map((p) => [p, pool.splice(Math.floor(rnd() * pool.length), 1)[0]]));
}

/** `bulls` = Ergebnisse des Ausbullens, falls ausgebullt wurde */
export const newLeg = (cfg: Config, order: string[], bulls?: string[][]): Leg => ({
  order,
  turns: [],
  ...(bulls?.length ? { bulls } : {}),
  ...(cfg.mode === 'killer' ? { numbers: drawNumbers(order) } : {}),
});

/** Schlechtester Stand zuerst: bei X01 und DartPG der höchste Rest, sonst die wenigsten Punkte. */
export function orderByScore(cfg: Config, order: string[], leg: Pick<LegView, 'score' | 'winner'>): string[] {
  const high = cfg.mode === 'x01' || cfg.mode === 'dartpg' || (cfg.mode === 'cricket' && cfg.cricket === 'cutthroat');
  const key = (p: string) => (p === leg.winner ? Infinity : high ? -leg.score[p] : leg.score[p]);
  return [...order].sort((a, b) => key(a) - key(b) || order.indexOf(a) - order.indexOf(b));
}

/** Alle, die sich nach dem Leg einen Rest teilen, je Rest eine Gruppe. Nur wo es einen Rest gibt: Bei Killer haben alle Verlierer 0 Leben. */
export function sameRest(cfg: Config, sorted: string[], leg: Pick<LegView, 'score' | 'winner'>): string[][] {
  if (cfg.mode !== 'x01' && cfg.mode !== 'dartpg') return [];
  const groups = new Map<number, string[]>();
  for (const p of sorted) if (p !== leg.winner) groups.set(leg.score[p], [...(groups.get(leg.score[p]) ?? []), p]);
  return [...groups.values()].filter((g) => g.length > 1);
}

/** Trägt das Ergebnis eines Ausbullens ein: Nur wer ausgebullt hat, tauscht untereinander die Plätze, alle anderen bleiben stehen. */
export function applyBull(order: string[], result: string[]): string[] {
  let i = 0;
  return order.map((p) => (result.includes(p) ? result[i++] : p));
}

/** Wer vor dem nächsten Leg ausbullt: alle, oder bei „schlechtester Stand“ jede Gruppe mit gleichem Rest. */
export function bullFor(m: Match, v: MatchView): string[][] {
  const { order } = m.legs[m.legs.length - 1];
  if (m.cfg.legOrder === 'bull') return order.length > 1 ? [order] : [];
  return m.cfg.legOrder === 'rest' ? sameRest(m.cfg, nextOrder(m, v), v.leg) : [];
}

/** Reihenfolge des nächsten Legs, ohne Ausbullen. */
export function nextOrder(m: Match, v: MatchView): string[] {
  if (m.cfg.legOrder === 'rest') return orderByScore(m.cfg, m.legs[m.legs.length - 1].order, v.leg);
  const base = m.legs[0].order;
  const set = v.setOf[v.setOf.length - 1];
  const inSet = v.setOf.filter((s) => s === set).length;
  const newSet = Object.values(v.setLegs).some((n) => n >= m.cfg.legs);
  const shift = (newSet ? set + 1 : set + inSet) % base.length;
  return [...base.slice(shift), ...base.slice(0, shift)];
}

/**
 * Ragequit: Wer im letzten Match als Einziger den höchsten Rest hatte und jetzt als Einziger fehlt. Nur wenn sonst alle geblieben sind
 * und der Nächste nach Rest anfängt, sonst hätte der Ausstieg nichts geändert.
 */
export function ragequit(last: Match, order: string[]): string | undefined {
  const gone = last.players.filter((p) => !order.includes(p));
  if (last.cfg.mode !== 'x01' && last.cfg.mode !== 'dartpg') return;
  if (gone.length !== 1 || order.length < 2 || order.length !== last.players.length - 1) return;
  const { leg } = replay(last);
  const [worst, next] = orderByScore(last.cfg, last.players, leg);
  return worst === gone[0] && leg.score[worst] > leg.score[next] && leg.score[order[0]] === leg.score[next] ? worst : undefined;
}

/** Reihenfolge fürs erste Leg. `bull` = Gruppen, die um ihre Plätze ausbullen müssen, siehe applyBull. */
export function firstOrder(
  players: string[],
  how: 'list' | 'random' | 'bull' | 'last',
  newcomersFirst: boolean,
  last: Match | undefined,
  rnd = Math.random,
  /** Noch offenes Ausbullen zur Liste, siehe keepTies */
  ties: string[][] = [],
): { order: string[]; bull: string[][] } {
  if (how === 'bull') return { order: players, bull: players.length > 1 ? [players] : [] };
  let order = [...players];
  let tied = how === 'list' ? ties : [];
  if (how === 'random')
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  if (how === 'last' && last) {
    const { leg } = replay(last);
    const prev = orderByScore(last.cfg, last.legs[last.legs.length - 1].order, leg).filter((p) => players.includes(p));
    order = [...order.filter((p) => !prev.includes(p)), ...prev];
    tied = sameRest(last.cfg, prev, leg);
  }
  if (!newcomersFirst || !last) return { order, bull: tied };
  const fresh = order.filter((p) => !last.players.includes(p));
  if (!fresh.length || fresh.length === order.length) return { order, bull: tied };
  return { order: [...fresh, ...order.filter((p) => !fresh.includes(p))], bull: fresh.length > 1 ? [fresh, ...tied] : tied };
}

/** Was vom Ausbullen übrig bleibt, wenn sich die Spielerliste von `from` zu `to` ändert. Wer von Hand umsortiert, hat selbst entschieden. */
export function keepTies(ties: string[][], from: string[], to: string[]): string[][] {
  const stay = from.filter((p) => to.includes(p));
  const sorted = to.filter((p) => from.includes(p));
  if (stay.some((p, i) => p !== sorted[i])) return [];
  return ties.map((g) => g.filter((p) => to.includes(p))).filter((g) => g.length > 1);
}

/** Beide Löcher der 8 bei 16 Rest: Der zweite Treffer darf als Check bestätigt werden. */
export function isHole8Check(cfg: Config, v: LegView, d: Dart): boolean {
  if (cfg.mode !== 'x01' || !cfg.hole8 || d.x !== 'hole' || d.n !== 8) return false;
  if (v.score[v.current] !== 16) return false;
  const t = v.turns[v.turns.length - 1];
  return !!t?.open && t.darts.some((o, i) => o.x === 'hole' && o.n === 8 && t.rests[i] === 16);
}
