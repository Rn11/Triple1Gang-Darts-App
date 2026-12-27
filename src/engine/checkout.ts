import { ALL_TARGETS, points, type Dart } from './board';
import type { OutMode } from './types';

export const canFinish = (d: Dart, out: OutMode) =>
  out === 'single' || d.m === 2 || (out === 'master' && d.m === 3);

/** Mit genau einem Dart zu beenden? */
export const oneDartFinish = (rest: number, out: OutMode) =>
  ALL_TARGETS.some((d) => points(d) === rest && canFinish(d, out));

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

/** Beste Wege zum Check, der kürzeste und bequemste zuerst. */
export function checkouts(rest: number, darts: number, out: OutMode, limit = 3): Route[] {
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
  return found.sort((a, b) => a.cost - b.cost).slice(0, limit);
}
