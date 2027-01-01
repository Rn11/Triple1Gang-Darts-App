import { aimedDouble, countAim, countScoring, noAim, placed, type AimCount } from './aim';
import { dartLabel, points, type Dart, type Special } from './board';
import { oneDartFinish } from './checkout';
import { blankCheck, bullsOnly, canCheck, detectInLeg, detectTurn, ditto, finishesOf, gag106, isBlank, isFinish, laySingle, littler, misdialed, quasi106, street, tacticalZero, thrown111, wrongField } from './specials';
import { outFor, replay, startFor, type MatchView } from './match';
import type { Match, Mode, OutMode } from './types';

export interface Filter {
  /** Leer = alle Modi außer DartPG */
  mode?: Mode;
  out?: OutMode;
  tour?: 'only' | 'none';
  from?: number;
  to?: number;
}

export interface Rate {
  hit: number;
  of: number;
}
export interface Best {
  value: number;
  match: string;
}

export interface Stats {
  matches: Rate;
  sets: Rate;
  legs: Rate;
  /** Punkte und Darts aller X01-Aufnahmen */
  x01: { points: number; darts: number; turns: number };
  first3: { points: number; darts: number };
  first9: { points: number; darts: number };
  bestMatch?: Best;
  bestSet?: Best;
  bestLeg?: Best;
  /** Mittelwert der Averages je Match, Satz und Leg */
  avgMatch?: number;
  avgSet?: number;
  avgLeg?: number;
  shortestLeg?: Best;
  /** Kürzestes gewonnenes Leg je Startpunktzahl */
  short301?: Best;
  short501?: Best;
  short701?: Best;
  highestCheckout?: Best;
  bestTurn?: Best;
  /** Aufnahmen ab Punktzahl */
  over: Record<number, number>;
  /** Dasselbe für überworfene Aufnahmen, mit den geworfenen Punkten */
  overBust: Record<number, number>;
  /** Triple 0: drei Darts ohne Treffer, getrennt nach „stand auf einem Ein-Dart-Finish“ */
  blank: { scoring: number; finish: number };
  littler: Rate;
  /** 106 über D8, D25, D20: Versuche nach Anzahl der Treffer in Folge, [0, nur D8, D8 + D25, geschafft] */
  gag106: [number, number, number, number];
  /** Dasselbe über zwei Aufnahmen verteilt, zählt nur bei Erfolg */
  quasi106: number;
  /** Checks ab Punktzahl */
  finishes: Record<number, number>;
  /** Checks, die alle drei Darts gebraucht haben */
  finish3: number;
  /** Besondere Checks nach Namen. Ein Check kann mehrfach zählen, etwa als Big Fish und Bullseye-Finish. */
  checks: Record<string, number>;
  /** Checks nur mit Bulls, nach dem Rest vor der Aufnahme */
  bulls: Record<number, number>;
  /** Zweimal hintereinander dieselben drei Darts */
  ditto: number;
  /** Aufnahmen mit Taktischer Null */
  tactical: number;
  /** Falsche Doubles und Triples: „D6 statt D10“, „T1 statt T20“ */
  wrong: Record<string, number>;
  /** Darts, bei denen eine Single ein Finish stellen sollte */
  lay: Rate;
  /** X01-Matches ab diesem Average */
  good: Record<number, number>;
  checkout: Rate;
  /** Dasselbe je Feld, „D16“: Darts auf dieses Feld und Checks damit */
  aimed: Record<string, number>;
  checkedOn: Record<string, number>;
  /** Ausbullen: Teilnahmen, Siege und Summe der Plätze */
  bull: { of: number; won: number; places: number };
  setup: Rate;
  fix: Rate;
  busts: number;
  darts: number;
  misses: number;
  /** Treffer je Feld: [Single, Double, Triple] */
  fields: Record<number, [number, number, number]>;
  specials: Partial<Record<Special, number>>;
  holes: Record<number, number>;
  named: Record<string, number>;
  /** Vollständige Aufnahmen aller Modi */
  fullTurns: number;
  /** Alle geworfenen Punkte aller Modi, auch die aus überworfenen Aufnahmen */
  thrown: number;
  /** Davon überworfen, nur X01 */
  bustPoints: number;
  /** X01-Matches, in denen der Spieler geworfen hat */
  x01Matches: number;
  /** Punkte und Darts je Position in der Aufnahme, nur X01. Überworfene Aufnahmen bringen wie beim Average 0 Punkte. */
  nth: { points: [number, number, number]; darts: [number, number, number]; highPoints: [number, number, number]; highDarts: [number, number, number] };
  tries: {
    /** Darts auf ein Finish und Checks, je nach Position in der Aufnahme */
    of: [number, number, number];
    hit: [number, number, number];
    /** Aufnahmen mit mindestens einem Dart auf ein Finish */
    turns: Rate;
    /** Legs mit mindestens einem Dart auf ein Finish, und wie oft schon der erste davon saß */
    first: Rate;
    /** Gecheckte Legs nach der Anzahl der Darts auf ein Finish, 6 = 6 oder mehr */
    need: Record<number, number>;
    /** Summe dieser Darts */
    darts: number;
  };
  /** So oft hat sich der Spieler dieses Feld zum Check gestellt, „D16“ */
  left: Record<string, number>;
  /** Geschätzte Ziele und Abstände, siehe aim.ts */
  aim: AimCount;
  mpr: { marks: number; rounds: number };
}

export const OVER = [95, 100, 133, 140, 180];
export const FINISHES = [80, 100, 120, 140, 160];
export const GOOD = [40, 50, 60, 70, 80];
/** Ab diesem Average zählt ein X01-Match als gutes Match */
export const GOOD_FROM = 50;

const rate = (): Rate => ({ hit: 0, of: 0 });
export const emptyStats = (): Stats => ({
  matches: rate(), sets: rate(), legs: rate(),
  x01: { points: 0, darts: 0, turns: 0 },
  first3: { points: 0, darts: 0 }, first9: { points: 0, darts: 0 },
  over: Object.fromEntries(OVER.map((n) => [n, 0])),
  overBust: Object.fromEntries(OVER.map((n) => [n, 0])), blank: { scoring: 0, finish: 0 }, littler: rate(), gag106: [0, 0, 0, 0], quasi106: 0,
  finishes: Object.fromEntries(FINISHES.map((n) => [n, 0])), finish3: 0, checks: {}, bulls: {}, ditto: 0, tactical: 0, wrong: {}, lay: rate(),
  good: Object.fromEntries(GOOD.map((n) => [n, 0])),
  checkout: rate(), aimed: {}, checkedOn: {}, bull: { of: 0, won: 0, places: 0 }, setup: rate(), fix: rate(),
  busts: 0, darts: 0, misses: 0, fields: {}, specials: {}, holes: {}, named: {}, fullTurns: 0,
  thrown: 0, bustPoints: 0, x01Matches: 0,
  nth: { points: [0, 0, 0], darts: [0, 0, 0], highPoints: [0, 0, 0], highDarts: [0, 0, 0] },
  tries: { of: [0, 0, 0], hit: [0, 0, 0], turns: rate(), first: rate(), need: {}, darts: 0 }, left: {}, aim: noAim(),
  mpr: { marks: 0, rounds: 0 },
});

/** DartPG zählt nur für sich: Fähigkeiten verändern Punkte und Würfe, zusammen mit den anderen Modi wären die Zahlen verfälscht. */
export const inAllModes = (m: Match) => m.cfg.mode !== 'dartpg';
export const matchesFilter = (m: Match, f: Filter) =>
  (f.mode ? m.cfg.mode === f.mode : inAllModes(m)) &&
  (!f.out || (m.cfg.mode === 'x01' && m.cfg.out === f.out)) &&
  (!f.tour || (f.tour === 'only') === !!m.tour) &&
  (!f.from || m.at >= f.from) &&
  (!f.to || m.at < f.to);

const avg3 = (s: { points: number; darts: number }) => (s.darts ? (s.points / s.darts) * 3 : 0);

type Sum = { sum: number; n: number };
const sum = (): Sum => ({ sum: 0, n: 0 });
const push = (a: Sum, value: number) => { a.sum += value; a.n++; };
const mean = (sum: number, n: number) => (n ? sum / n : undefined);
const top = (b: Best | undefined, value: number, match: string, low = false): Best =>
  !b || (low ? value < b.value : value > b.value) ? { value, match } : b;

/**
 * Das Feld, auf das bei diesem Ein-Dart-Finish gezielt wurde. Bei einem Treffer ist es bekannt, sonst gilt das übliche:
 * erst das Double, bei Single Out die Single, sonst das Triple.
 */
export function targetOf(rest: number, out: OutMode, hit?: Dart): string {
  if (hit) return hit.c ? 'Loch 8' : dartLabel(hit);
  if (out === 'single' && (rest <= 20 || rest === 25)) return String(rest);
  return dartLabel(oneDartFinish(rest, 'double') ? { s: rest / 2, m: 2 } : { s: rest / 3, m: 3 });
}

/** Über diesem Rest wird gepunktet, darunter könnte ein Dart schon dem Check gelten */
export const SCORING = 170;
/**
 * Felder, die sich ein Spieler in einer Aufnahme zum Check gestellt hat. Wer von einem Finish auf ein anderes rutscht (S16 statt D16),
 * hat sich nichts ausgesucht. 50 Rest zählt nur, wenn er am Ende steht: Mit Darts in der Hand ist er meist nur Durchgang.
 */
function laidFields(t: MatchView['legs'][number]['turns'][number], out: OutMode): string[] {
  return t.darts.flatMap((_, i) => {
    const from = t.rests[i];
    const end = i === t.darts.length - 1;
    const to = end ? t.after : t.rests[i + 1];
    if (to <= 0 || to === from || (to === 50 && !end) || !oneDartFinish(to, out) || (oneDartFinish(from, out) && from !== 50)) return [];
    return [targetOf(to, out)];
  });
}

/** Wertet ein Match für einen Spieler aus. `mpr.rounds` zählt hier noch Darts. */
function matchStats(m: Match, p: string, v: MatchView): Part {
  const s = emptyStats();
  const avgs = { m: sum(), s: sum(), l: sum() };
  s.matches.of++;
  if (v.winner === p) s.matches.hit++;
  s.sets.hit += v.sets[p];
  s.sets.of += Object.values(v.sets).reduce((a, b) => a + b, 0);
  const out = outFor(m.cfg, p);
  const total = { points: 0, darts: 0 };
  const perSet: Record<number, { points: number; darts: number }> = {};

  v.legs.forEach((leg, li) => {
    if (leg.winner) {
      s.legs.of++;
      if (leg.winner === p) s.legs.hit++;
    }
    // Ab dem zweiten Leg steht das Ergebnis auch in älteren Matches fest: Dort ist es die Wurfreihenfolge
    const { bull, bulls = bull ? [bull] : li && m.cfg.legOrder === 'bull' ? [leg.clean.order] : [] } = leg.clean;
    const place = (bulls.find((b) => b.length > 1 && b.includes(p)) ?? []).indexOf(p) + 1;
    if (place) {
      s.bull.of++;
      s.bull.places += place;
      if (place === 1) s.bull.won++;
    }
    const legSum = { points: 0, darts: 0 };
    const count = (name: string) => { s.named[name] = (s.named[name] ?? 0) + 1; };
    const score = Object.fromEntries(leg.clean.order.map((o) => [o, startFor(m.cfg, o)]));
    /** Stand aller nach jeder Aufnahme von `p`, nur X01 */
    const stands: Record<string, number>[] = [];
    const turns = leg.turns.filter((t) => {
      if (m.cfg.mode === 'x01') {
        score[t.p] = t.after;
        if (t.p === p) stands.push({ ...score });
      }
      return t.p === p;
    });
    const scoring: Dart[] = [];
    /** Darts auf ein Finish in diesem Leg */
    let chances = 0;
    turns.forEach((t, ti) => {
      t.darts.forEach((d) => {
        s.darts++;
        s.thrown += points(d);
        if (d.x) {
          const x = d.x === 'curse' ? 'oops' : d.x;
          s.specials[x] = (s.specials[x] ?? 0) + 1;
          if (d.x === 'hole' && d.n) s.holes[d.n] = (s.holes[d.n] ?? 0) + 1;
        }
        if (d.x || !d.s) s.misses++;
        else (s.fields[d.s] ??= [0, 0, 0])[d.m - 1]++;
      });
      const n = detectTurn(t);
      if (n && !isFinish(n)) count(n.name);
      if (misdialed(t.darts)) count('Verwählt!');
      if (t.darts.length === 3) {
        s.fullTurns++;
        if (isBlank(t)) s.blank[m.cfg.mode === 'x01' && blankCheck(t, out) ? 'finish' : 'scoring']++;
      }
      if (m.cfg.mode === 'cricket') {
        s.mpr.marks += t.scored;
        s.mpr.rounds += t.darts.length;
      }
      if (m.cfg.mode !== 'x01') return;

      // Überworfene Aufnahmen zählen wie üblich mit 3 Darts und 0 Punkten
      const darts = t.bust ? 3 : t.darts.length;
      legSum.points += t.scored;
      legSum.darts += darts;
      s.x01.turns++;
      if (t.bust) s.busts++;
      if (ti < 1) { s.first3.points += t.scored; s.first3.darts += darts; }
      if (ti < 3) { s.first9.points += t.scored; s.first9.darts += darts; }
      const thrown = t.bust ? t.darts.reduce((a, d) => a + points(d), 0) : t.scored;
      if (t.bust) s.bustPoints += thrown;
      if (thrown >= OVER[0]) for (const n of OVER) if (thrown >= n) (t.bust ? s.overBust : s.over)[n]++;
      s.bestTurn = top(s.bestTurn, t.scored, m.id);
      for (const { name } of detectInLeg(turns, ti, out, () => canCheck(stands[ti], p, (o) => outFor(m.cfg, o)))) count(name);
      const made = thrown111(t);
      if (made) count(made.name);
      const row = !t.open && t.after !== t.before && street(stands[ti], p);
      if (row) count(row.name);
      if (ditto(turns, ti)) s.ditto++;
      if (tacticalZero(t)) s.tactical++;
      t.darts.forEach((d, i) => {
        const n = t.bust ? 0 : points(d);
        s.nth.points[i] += n;
        s.nth.darts[i]++;
        if (t.rests[i] <= SCORING) return;
        s.nth.highPoints[i] += n;
        s.nth.highDarts[i]++;
        scoring.push(d);
      });
      if (!t.bust) for (const field of laidFields(t, out)) s.left[field] = (s.left[field] ?? 0) + 1;
      const had = chances;
      const gag = gag106(t);
      if (gag !== undefined) s.gag106[gag]++;
      t.darts.forEach((d, i) => {
        const l = littler(t, i, out);
        if (l) {
          s.littler.of++;
          if (l === 'hit') s.littler.hit++;
        }
        const wrong = wrongField(d, t.rests[i], out, 3 - i);
        if (wrong) s.wrong[wrong] = (s.wrong[wrong] ?? 0) + 1;
        const lay = laySingle(d, t.rests[i], out);
        if (lay) {
          s.lay.of++;
          if (lay === 'hit') s.lay.hit++;
        }
        const hole = d.c;
        if (!oneDartFinish(t.rests[i], out) && !hole) return;
        const last = i === t.darts.length - 1;
        s.checkout.of++;
        chances++;
        s.tries.of[i]++;
        if (last && t.won) s.tries.hit[i]++;
        const double = t.rests[i] / 2;
        const close = out !== 'single' && t.rests[i] <= 40 && double % 1 === 0 && !hole && placed(d) && aimedDouble(double, d);
        if (close) countAim(s.aim, 'D', close);
        const field = targetOf(t.rests[i], out, last && t.won ? d : undefined);
        s.aimed[field] = (s.aimed[field] ?? 0) + 1;
        if (last && t.won) {
          s.checkout.hit++;
          s.checkedOn[field] = (s.checkedOn[field] ?? 0) + 1;
        }
        else if (!last && !oneDartFinish(t.rests[i + 1], out)) {
          // Finish verpasst und kein Ein-Dart-Finish mehr: Bringt der Rest der Aufnahme wieder eines?
          s.fix.of++;
          if (!t.bust && (t.won || t.rests.slice(i + 2).concat(t.after).some((r) => oneDartFinish(r, out)))) s.fix.hit++;
        }
      });
      if (chances > had) {
        s.tries.turns.of++;
        if (t.won) s.tries.turns.hit++;
      }
      if (t.before <= 170 && !oneDartFinish(t.before, out) && !t.won && !t.open) {
        s.setup.of++;
        if (!t.bust && oneDartFinish(t.after, out)) s.setup.hit++;
      }
      if (!t.won) return;
      s.highestCheckout = top(s.highestCheckout, t.before, m.id);
      for (const n of FINISHES) if (t.before >= n) s.finishes[n]++;
      if (t.darts.length === 3) s.finish3++;
      for (const { kind } of finishesOf(t)) if (kind !== '106') s.checks[kind] = (s.checks[kind] ?? 0) + 1; // die 106 hat eine eigene Zeile mit Versuchen
      if (bullsOnly(t)) s.bulls[t.before] = (s.bulls[t.before] ?? 0) + 1;
      if (quasi106(turns, ti)) s.quasi106++;
    });
    if (scoring.length) countScoring(s.aim, scoring);
    if (chances) {
      s.tries.first.of++;
      if (leg.winner === p) {
        if (chances === 1) s.tries.first.hit++;
        s.tries.need[Math.min(chances, 6)] = (s.tries.need[Math.min(chances, 6)] ?? 0) + 1;
        s.tries.darts += chances;
      }
    }
    if (!legSum.darts) return;
    total.points += legSum.points;
    total.darts += legSum.darts;
    const set = (perSet[v.setOf[li]] ??= { points: 0, darts: 0 });
    set.points += legSum.points;
    set.darts += legSum.darts;
    push(avgs.l, avg3(legSum));
    if (leg.winner === p) {
      s.bestLeg = top(s.bestLeg, avg3(legSum), m.id);
      s.shortestLeg = top(s.shortestLeg, legSum.darts, m.id, true);
      const start = startFor(m.cfg, p);
      if (start === 301 || start === 501 || start === 701) s[`short${start}`] = top(s[`short${start}`], legSum.darts, m.id, true);
    }
  });
  if (!total.darts) return toPart(s, avgs);
  s.x01Matches++;
  s.x01.points += total.points;
  s.x01.darts += total.darts;
  push(avgs.m, avg3(total));
  s.bestMatch = top(s.bestMatch, avg3(total), m.id);
  for (const n of GOOD) if (avg3(total) >= n) s.good[n]++;
  for (const x of Object.values(perSet)) {
    push(avgs.s, avg3(x));
    s.bestSet = top(s.bestSet, avg3(x), m.id);
  }
  return toPart(s, avgs);
}

/**
 * Beitrag eines Spielers in einem Match. Davon gibt es zwei je Match, als Objekte wären es bei vielen Matches etliche MB.
 * `counts`: alle Zähler über 0, je Zahl die Nummer aus `slots` (obere Bits) und der Wert (untere 20 Bits).
 * `marks`: Summe und Anzahl der Averages je Match, Satz und Leg, dann die Bestwerte wie in BESTS, -1 = keiner.
 */
interface Part {
  counts: number[];
  marks: number[];
}
const BITS = 20;
const MAX = 2 ** BITS - 1;
const BESTS = ['bestMatch', 'bestSet', 'bestLeg', 'shortestLeg', 'highestCheckout', 'bestTurn', 'short301', 'short501', 'short701'] as const;
/** Hier ist der kleinste Wert der beste */
export const isLow = (k: string) => k.startsWith('short');
const FIRST_BEST = 6;

/** Nummern der Zähler, verschachtelt wie Stats. Neue Zähler bekommen beim ersten Auftreten eine Nummer. */
interface Slots { [key: string]: number | Slots }
const slots: Slots = {};
let used = 0;

function flatten(x: Record<string, unknown>, at: Slots, out: number[]) {
  for (const k in x) {
    const v = x[k];
    if (typeof v === 'number') {
      if (!v) continue;
      const slot = (at[k] = at[k] ?? used++) as number;
      for (let rest = v; rest > 0; rest -= MAX) out.push(slot * (MAX + 1) + Math.min(rest, MAX));
    } else if (v && !('match' in (v as object))) flatten(v as Record<string, unknown>, (at[k] = at[k] ?? {}) as Slots, out);
  }
}
/** Gegenstück zu flatten: trägt die Summen in leere Stats ein. */
function fill(x: Record<string, unknown>, at: Slots, sums: number[]) {
  for (const k in at) {
    const slot = at[k];
    if (typeof slot === 'number') {
      if (sums[slot]) x[k] = sums[slot];
      continue;
    }
    // Nur die getroffenen Felder fehlen in leeren Stats, sie kommen mit dem ersten Treffer dazu
    if (!x[k] && !Object.values(slot).some((n) => sums[n as number])) continue;
    fill((x[k] = x[k] ?? [0, 0, 0]) as Record<string, unknown>, slot, sums);
  }
}

function add(counts: number[], sums: number[]) {
  for (const n of counts) sums[n >>> BITS] = (sums[n >>> BITS] ?? 0) + (n & MAX);
}

function toPart(s: Stats, avgs: Record<'m' | 's' | 'l', Sum>): Part {
  const counts: number[] = [];
  flatten(s as unknown as Record<string, unknown>, slots, counts);
  // slice: push hält sonst Platz auf Vorrat
  return { counts: counts.slice(), marks: [...[avgs.m, avgs.s, avgs.l].flatMap((a) => [a.sum, a.n]), ...BESTS.map((k) => s[k]?.value ?? -1)] };
}

/** Match-Objekte werden nie verändert, nur ersetzt. Darum darf der Beitrag jedes Spielers hängen bleiben. */
const parts = new WeakMap<Match, Part[]>();
/** Gespeicherte Beiträge, die noch niemand gebraucht hat */
const texts = new WeakMap<Match, string>();
function partsOf(m: Match): Part[] {
  let known = parts.get(m);
  if (!known) {
    const text = texts.get(m);
    texts.delete(m);
    parts.set(m, (known = text ? fromText(text) : []));
  }
  return known;
}
function partOf(m: Match, i: number, view: (m: Match) => MatchView): Part {
  const known = partsOf(m);
  return (known[i] = known[i] ?? matchStats(m, m.players[i], view(m)));
}
/** Rechnet die Beiträge aller Spieler eines Matches vor, siehe store.ts. */
export const prepareStats = (m: Match, view: (m: Match) => MatchView) => m.players.forEach((_, i) => partOf(m, i, view));
/** Gibt die Beiträge an eine andere Fassung desselben Matches weiter. */
export const keepStats = (from: Match, to: Match) => void parts.set(to, partsOf(from));

/** Zum Speichern stehen die Zähler unter ihren Namen, die Nummern aus `slots` gelten nur bis zum Schließen der App. */
type Counted = { [key: string]: number | Counted };
function named(at: Slots, sums: number[]): Counted | undefined {
  const out: Counted = {};
  for (const k in at) {
    const slot = at[k];
    const v = typeof slot === 'number' ? sums[slot] : named(slot, sums);
    if (v) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}
/** Beiträge aller Spieler als Text, nach `prepareStats` */
export const saveStats = (m: Match) =>
  JSON.stringify(partsOf(m).map(({ counts, marks }) => {
    const sums: number[] = [];
    add(counts, sums);
    return [named(slots, sums) ?? {}, marks];
  }));
export const loadStats = (m: Match, text: string) => void texts.set(m, text);
const fromText = (text: string) =>
  (JSON.parse(text) as [Counted, number[]][]).map(([x, marks]): Part => {
    const counts: number[] = [];
    flatten(x, slots, counts);
    return { counts: counts.slice(), marks };
  });

/** Wertet beendete Matches aus. `player` leer = alle Profile zusammen, als Funktion = alle, für die sie zutrifft. */
export function computeStats(matches: Match[], player?: string | ((p: string) => boolean), view: (m: Match) => MatchView = replay): Stats {
  const s = emptyStats();
  const sums: number[] = [];
  const marks = [0, 0, 0, 0, 0, 0];
  for (const m of matches) {
    m.players.forEach((p, i) => {
      if (typeof player === 'function' ? !player(p) : player && p !== player) return;
      const part = partOf(m, i, view);
      add(part.counts, sums);
      for (let j = 0; j < FIRST_BEST; j++) marks[j] += part.marks[j];
      BESTS.forEach((k, j) => {
        const value = part.marks[FIRST_BEST + j];
        if (value >= 0) s[k] = top(s[k], value, m.id, isLow(k));
      });
    });
  }
  fill(s as unknown as Record<string, unknown>, slots, sums);
  s.mpr.rounds /= 3;
  s.avgMatch = mean(marks[0], marks[1]);
  s.avgSet = mean(marks[2], marks[3]);
  s.avgLeg = mean(marks[4], marks[5]);
  return s;
}

export const average = avg3;
/** Anzahl der falschen Doubles (`D`) oder Triples (`T`) */
export const wrongs = (s: Stats, ring: 'D' | 'T') => Object.entries(s.wrong).reduce((n, [k, c]) => (k[0] === ring ? n + c : n), 0);

export interface FormPoint {
  match: string;
  at: number;
  /** 3-Dart-Average je Spieler, der in diesem Match X01 geworfen hat */
  avg: Record<string, number>;
}

/** Averages der letzten X01-Matches, ältestes zuerst. */
export function form(matches: Match[], players: string[], limit = 20, view: (m: Match) => MatchView = replay): FormPoint[] {
  return matches
    .filter((m) => m.cfg.mode === 'x01' && players.some((p) => m.players.includes(p)))
    .sort((a, b) => a.at - b.at)
    .slice(-limit)
    .map((m) => {
      const avg: Record<string, number> = {};
      for (const p of players) {
        if (!m.players.includes(p)) continue;
        const own = partOf(m, m.players.indexOf(p), view).marks[FIRST_BEST]; // bestes Match, hier das einzige
        if (own >= 0) avg[p] = own;
      }
      return { match: m.id, at: m.at, avg };
    });
}
