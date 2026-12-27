import { type Special } from './board';
import { oneDartFinish } from './checkout';
import { detect } from './specials';
import { outFor, replay, type MatchView } from './match';
import type { Match, Mode, OutMode } from './types';

export interface Filter {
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
  highestCheckout?: Best;
  bestTurn?: Best;
  /** Aufnahmen ab Punktzahl */
  over: Record<number, number>;
  checkout: Rate;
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
  namedKinds: Record<string, number>;
  /** Vollständige Aufnahmen aller Modi */
  fullTurns: number;
  mpr: { marks: number; rounds: number };
}

export const OVER = [95, 100, 133, 140, 180];

const rate = (): Rate => ({ hit: 0, of: 0 });
export const emptyStats = (): Stats => ({
  matches: rate(), sets: rate(), legs: rate(),
  x01: { points: 0, darts: 0, turns: 0 },
  first3: { points: 0, darts: 0 }, first9: { points: 0, darts: 0 },
  over: Object.fromEntries(OVER.map((n) => [n, 0])),
  checkout: rate(), setup: rate(), fix: rate(),
  busts: 0, darts: 0, misses: 0, fields: {}, specials: {}, holes: {}, named: {}, namedKinds: {}, fullTurns: 0,
  mpr: { marks: 0, rounds: 0 },
});

export const matchesFilter = (m: Match, f: Filter) =>
  (!f.mode || m.cfg.mode === f.mode) &&
  (!f.out || (m.cfg.mode === 'x01' && m.cfg.out === f.out)) &&
  (!f.tour || (f.tour === 'only') === !!m.tour) &&
  (!f.from || m.at >= f.from) &&
  (!f.to || m.at < f.to);

const avg3 = (s: { points: number; darts: number }) => (s.darts ? (s.points / s.darts) * 3 : 0);
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : undefined);

/** Wertet beendete Matches aus. `player` leer = alle Profile zusammen. */
export function computeStats(matches: Match[], player?: string, view: (m: Match) => MatchView = replay): Stats {
  const s = emptyStats();
  const avgs = { m: [] as number[], s: [] as number[], l: [] as number[] };
  const top = (b: Best | undefined, value: number, m: Match, low = false): Best =>
    !b || (low ? value < b.value : value > b.value) ? { value, match: m.id } : b;

  for (const m of matches) {
    const v = view(m);
    for (const p of player ? m.players.filter((x) => x === player) : m.players) {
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
        const legSum = { points: 0, darts: 0 };
        const turns = leg.turns.filter((t) => t.p === p);
        turns.forEach((t, ti) => {
          t.darts.forEach((d) => {
            s.darts++;
            if (d.x) {
              s.specials[d.x] = (s.specials[d.x] ?? 0) + 1;
              if (d.x === 'hole' && d.n) s.holes[d.n] = (s.holes[d.n] ?? 0) + 1;
            }
            if (d.x || !d.s) s.misses++;
            else (s.fields[d.s] ??= [0, 0, 0])[d.m - 1]++;
          });
          if (t.darts.length === 3) {
            s.fullTurns++;
            const n = detect(t.darts);
            if (n) {
              s.named[n.name] = (s.named[n.name] ?? 0) + 1;
              s.namedKinds[n.kind] = (s.namedKinds[n.kind] ?? 0) + 1;
            }
          }
          if (m.cfg.mode === 'cricket') {
            s.mpr.marks += t.scored;
            s.mpr.rounds += t.darts.length / 3;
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
          for (const n of OVER) if (t.scored >= n) s.over[n]++;
          s.bestTurn = top(s.bestTurn, t.scored, m);
          t.darts.forEach((d, i) => {
            const hole = d.c;
            if (!oneDartFinish(t.rests[i], out) && !hole) return;
            const last = i === t.darts.length - 1;
            s.checkout.of++;
            if (last && t.won) s.checkout.hit++;
            else if (!last && !oneDartFinish(t.rests[i + 1], out)) {
              // Finish verpasst und kein Ein-Dart-Finish mehr: Bringt der Rest der Aufnahme wieder eines?
              s.fix.of++;
              if (!t.bust && (t.won || t.rests.slice(i + 2).concat(t.after).some((r) => oneDartFinish(r, out)))) s.fix.hit++;
            }
          });
          if (t.before <= 170 && !oneDartFinish(t.before, out) && !t.won && !t.open) {
            s.setup.of++;
            if (!t.bust && oneDartFinish(t.after, out)) s.setup.hit++;
          }
          if (t.won) s.highestCheckout = top(s.highestCheckout, t.before, m);
        });
        if (!legSum.darts) return;
        total.points += legSum.points;
        total.darts += legSum.darts;
        const set = (perSet[v.setOf[li]] ??= { points: 0, darts: 0 });
        set.points += legSum.points;
        set.darts += legSum.darts;
        avgs.l.push(avg3(legSum));
        if (leg.winner === p) {
          s.bestLeg = top(s.bestLeg, avg3(legSum), m);
          s.shortestLeg = top(s.shortestLeg, legSum.darts, m, true);
        }
      });
      if (!total.darts) continue;
      s.x01.points += total.points;
      s.x01.darts += total.darts;
      avgs.m.push(avg3(total));
      s.bestMatch = top(s.bestMatch, avg3(total), m);
      for (const x of Object.values(perSet)) {
        avgs.s.push(avg3(x));
        s.bestSet = top(s.bestSet, avg3(x), m);
      }
    }
  }
  s.avgMatch = mean(avgs.m);
  s.avgSet = mean(avgs.s);
  s.avgLeg = mean(avgs.l);
  return s;
}

export const average = avg3;
