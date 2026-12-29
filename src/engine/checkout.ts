import { ALL_TARGETS, points, type Dart } from './board';
import type { OutMode } from './types';

export const canFinish = (d: Dart, out: OutMode) =>
  out === 'single' || d.m === 2 || (out === 'master' && d.m === 3);

const finishes = (out: OutMode) => new Set(ALL_TARGETS.filter((d) => canFinish(d, out)).map(points));
const FINISHES: Record<OutMode, Set<number>> = { double: finishes('double'), master: finishes('master'), single: finishes('single') };
/** Mit genau einem Dart zu beenden? */
export const oneDartFinish = (rest: number, out: OutMode) => FINISHES[out].has(rest);

const LIKED: Record<number, number> = { 32: 0, 40: 0, 16: 1, 36: 1, 24: 2, 20: 2, 8: 2, 12: 3, 18: 3, 28: 3, 4: 3, 50: 6 };
const setupCost = (d: Dart) => {
  if (d.s === 25) return d.m === 2 ? 7 : 4;
  if (d.m === 1) return 0;
  if (d.m === 2) return 8;
  return 2 + (20 - d.s) * 0.35;
};
const finishCost = (d: Dart, out: OutMode) => {
  if (out === 'single' && d.m === 1) return d.s === 25 ? 3 : 0;
  if (d.m === 3) return 5 + (20 - d.s) * 0.1;
  return LIKED[points(d)] ?? 4 + (d.s % 2);
};

export interface Route {
  darts: Dart[];
  cost: number;
}

const routes = new Map<string, Route[]>();
/** Beste Wege zum Check, der kürzeste und bequemste zuerst. */
export function checkouts(rest: number, darts: number, out: OutMode, limit = 3): Route[] {
  const key = `${rest} ${darts} ${out} ${limit}`;
  let found = routes.get(key);
  if (!found) routes.set(key, (found = search(rest, darts, out, limit)));
  return found;
}

/** Zweimal dasselbe Double, etwa D16 D16 bei 64 */
export const isDoubleDouble = ([a, b, ...more]: Dart[]) => !more.length && !!b && a.m === 2 && b.m === 2 && a.s === b.s;

function search(rest: number, darts: number, out: OutMode, limit: number): Route[] {
  const found: Route[] = [];
  const walk = (left: number, path: Dart[], cost: number) => {
    for (const d of ALL_TARGETS) {
      const p = points(d);
      if (p === left && canFinish(d, out)) found.push({ darts: [...path, d], cost: cost + finishCost(d, out) });
      else if (p < left && path.length + 1 < darts) {
        const more = darts - path.length - 1;
        if (left - p > more * 60) continue;
        // zwei Vorbereitungsdarts nur in absteigender Reihenfolge, sonst entstehen Dubletten
        const prev = path[path.length - 1];
        if (prev && points(prev) < p) continue;
        walk(left - p, [...path, d], cost + 10 + setupCost(d));
      }
    }
  };
  if (rest > 0 && rest <= 60 * darts) walk(rest, [], 0);
  found.sort((a, b) => a.cost - b.cost);
  const best = found.slice(0, limit);
  // Der Weg über zweimal dasselbe Double ist nie der bequemste, soll aber immer dabei sein. In der kurzen Liste nur, wenn ein Dart allein nicht reicht.
  if (limit > 2 && out !== 'single' && (limit > 3 || !oneDartFinish(rest, out)) && !best.some((r) => isDoubleDouble(r.darts))) {
    const twice = found.find((r) => isDoubleDouble(r.darts));
    if (twice) best.splice(limit - 1, 1, twice);
  }
  return best;
}
