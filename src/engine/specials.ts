import type { Dart, Mult } from './board';
import type { OutMode, TurnView } from './types';

type Shown = Pick<TurnView, 'darts' | 'bust' | 'before' | 'after'>;

export interface SpecialTurn {
  /** Gruppe für die Statistik */
  kind: 'Chips' | 'Flips' | 'Zwiebelringe' | 'Leere Tüte' | 'Tonne' | 'Jackpot' | '180' | 'Shanghai' | 'Notruf' | 'Super-Notruf' | 'Littler' | 'Kein Littler' | 'Big Fish' | 'Little Fish' | '106' | 'Schnapszahl';
  name: string;
}

const SNACKS = [
  { kind: 'Chips', main: 20, sides: [[5, 1]] },
  { kind: 'Flips', main: 19, sides: [[7, 3]] },
  { kind: 'Zwiebelringe', main: 25, sides: [[5, 1], [7, 3]] },
] as const;
const field = (d: Dart) => (d.x ? 0 : d.s);
const TONS: Record<number, string> = { 20: 'Tonne', 19: 'Quasi-Tonne', 5: 'Mülltonne', 1: 'Schottentonne', 7: 'Casino-Tonne' };

/** Zahlenkombinationen aus detect, absteigend. Fast jede Aufnahme fällt schon hier heraus. */
const COMBOS = new Set([50101, 50100, 70300, 200501, 190703, 250501, 250703]);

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
    if (n === 7 && ms === '111') return { kind: 'Jackpot', name: 'Jackpot!' };
    if (n <= 20 && ms === '321') return { kind: 'Shanghai', name: n === 20 ? 'Shanghai!' : `${n}er-Shanghai` };
    if (n <= 20 && ms === '311') return { kind: 'Tonne', name: TONS[n] ?? `${n}er-Tonne` };
    return;
  }
  if (nums === '5,1,1' && f[1].m === 1 && f[2].m === 1) {
    if (f[0].m === 1) return { kind: 'Notruf', name: 'Dartnotruf' };
    if (f[0].m === 3) return { kind: 'Super-Notruf', name: 'SUPER DARTNOTRUF' };
  }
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

/** Besondere Checks. Little Fish darf mit Fehlwurf davor sein, solange die 110 mit T20 und D25 ausgehen. */
function detectFinish({ darts, before, after }: Shown): SpecialTurn | undefined {
  if (after !== 0) return;
  if (before === 170) return { kind: 'Big Fish', name: 'Big Fish' };
  if (before === 110 && is(darts[darts.length - 2], 20, 3) && is(darts[darts.length - 1], 25, 2)) return { kind: 'Little Fish', name: 'Little Fish' };
  if (gag106({ before, darts }) === 3) return { kind: '106', name: '106!' };
  return;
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

/** Schnapszahl: Nach der Aufnahme stehen 111, 222, 333 usw. Rest. Bleibt der Rest gleich, wird er nicht noch einmal angesagt. */
export const schnapszahl = (t: Pick<TurnView, 'before' | 'after' | 'open'>): SpecialTurn | undefined =>
  !t.open && t.after !== t.before && /^(\d)\1{2,}$/.test(String(t.after)) ? { kind: 'Schnapszahl', name: `Schnapszahl ${t.after}!` } : undefined;

/** Wie detect, erkennt aber auch besondere Checks und kennzeichnet überworfene Aufnahmen: „180 (überworfen)“ */
export function detectTurn(t: Shown): SpecialTurn | undefined {
  const n = detectFinish(t) ?? detect(t.darts);
  return n && t.bust ? { ...n, name: `${n.name.replace(/!$/, '')} (überworfen)` } : n;
}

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
