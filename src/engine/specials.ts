import { points, type Dart, type Mult } from './board';
import { oneDartFinish } from './checkout';
import type { OutMode, TurnView } from './types';

type Shown = Pick<TurnView, 'darts' | 'bust' | 'before' | 'after' | 'won'>;

export interface SpecialTurn {
  /** Gruppe für die Statistik */
  kind: 'Chips' | 'Flips' | 'Zwiebelringe' | 'Leere Tüte' | 'Tonne' | 'Jackpot' | '180' | 'Shanghai' | 'Notruf' | 'Super-Notruf' | 'Littler' | 'Kein Littler' | 'Big Fish' | 'Little Fish' | '106' | 'Schnapszahl'
    | 'Polizei' | 'ERROR' | 'Schnapszahl-Wurf' | 'Taktische Null' | 'Tops-Tops' | 'Triple-Double' | 'Double-Double' | 'Bullseye-Finish' | 'TRIPLE 1 GANG' | 'TRIPLE 5 GANG' | 'Ansage' | 'Straße';
  name: string;
  /** Zweite Zeile im Effekt */
  sub?: string;
  /** Aussprache, wenn sie vom Namen abweicht */
  speak?: string;
}

const SNACKS = [
  { kind: 'Chips', main: 20, sides: [[5, 1]] },
  { kind: 'Flips', main: 19, sides: [[7, 3]] },
  { kind: 'Zwiebelringe', main: 25, sides: [[5, 1], [7, 3]] },
] as const;
const field = (d: Dart) => (d.x ? 0 : d.s);
const TONS: Record<number, string> = { 20: 'Tonne', 19: 'Quasi-Tonne', 5: 'Mülltonne', 1: 'Schottentonne', 7: 'Casino-Tonne' };

/** Zahlenkombinationen aus detect, absteigend. Fast jede Aufnahme fällt schon hier heraus. */
const COMBOS = new Set([50101, 50100, 70300, 200501, 190703, 250501, 250703, 10100, 40400, 50500, 191903, 201805]);

/** Erkennt besondere Aufnahmen. Die Reihenfolge der Darts ist egal. */
export function detect(darts: Dart[]): SpecialTurn | undefined {
  if (darts.length !== 3) return;
  const x = field(darts[0]);
  const y = field(darts[1]);
  const z = field(darts[2]);
  const high = Math.max(x, y, z);
  const low = Math.min(x, y, z);
  if (high !== low && !COMBOS.has(high * 10000 + (x + y + z - high - low) * 100 + low)) return;
  const f = darts.map((d) => ({ s: field(d), m: d.m })).sort((a, b) => b.s - a.s || b.m - a.m);
  const mult = (s: number): Mult | undefined => f.find((d) => d.s === s)?.m;
  const nums = f.map((d) => d.s).join();

  if (f[0].s && f.every((d) => d.s === f[0].s)) {
    const n = f[0].s;
    const ms = f.map((d) => d.m).join('');
    if (n === 20 && ms === '333') return { kind: '180', name: '180!' };
    if (ms === '333' && (n === 1 || n === 5)) return { kind: `TRIPLE ${n} GANG`, name: `TRIPLE ${n} GANG!` };
    if (n === 7 && ms === '111') return { kind: 'Jackpot', name: 'Jackpot!' };
    if (n <= 20 && ms === '321') return { kind: 'Shanghai', name: n === 20 ? 'Shanghai!' : `${n}er-Shanghai` };
    if (n <= 20 && ms === '311') return { kind: 'Tonne', name: TONS[n] ?? `${n}er-Tonne` };
    return;
  }
  if (nums === '5,1,1' && f[1].m === 1 && f[2].m === 1) {
    if (f[0].m === 1) return { kind: 'Notruf', name: 'Dartnotruf' };
    if (f[0].m === 3) return { kind: 'Super-Notruf', name: 'SUPER DARTNOTRUF' };
  }
  const single = f.every((d) => !d.s || d.m === 1);
  if (nums === '1,1,0' && single) return { kind: 'Polizei', name: 'Polizei' };
  if (nums === '4,4,0' && single) return { kind: 'ERROR', name: 'ERROR 404', sub: 'Dart nicht gefunden' };
  if (nums === '5,5,0' && single) return { kind: 'ERROR', name: 'ERROR 505', sub: 'Dart wird nicht unterstützt' };
  // Beide ergeben 79 und bringen 301 auf 222
  if ((nums === '19,19,3' && f[0].m === 3 && f[1].m === 1 && f[2].m === 1) || (nums === '20,18,5' && f[0].m === 1 && f[1].m === 3 && f[2].m === 1))
    return { kind: 'Schnapszahl-Wurf', name: 'Schnapszahl-Wurf' };
  if (nums === '5,1,0') return { kind: 'Leere Tüte', name: 'Leere Chips-Tüte' };
  if (nums === '7,3,0') return { kind: 'Leere Tüte', name: 'Leere Flips-Tüte' };

  for (const { kind, main, sides } of SNACKS)
    for (const [cola, dip] of sides) {
      if (nums !== [main, cola, dip].join()) continue;
      const a = mult(main)!;
      const b = mult(cola)!;
      const c = mult(dip)!;
      // Bull hat kein Triple, dort ist die 50 das Maximum
      const full = a === 3 || (main === 25 && a === 2);
      if (full && b === 3 && c === 3) return { kind, name: `${kind} Royal` };
      if ([a, b, c].sort().join('') === '123') return { kind, name: `${kind} Shanghai` };
      const size = full ? 'Große ' : a === 2 ? 'Mittelgroße ' : '';
      const drink = b === 3 ? ' Cola' : b === 2 ? ' kleine Cola' : '';
      const extra = c === 3 ? ' mit extra Dip' : c === 2 ? ' mit einer Prise Salz' : '';
      return { kind, name: size + kind + drink + extra };
    }
  return;
}

const is = (d: Dart | undefined, s: number, m: Mult) => !!d && !d.x && d.s === s && d.m === m;

/**
 * Alle besonderen Checks, auf die eine Aufnahme passt, der seltenste zuerst: Ein Big Fish ist auch ein Bullseye-Finish.
 * Es zählen die letzten Darts, davor darf ein Fehlwurf liegen.
 */
export function finishesOf({ darts, before, after, won }: Shown): SpecialTurn[] {
  if (after !== 0 || !won) return [];
  const last = darts[darts.length - 1];
  const prev = darts[darts.length - 2];
  const found: SpecialTurn[] = [];
  const add = (kind: SpecialTurn['kind'], name: string = kind) => found.push({ kind, name });
  if (before === 170) add('Big Fish');
  if (before === 110 && is(prev, 20, 3) && is(last, 25, 2)) add('Little Fish');
  if (gag106({ before, darts }) === 3) add('106', '106!');
  if (is(prev, 20, 2) && is(last, 20, 2)) add('Tops-Tops');
  if (prev && last.s <= 20 && is(prev, last.s, 3) && is(last, last.s, 2)) add('Triple-Double');
  if (prev && last.m === 2 && is(prev, last.s, 2)) add('Double-Double');
  if (is(last, 25, 2)) add('Bullseye-Finish');
  return found;
}

/**
 * 106 auf dem albernen Weg D8, D25, D20: Wie viele der drei Darts saßen der Reihe nach?
 * Ein Versuch ist es, wenn der erste Dart in der 8 landet, denn dorthin zielt bei 106 Rest sonst niemand.
 */
export function gag106({ before, darts }: Pick<TurnView, 'before' | 'darts'>): 0 | 1 | 2 | 3 | undefined {
  if (before !== 106 || !darts[0] || darts[0].x || darts[0].s !== 8) return;
  if (!is(darts[0], 8, 2)) return 0;
  if (!is(darts[1], 25, 2)) return 1;
  return is(darts[2], 20, 2) ? 3 : 2;
}

/** Die 106 auf demselben Weg, aber über zwei Aufnahmen verteilt. `turns` sind die Aufnahmen eines Spielers in einem Leg. */
export function quasi106(turns: TurnView[], ti: number): boolean {
  const t = turns[ti];
  const from = turns[ti - 1];
  if (!t.won || !from || from.bust || t.darts.length > 2) return false;
  const need = 3 - t.darts.length;
  const [a, b, c] = [...from.darts.slice(-need), ...t.darts];
  return from.rests[from.rests.length - need] === 106 && is(a, 8, 2) && is(b, 25, 2) && is(c, 20, 2);
}

/** Restpunktzahlen, die immer angesagt werden, sobald sie zu sehen sind. */
export function callRest(rest: number): SpecialTurn | undefined {
  if (/^(\d)\1{2,}$/.test(String(rest))) return { kind: 'Schnapszahl', name: `Schnapszahl ${rest}!` };
  if (rest === 187) return { kind: 'Ansage', name: '187!', speak: 'Eins, acht, sieben!' };
  if (rest === 123) return { kind: 'Ansage', name: '1, 2, 3!' };
  if (rest === 257) return { kind: 'Ansage', name: 'Akk!' };
  return;
}
/** Eine Schnapszahl als geworfene Punktzahl, das kann nur die 111 sein. */
export const thrown111 = (t: Pick<TurnView, 'open' | 'scored'>): SpecialTurn | undefined =>
  !t.open && t.scored === 111 ? { kind: 'Schnapszahl', name: 'Schnapszahl 111!', sub: 'geworfen' } : undefined;

/** Straße: Der Rest von `p` und zwei anderen liegt jeweils einen Punkt auseinander, etwa 204, 203 und 202. */
export function street(score: Record<string, number>, p: string): SpecialTurn | undefined {
  const all = new Set(Object.values(score).filter((n) => n > 0));
  const n = score[p];
  const from = [n - 2, n - 1, n].find((a) => all.has(a) && all.has(a + 1) && all.has(a + 2));
  return from ? { kind: 'Straße', name: 'Straße!', sub: `${from + 2}, ${from + 1}, ${from}` } : undefined;
}

/** Wie detect, erkennt aber auch besondere Checks und kennzeichnet überworfene Aufnahmen: „180 (überworfen)“ */
export function detectTurn(t: Shown): SpecialTurn | undefined {
  const checks = finishesOf(t);
  const rare = checks.find((c) => c.kind === 'Big Fish' || c.kind === 'Little Fish' || c.kind === '106');
  const n = rare ?? detect(t.darts) ?? checks[0];
  return n && t.bust ? { ...n, name: `${n.name.replace(/!$/, '')} (überworfen)` } : n;
}
/** Diese Aufnahmen stehen in der Statistik bei den Checks. */
export const isFinish = (n: SpecialTurn) => ['Big Fish', 'Little Fish', '106', 'Tops-Tops', 'Triple-Double', 'Double-Double', 'Bullseye-Finish'].includes(n.kind);

/** Wie groß ein Check gefeiert wird: 1 = klein, 2 = drei Darts oder ab 61, 3 = ab 100, 4 = ab 130, 5 = ab 160 */
export const finishTier = ({ before, darts }: Pick<TurnView, 'before' | 'darts'>): 1 | 2 | 3 | 4 | 5 =>
  before >= 160 ? 5 : before >= 130 ? 4 : before >= 100 ? 3 : before > 60 || darts.length === 3 ? 2 : 1;

/** Taktische Null: eine oder zwei Nullen in einer Aufnahme beim Punkten, solange noch kein Finish möglich ist. Drei Nullen sind Triple 0. */
export const tacticalZero = (t: Pick<TurnView, 'darts' | 'before' | 'bust' | 'won'>) =>
  t.before > 170 && t.darts.length === 3 && !t.bust && !isBlank(t) && t.darts.some((d) => !d.x && !d.s) && !detect(t.darts);

/** Falsches Double: Ein Double steht zum Check bereit, getroffen wird ein anderes. „D6 statt D10“ */
export const wrongDouble = (d: Dart, rest: number, out: OutMode): string | undefined =>
  out !== 'single' && !d.x && d.m === 2 && rest <= 40 && oneDartFinish(rest, 'double') && points(d) !== rest ? `D${d.s} statt D${rest / 2}` : undefined;

/** Triple 0: drei Darts, keiner trifft ein Feld. */
export const isBlank = (t: Pick<TurnView, 'darts' | 'won'>) => t.darts.length === 3 && !t.won && t.darts.every((d) => d.x || !d.s);

/**
 * Littler: bei 40 Rest die Tops knapp verfehlt (Single 20) und gleich der nächste Dart trifft die D10.
 * `turns` sind die Aufnahmen eines Spielers in einem Leg, auch über den Aufnahmewechsel hinweg.
 */
export function littler(turns: TurnView[], ti: number, i: number, out: OutMode): 'hit' | 'miss' | undefined {
  const t = turns[ti];
  if (out === 'single' || t.rests[i] !== 20) return;
  const from = i ? t : turns[ti - 1];
  const k = i ? i - 1 : (from?.darts.length ?? 0) - 1;
  const prev = from?.darts[k];
  if (!prev || (!i && from.bust) || prev.x || prev.s !== 20 || prev.m !== 1 || from.rests[k] !== 40) return;
  const d = t.darts[i];
  return !d.x && d.s === 10 && d.m === 2 ? 'hit' : 'miss';
}
