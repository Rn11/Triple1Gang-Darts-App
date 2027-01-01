import { describe, expect, it } from 'vitest';
import { aimed, aimedDouble, aimsOf, precision } from '../src/engine/aim';
import { awards, type Career } from '../src/engine/awards';
import type { Dart, Mult } from '../src/engine/board';
import { crowns } from '../src/engine/crowns';
import { addAction, newLeg } from '../src/engine/match';
import { practiceStats } from '../src/engine/practice';
import { RECORDS, needed, ranking, singleRecords } from '../src/engine/records';
import { computeStats, loadStats, prepareStats, saveStats } from '../src/engine/stats';
import { addDart, newTraining } from '../src/engine/training';
import { replay } from '../src/engine/match';
import { DEFAULT_CONFIG, type Config, type Match } from '../src/engine/types';

const d = (t: string): Dart => {
  if (t === 'BULL') return { s: 25, m: 2 };
  if (t === 'bounce') return { s: 0, m: 1, x: 'bounce' };
  const m = ({ D: 2, T: 3 }[t[0]] ?? 1) as Mult;
  return { s: Number(m > 1 ? t.slice(1) : t), m };
};
const ds = (s: string) => s.split(' ').map(d);
const game = (start: number, darts: string, cfg: Partial<Config> = {}): Match => {
  const c = { ...DEFAULT_CONFIG, legs: 1, start, ...cfg };
  return ds(darts).reduce((m, a) => addAction(m, a), { id: 'm', at: 1, players: ['a', 'b'], cfg: c, legs: [newLeg(c, ['a', 'b'])] } as Match);
};
const of = (start: number, darts: string, cfg?: Partial<Config>) => computeStats([game(start, darts, cfg)], 'a');
const def = (label: string) => RECORDS.flatMap(([, l]) => l).find((x) => x.label === label)!;
const empty = awards('x', [], [], () => () => undefined).career;
const career = (hit: number, n: number): Career => ({ ...empty, duels: { hit, of: n } });

describe('Ziel, Genauigkeit und Streuung', () => {
  it('ordnet den Abstand von der T20 so, wie es auf der Scheibe ist', () => {
    const mm = (t: string) => aimed('T20', d(t)).mm;
    expect(mm('T20')).toBe(0);
    expect(mm('20')).toBeLessThan(mm('5'));
    expect(mm('5')).toBe(mm('1'));
    expect(mm('5')).toBeLessThan(mm('D20')); // punktet besser, liegt aber weiter weg
    expect(mm('12')).toBeGreaterThan(mm('5'));
    expect(mm('12')).toBeLessThan(mm('19'));
    expect(aimedDouble(16, d('0'))!.mm).toBeLessThan(aimedDouble(16, d('8'))!.mm);
  });
  it('errät das Ziel aus dem Dart und seiner Umgebung', () => {
    expect(aimsOf(ds('20 5 1'))).toEqual(['T20', 'T20', 'T20']);
    expect(aimsOf(ds('20 20 T19'))).toEqual(['T20', 'T20', 'T19']);
    expect(aimsOf(ds('19 3 7'))).toEqual(['T19', 'T19', 'T19']);
    // Wer immer die 12 trifft, ist nicht präzise, sondern verfehlt die 20
    expect(aimsOf(ds('12 12 12 12 12 12'))).toEqual(Array(6).fill('T20'));
    expect(aimsOf(ds('20 18 1 20'))[1]).toBe('T20');
    expect(aimsOf(ds('18 4 18 T18'))).toEqual(Array(4).fill('T18'));
    expect(aimsOf([])).toEqual([]);
  });
  it('zählt nur beim Punkten und ohne Abpraller', () => {
    const p = precision(of(231, 'T20 bounce 20 0 0 0 20 20 20').aim)!;
    expect(p).toMatchObject({ darts: 2, hit: 1, number: 2 }); // 231, (171), 171
    expect(precision(of(100, '20 20 20').aim)).toBeUndefined();
  });
  it('wertet Doubles beim Check, aber keinen Split', () => {
    expect(of(32, '0 8 D12').aim.darts.D).toBe(3); // die 8 liegt neben der 16
    expect(of(10, '2 D4').aim.darts.D).toBe(1);
  });
});

describe('Averages je Dart, Versuche und Totale', () => {
  it('trennt ersten, zweiten und dritten Dart', () => {
    const s = of(301, 'T20 5 1 0 0 0 60 T20 20'.replace('60', '20'));
    expect(s.nth.points).toEqual([80, 65, 21]);
    expect(s.nth.darts).toEqual([2, 2, 2]);
    expect(s.nth.highPoints).toEqual([80, 65, 1]); // 155 Rest vor dem letzten Dart
  });
  it('bringt überworfene Aufnahmen mit 0 in den Schnitt und hält ihre Punkte fest', () => {
    const s = of(60, '20 T20');
    expect(s).toMatchObject({ busts: 1, bustPoints: 80, thrown: 80 });
    expect(s.nth).toMatchObject({ points: [0, 0, 0], darts: [1, 1, 0] });
  });
  it('zählt Versuche über Aufnahmen hinweg', () => {
    const s = of(32, '0 0 0 1 1 1 0 D16');
    expect(s.tries).toMatchObject({ of: [2, 2, 1], hit: [0, 1, 0], turns: { hit: 1, of: 2 }, first: { hit: 0, of: 1 }, need: { 5: 1 }, darts: 5 });
    expect(of(40, 'D20').tries).toMatchObject({ first: { hit: 1, of: 1 }, need: { 1: 1 } });
  });
  it('merkt sich gestellte Felder, aber nicht das Abrutschen in die Single', () => {
    expect(of(52, '12 20 10').left).toEqual({ D20: 1 }); // 40, dann 20 und 10
    expect(of(68, '18 10').left).toEqual({ D20: 1 }); // die 50 war nur Durchgang
    expect(of(70, '0 0 20').left).toEqual({ D25: 1 });
    expect(of(41, '20 20').left).toEqual({});
  });
  it('bleibt gespeichert dasselbe', () => {
    const m = game(301, 'T20 5 12 0 0 0 19 T19 20 0 0 0 20 20 20 0 0 0 1 T20 T20');
    const s = computeStats([m], 'a');
    prepareStats(m, replay);
    const copy = { ...m };
    loadStats(copy, saveStats(m));
    expect(computeStats([copy], 'a')).toEqual(s);
  });
});

describe('Rekordbuch', () => {
  it('verlangt ein Viertel der durchschnittlichen Matches, mindestens 5', () => {
    const rate = def('Höchste Siegquote');
    const c = { a: career(1450, 5000), b: career(4, 12), c: career(1000, 4000) };
    expect(needed(rate.min!, c)).toBe(Math.ceil(9012 / 3 / 4));
    expect(ranking(rate, c).map((r) => r.p)).toEqual(['a', 'c']);
    expect(ranking(rate, { a: career(1, 6), b: career(4, 4) }).map((r) => r.p)).toEqual(['a']);
    expect(needed(rate.min!, {})).toBe(5);
  });
  it('nimmt dieselbe Grenze für die Kronen und nennt sie', () => {
    const avg = (points: number, n: number): Career => ({ ...empty, s: { ...empty.s, x01Matches: n, x01: { points, darts: 30, turns: 10 } } });
    const c = crowns({ a: avg(500, 400), b: avg(900, 10) });
    expect(c.kingavg).toMatchObject({ holders: ['a'], need: 'ab 52 X01-Matches' });
  });
  it('lässt geteilte Rekorde nebeneinander und zeigt Spezial-Darts einzeln', () => {
    const x = (bounce: number, named: Record<string, number>): Career => ({ ...empty, s: { ...empty.s, specials: { bounce }, named } });
    const c = { a: x(3, { Polizei: 2 }), b: x(3, {}), c: x(1, { Polizei: 1, Dartnotruf: 1 }) };
    expect(ranking(def('Meiste Bounce Outs'), c).map((r) => [r.p, r.value])).toEqual([['a', 3], ['b', 3], ['c', 1]]);
    expect(ranking(def('Meiste Robin Hoods'), c)).toEqual([]);
    expect(singleRecords(c).map((r) => r.label)).toEqual(['Dartnotruf', 'Polizei']);
  });
  it('hält bei Streuung und Versuchen den kleinsten Wert für den besten', () => {
    const t = (darts: number): Career => ({ ...empty, s: { ...empty.s, checkout: { hit: 10, of: 40 }, tries: { ...empty.s.tries, darts } } });
    expect(ranking(def('Wenigste Versuche pro Check'), { a: t(40), b: t(20) }).map((r) => r.p)).toEqual(['b', 'a']);
  });
});

describe('Trainingsstatistik', () => {
  const run = (kind: 'scoring' | 'checkout', darts: string) =>
    ({ ...ds(darts).reduce((t, x) => addDart(t, x), newTraining({ id: kind, at: 1, kind, player: 'a', rounds: kind === 'scoring' ? 2 : 1, out: 'double', fields: [d('D20'), d('D16')], mix: false })), done: 2 });
  it('fasst Scoring und Check-outs getrennt zusammen', () => {
    const s = practiceStats([run('scoring', 'T20 T20 T20 20 5 1'), run('checkout', '0 D20 D16'), { ...run('scoring', 'T20'), done: undefined }]);
    expect(s.darts).toBe(9);
    expect(s.scoring).toMatchObject({ sessions: 1, points: 206, turns: 2, triples: 3, named: { '180!': 1 } });
    expect(s.scoring.nth[0]).toEqual({ points: 80, darts: 2 });
    expect(s.checkout).toMatchObject({ sessions: 1, check: { hit: 2, of: 3 }, fields: { D20: { hit: 1, of: 2 }, D16: { hit: 1, of: 1 } } });
    expect(s.checkout.nth[1]).toEqual({ hit: 1, of: 1 });
  });
});
