import { countScoring, noAim, type AimCount } from './aim';
import { points, type Special } from './board';
import { detectTurn } from './specials';
import { isHit, trainingResult, trainingValue, type Rated, type Training } from './training';

export interface Top { value: number; id: string }
/** Alle Trainings zusammen, getrennt von der Statistik der Matches */
export interface PracticeStats {
  darts: number;
  misses: number;
  specials: Partial<Record<Special, number>>;
  scoring: {
    sessions: number;
    darts: number;
    points: number;
    turns: number;
    /** Punkte und Darts je Position in der Aufnahme */
    nth: { points: number; darts: number }[];
    over: Record<number, number>;
    triples: number;
    best?: Top;
    bestTurn?: Top;
    aim: AimCount;
    named: Record<string, number>;
  };
  checkout: {
    sessions: number;
    turns: number;
    check: Rated;
    /** Treffer je Position in der Aufnahme, mit den dort geworfenen Darts */
    nth: Rated[];
    fields: Record<string, Rated>;
    best?: Top;
  };
}

const better = (a: Top | undefined, value: number, id: string): Top => (!a || value > a.value ? { value, id } : a);

/** Nimmt nur beendete Trainings. Abgebrochene würden Bestwerte und Averages verzerren. */
export function practiceStats(list: Training[]): PracticeStats {
  const s: PracticeStats = {
    darts: 0, misses: 0, specials: {},
    scoring: { sessions: 0, darts: 0, points: 0, turns: 0, nth: [0, 1, 2].map(() => ({ points: 0, darts: 0 })), over: { 60: 0, 100: 0, 140: 0, 180: 0 }, triples: 0, aim: noAim(), named: {} },
    checkout: { sessions: 0, turns: 0, check: { hit: 0, of: 0 }, nth: [0, 1, 2].map(() => ({ hit: 0, of: 0 })), fields: {} },
  };
  for (const t of list) {
    if (!t.done) continue;
    const r = trainingResult(t);
    s.darts += r.darts;
    s.misses += r.misses;
    for (const d of t.turns.flat()) if (d.x) s.specials[d.x] = (s.specials[d.x] ?? 0) + 1;
    if (t.kind === 'scoring') {
      const x = s.scoring;
      x.sessions++;
      x.darts += r.darts;
      x.points += r.points;
      x.turns += t.turns.length;
      x.triples += r.triples;
      for (const n of Object.keys(x.over)) x.over[+n] += r.over[+n];
      x.best = better(x.best, trainingValue(t), t.id);
      x.bestTurn = better(x.bestTurn, r.best, t.id);
      for (const turn of t.turns) {
        turn.forEach((d, i) => { x.nth[i].points += points(d); x.nth[i].darts++; });
        const n = detectTurn({ darts: turn, before: 501, after: 1, bust: false, won: false });
        if (n) x.named[n.name] = (x.named[n.name] ?? 0) + 1;
      }
      countScoring(x.aim, t.turns.flat());
    } else {
      const x = s.checkout;
      x.sessions++;
      x.turns += t.turns.length;
      x.check.hit += r.check.hit;
      x.check.of += r.check.of;
      x.best = better(x.best, trainingValue(t), t.id);
      for (const k in r.fields) {
        const f = (x.fields[k] = x.fields[k] ?? { hit: 0, of: 0 });
        f.hit += r.fields[k].hit;
        f.of += r.fields[k].of;
      }
      t.turns.forEach((turn, n) => turn.forEach((d, i) => { x.nth[i].of++; if (isHit(d, t.targets[n])) x.nth[i].hit++; }));
    }
  }
  return s;
}
