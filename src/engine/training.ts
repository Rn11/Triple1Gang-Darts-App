import { ALL_TARGETS, dartLabel, points, type Dart } from './board';
import { canFinish } from './checkout';
import type { OutMode } from './types';

export type TrainingKind = 'scoring' | 'checkout';

/** Eine Übung. Zählt nicht zur Statistik der Matches. */
export interface Training {
  id: string;
  at: number;
  /** Zeitpunkt der letzten Eingabe */
  last?: number;
  done?: number;
  /** Immer genau einer, als Liste wie bei Matches, damit zusammengeführte Profile umgeschrieben werden */
  players: string[];
  kind: TrainingKind;
  /** Scoring: Anzahl der Aufnahmen */
  rounds: number;
  /** Check-outs: Ziel jeder Aufnahme */
  targets: Dart[];
  out: OutMode;
  turns: Dart[][];
}

export const isTraining = (t: Training) =>
  Array.isArray(t.players) && Array.isArray(t.turns) && Array.isArray(t.targets) && typeof t.at === 'number' && typeof t.rounds === 'number' && (t.kind === 'scoring' || t.kind === 'checkout');

/** Felder, mit denen man checken darf, die Zahlen aufsteigend, Doubles vor Triples. Bei Single Out nur die Singles, der Rest wäre dasselbe wie bei Master Out. */
export const fieldsFor = (out: OutMode): Dart[] =>
  ALL_TARGETS.filter((d) => (out === 'single' ? d.m === 1 : canFinish(d, out))).sort((a, b) => a.m - b.m || a.s - b.s);

export function newTraining(x: Pick<Training, 'id' | 'at' | 'kind' | 'rounds' | 'out'> & { player: string; fields: Dart[]; mix: boolean }, rnd = Math.random): Training {
  const targets: Dart[] = [];
  if (x.kind === 'checkout') {
    for (let r = 0; r < x.rounds; r++) {
      const list = [...x.fields];
      // Je Durchgang gemischt, so kommt jedes Feld gleich oft und nie lange nicht dran
      if (x.mix) for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      targets.push(...list);
    }
  }
  return { id: x.id, at: x.at, players: [x.player], kind: x.kind, rounds: x.kind === 'checkout' ? targets.length : x.rounds, targets, out: x.out, turns: [] };
}

export const isHit = (d: Dart, target: Dart) => !d.x && d.s === target.s && d.m === target.m;
const ended = (t: Training, i: number) => {
  const darts = t.turns[i];
  return darts.length === 3 || (t.kind === 'checkout' && darts.some((d) => isHit(d, t.targets[i])));
};

/** Laufende Aufnahme: `turn` = ihre Nummer ab 0, `over` = alle Aufnahmen sind geworfen */
export function progress(t: Training): { turn: number; darts: Dart[]; over: boolean; target?: Dart } {
  const n = t.turns.length;
  const open = n > 0 && !ended(t, n - 1);
  const turn = open ? n - 1 : n;
  return { turn, darts: open ? t.turns[turn] : [], over: turn >= t.rounds, target: t.targets[turn] };
}

export function addDart(t: Training, d: Dart): Training {
  const { turn, darts, over } = progress(t);
  return over ? t : { ...t, turns: [...t.turns.slice(0, turn), [...darts, d]] };
}
export function undoDart(t: Training): Training {
  const n = t.turns.length;
  if (!n) return t;
  const { done: _done, ...rest } = t;
  const last = t.turns[n - 1].slice(0, -1);
  return { ...rest, turns: last.length ? [...t.turns.slice(0, -1), last] : t.turns.slice(0, -1) };
}

export interface Rated { hit: number; of: number }
export interface TrainingResult {
  darts: number;
  points: number;
  /** Punkte je vollständiger oder laufender Aufnahme */
  scores: number[];
  best: number;
  triples: number;
  misses: number;
  /** Aufnahmen ab 60, 100, 140 und 180 */
  over: Record<number, number>;
  /** Check-outs: Darts und Treffer, insgesamt und je Feld */
  check: Rated;
  fields: Record<string, Rated>;
  /** Treffer gleich mit dem ersten Dart */
  first: number;
}

export function trainingResult(t: Training): TrainingResult {
  const r: TrainingResult = { darts: 0, points: 0, scores: [], best: 0, triples: 0, misses: 0, over: { 60: 0, 100: 0, 140: 0, 180: 0 }, check: { hit: 0, of: 0 }, fields: {}, first: 0 };
  t.turns.forEach((darts, i) => {
    const sum = darts.reduce((n, d) => n + points(d), 0);
    r.darts += darts.length;
    r.points += sum;
    r.scores.push(sum);
    r.best = Math.max(r.best, sum);
    for (const n of [60, 100, 140, 180]) if (sum >= n) r.over[n]++;
    for (const d of darts) {
      if (d.x || !d.s) r.misses++;
      else if (d.m === 3) r.triples++;
    }
    if (t.kind !== 'checkout') return;
    const f = (r.fields[dartLabel(t.targets[i])] ??= { hit: 0, of: 0 });
    const hits = darts.filter((d) => isHit(d, t.targets[i])).length;
    f.of += darts.length;
    r.check.of += darts.length;
    f.hit += hits;
    r.check.hit += hits;
    if (darts.length && isHit(darts[0], t.targets[i])) r.first++;
  });
  return r;
}
/** Eine Zahl je Training für Verlauf und Vergleich: 3-Dart-Average oder Trefferquote in Prozent */
export const trainingValue = (t: Training): number => {
  const r = trainingResult(t);
  if (!r.darts) return 0;
  return t.kind === 'scoring' ? (r.points / r.darts) * 3 : (r.check.hit / r.check.of) * 100;
};
