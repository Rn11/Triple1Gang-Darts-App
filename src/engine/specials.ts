import type { Dart, Mult } from './board';

export interface SpecialTurn {
  /** Gruppe für die Statistik */
  kind: 'Chips' | 'Flips' | 'Zwiebelringe' | 'Leere Tüte' | 'Tonne' | 'Jackpot' | '180';
  name: string;
}

const SNACKS = [
  { kind: 'Chips', main: 20, sides: [[5, 1]] },
  { kind: 'Flips', main: 19, sides: [[7, 3]] },
  { kind: 'Zwiebelringe', main: 25, sides: [[5, 1], [7, 3]] },
] as const;
const TONS: Record<number, string> = { 20: 'Tonne', 19: 'Quasi-Tonne', 5: 'Mülltonne', 1: 'Schottentonne', 7: 'Casino-Tonne' };

/** Erkennt besondere Aufnahmen. Die Reihenfolge der Darts ist egal. */
export function detect(darts: Dart[]): SpecialTurn | undefined {
  if (darts.length !== 3) return;
  const f = darts.map((d) => ({ s: d.x ? 0 : d.s, m: d.m })).sort((a, b) => b.s - a.s || b.m - a.m);
  const mult = (s: number): Mult | undefined => f.find((d) => d.s === s)?.m;
  const nums = f.map((d) => d.s).join();

  if (f[0].s && f.every((d) => d.s === f[0].s)) {
    const n = f[0].s;
    const ms = f.map((d) => d.m).join('');
    if (n === 20 && ms === '333') return { kind: '180', name: '180!' };
    if (n === 7 && ms === '111') return { kind: 'Jackpot', name: 'Jackpot!' };
    if (n <= 20 && ms === '311') return { kind: 'Tonne', name: TONS[n] ?? `${n}er-Tonne` };
    return;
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
