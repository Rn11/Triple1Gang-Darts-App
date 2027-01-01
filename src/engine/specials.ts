import { dartLabel, points, ringSteps, type Dart, type Mult } from './board';
import { canFinish, checkouts, oneDartFinish } from './checkout';
import type { Mode, OutMode, TurnView } from './types';

type Shown = Pick<TurnView, 'darts' | 'bust' | 'before' | 'after' | 'won'>;

export interface SpecialTurn {
  /** Gruppe für die Statistik */
  kind: 'Chips' | 'Flips' | 'Zwiebelringe' | 'Leere Tüte' | 'Tonne' | 'Jackpot' | '180' | 'Shanghai' | 'Notruf' | 'Super-Notruf' | 'Littler' | 'Kein Littler' | 'Big Fish' | 'Little Fish' | '106' | 'Schnapszahl'
    | 'Polizei' | 'ERROR' | 'Schnapszahl-Wurf' | 'Taktische Null' | 'Tops-Tops' | 'Triple-Double' | 'Double-Double' | 'Bullseye-Finish' | 'TRIPLE 1 GANG' | 'TRIPLE 5 GANG' | 'Ansage' | 'Straße'
    | 'ÖLF' | 'Fabi' | 'Casino' | 'Mathe-Mann' | 'Gut gelegt' | 'Beilage' | 'Verwählt' | 'Single-Allergie' | 'Warten' | 'Kartoffel'
    | 'Double In' | 'Frühstart' | '187' | 'Souverän' | 'Deuxty-deux' | 'Single Out' | 'Verlesen' | 'Ragequit';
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
const COMBOS = new Set([50501, 50101, 50100, 70300, 200501, 190703, 250501, 250703, 10100, 40400, 50500, 191903, 201805, 200101]);

/** Erkennt besondere Aufnahmen. Die Reihenfolge der Darts ist egal, nur gewählt wird der Reihe nach: 1, 1, 5 und 1, 1, 0. */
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
    if ((n === 20 || n === 19) && ms === '111') return { kind: 'Souverän', name: 'Souverän!', sub: `3x Single ${n}` };
    if (n <= 20 && ms === '321') return { kind: 'Shanghai', name: n === 20 ? 'Shanghai!' : `${n}er-Shanghai` };
    if (n <= 20 && ms === '311') return { kind: 'Tonne', name: TONS[n] ?? `${n}er-Tonne` };
    return;
  }
  const single = f.every((d) => !d.s || d.m === 1);
  if (nums === '5,5,1' && single) return { kind: 'ÖLF', name: 'ÖLF! ÖLF!' };
  if (nums === '20,1,1' && single) return { kind: 'Deuxty-deux', name: 'Deuxty-deux', sub: '20, 1, 1' };
  const dialed = x === 1 && y === 1;
  if (nums === '5,1,1' && dialed && f[1].m === 1 && f[2].m === 1) {
    if (f[0].m === 1) return { kind: 'Notruf', name: 'Dartnotruf' };
    if (f[0].m === 3) return { kind: 'Super-Notruf', name: 'SUPER DARTNOTRUF' };
  }
  if (nums === '1,1,0' && dialed && single) return { kind: 'Polizei', name: 'Polizei' };
  if (nums === '4,4,0' && single) return { kind: 'ERROR', name: 'ERROR 404', sub: 'Dart nicht gefunden' };
  if (nums === '5,5,0' && single) return { kind: 'ERROR', name: 'ERROR 505', sub: 'Dart wird nicht unterstützt' };
  // Beide ergeben 79 und bringen 301 auf 222
  if ((nums === '19,19,3' && f[0].m === 3 && f[1].m === 1 && f[2].m === 1) || (nums === '20,18,5' && f[0].m === 1 && f[1].m === 3 && f[2].m === 1))
    return { kind: 'Schnapszahl-Wurf', name: 'Schnapszahl-Wurf' };
  if (nums === '5,1,0' || nums === '7,3,0') {
    if (single) return { kind: 'Leere Tüte', name: nums === '5,1,0' ? 'Leere Chips-Tüte' : 'Leere Flips-Tüte' };
    // Ohne die große Zahl bleiben nur die Beilagen
    const sides = [['', 'eine kleine Cola', 'eine Cola'][f[0].m - 1], ['', 'eine Prise Salz', 'extra Dip'][f[1].m - 1]].filter(Boolean);
    return { kind: 'Beilage', name: `Nur ${sides.join(' und ')}` };
  }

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

/** Taktische Null: eine oder zwei Nullen in einer Aufnahme beim Punkten, solange noch kein Finish möglich ist, auch in einer leeren Tüte. Drei Nullen sind Triple 0. */
export const tacticalZero = (t: Pick<TurnView, 'darts' | 'before' | 'bust' | 'won'>) =>
  t.before > 170 && t.darts.length === 3 && !t.bust && !isBlank(t) && t.darts.some((d) => !d.x && !d.s);

/** Schon am checken: ein Double beim Punkten, solange noch kein Finish möglich ist. Bull zählt nicht, darauf punkten manche. */
export const earlyDouble = (t: Pick<TurnView, 'darts' | 'rests'>, i: number) => {
  const d = t.darts[i];
  return t.rests[i] > 170 && !d.x && d.m === 2 && d.s <= 20;
};

const beside = (a: number, b: number) => a <= 20 && b <= 20 && ringSteps(a, b) === 1;
/**
 * Falsches Double: Ein Double steht zum Check bereit, getroffen wird das daneben, „D6 statt D10“. Weiter weg war es kein knapper Fehlwurf, sondern meist ein falscher Rest.
 * Auch beim ersten Dart eines Double-Double: „D1 statt D20“ bei 80 Rest. Falsches Triple bei Master Out: das Nachbarfeld des passenden Triples, „T1 statt T20“ bei 60 Rest.
 * Kann der Dart genauso gut dem anderen Weg gegolten haben (D10 bei 30 Rest: D15 oder T10?), zählt er nicht. `left` = Darts, die noch zu werfen waren.
 */
export function wrongField(d: Dart, rest: number, out: OutMode, left: number): string | undefined {
  if (out === 'single' || d.x || d.m === 1) return;
  const double = rest <= 40 && rest % 2 === 0 ? rest / 2 : 0;
  const triple = out === 'master' && rest <= 60 && rest % 3 === 0 ? rest / 3 : 0;
  const near = (n: number) => n > 0 && (d.s === n || beside(d.s, n));
  if (d.m === 3) return triple && beside(d.s, triple) && !near(double) ? `T${d.s} statt T${triple}` : undefined;
  if (near(triple)) return;
  if (double) return beside(d.s, double) ? `D${d.s} statt D${double}` : undefined;
  return left > 1 && rest <= 80 && rest % 4 === 0 && beside(d.s, rest / 4) ? `D${d.s} statt D${rest / 4}` : undefined;
}

/**
 * Single zum Legen: Kein Finish mit einem Dart, aber eine Single würde eines stellen, etwa die 9 bei 25 Rest.
 * `miss` = nach dem Dart steht immer noch keines.
 */
export function laySingle(d: Dart, rest: number, out: OutMode): 'hit' | 'miss' | undefined {
  if (rest > 60 || oneDartFinish(rest, out)) return;
  const first = checkouts(rest, 2, out, 1)[0]?.darts[0];
  if (!first || first.m !== 1 || first.s === 25) return;
  if (!oneDartFinish(rest - points(d), out)) return 'miss';
  return d.m === 1 ? 'hit' : undefined;
}

/** So weit neben jedem sinnvollen Feld (ein Viertel der Scheibe) landet kaum jemand aus Versehen. */
const FAR = 5;
/**
 * Lästiges Double: Bei 10 Rest bleibt nach der Single 5 kein Finish mehr. Viele umgehen es mit einem Split, erst die 2, dann D4.
 * Ergibt die Zahl des Doubles, sonst 0.
 */
const awkward = (rest: number, out: OutMode) => (out !== 'single' && rest <= 40 && rest % 2 === 0 && !oneDartFinish(rest / 2, out) ? rest / 2 : 0);
/** Bei so wenig Rest ist Überwerfen oft besser, als auf ein winziges Double zu gehen */
const TINY = 10;
/**
 * Da ist wohl jemand von einem falschen Rest ausgegangen: überworfen mit einem Feld, das weit weg von allem liegt, was beim Rest sinnvoll wäre.
 * Mit dem ersten Dart auf ein Double oder Triple wurde der Rest falsch gelesen oder gehört, später hat sich jemand verrechnet.
 * Kein Fehler ist absichtliches Überwerfen: Wer von 40 auf 7 kommt, will lieber die 40 zurück.
 * Ein Split ist auch keiner, außer mit dem letzten Dart, wenn danach ein anderer checken könnte (`threat`): Dann muss man auf das Double gehen.
 */
function miscounted(t: TurnView, out: OutMode, threat: () => boolean): SpecialTurn | undefined {
  const i = t.darts.length - 1;
  const d = t.darts[i];
  if (!t.bust) {
    const wasted = wastedTriple(t, out);
    if (wasted || d.x || !d.s || d.s > 20) return wasted;
    const avoid = awkward(t.rests[i], out);
    const split = i === 2 && !t.won && avoid && d.m === 1 && ringSteps(d.s, avoid) > 2 && oneDartFinish(t.after, out);
    return split && threat() ? { kind: 'Mathe-Mann', name: 'MATHE-MANN!', sub: `${d.s} geworfen statt D${avoid}` } : undefined;
  }
  if (d.x || !d.s || d.s > 20) return;
  const rest = t.rests[i];
  const avoid = awkward(rest, out);
  const ready = oneDartFinish(rest, out);
  if (i && (!ready || (rest <= TINY && oneDartFinish(t.before, out)))) return;
  // mindestens zwei Darts, denn auch mit dem letzten wird noch gelegt
  const routes = checkouts(rest, Math.max(2, 3 - i), out, 5);
  // Steht schon ein Finish mit einem Dart, zielt niemand woanders hin. Ein Double ist auch kein Versuch auf die Single eines Splits.
  const direct = routes.filter((r) => r.darts.length === 1);
  const splits = avoid && d.m !== 2 && (i < 2 || !threat()) ? checkouts(rest, 2, out, 12).filter((r) => r.darts.length === 2 && r.darts[0].m === 1) : [];
  const aims = (direct.length ? [...direct, ...splits] : routes).map((r) => r.darts[0].s);
  if (!aims.length || !aims.every((s) => s <= 20 && ringSteps(s, d.s) >= FAR)) return;
  const sub = `${dartLabel(d)} geworfen bei ${rest} Rest`;
  return !i && ready && d.m > 1 && canFinish(d, out) ? { kind: 'Verlesen', name: 'Verlesen!', sub } : { kind: 'Mathe-Mann', name: 'MATHE-MANN!', sub };
}
/**
 * Ein Triple, das nur einen winzigen ungeraden Rest übrig lässt, während die sinnvollen Felder weit weg liegen: T20 bei 63 Rest.
 * Erst wenn die Aufnahme zu Ende ist, denn T20 und dann T1 zum Check war bei Master Out ein Scherz.
 */
function wastedTriple(t: TurnView, out: OutMode): SpecialTurn | undefined {
  if (t.open || t.won || out === 'single') return;
  const i = t.darts.findIndex((d, i) => {
    const left = t.rests[i] - points(d);
    return !d.x && d.m === 3 && left < 10 && left % 2 === 1 && !oneDartFinish(t.rests[i], out)
      && checkouts(t.rests[i], Math.max(2, 3 - i), out, 3).every((r) => r.darts[0].s > 20 || ringSteps(r.darts[0].s, d.s) > 2);
  });
  return i < 0 ? undefined : { kind: 'Mathe-Mann', name: 'MATHE-MANN!', sub: `${dartLabel(t.darts[i])} geworfen bei ${t.rests[i]} Rest` };
}

/** SINGLE OUT!!1: Der Rest wird genau mit der Single geworfen, obwohl ein Double (oder Triple) fällig wäre. */
const singleOut = (t: TurnView, out: OutMode) => {
  const i = t.darts.length - 1;
  const d = t.darts[i];
  return out !== 'single' && t.bust && !d.x && d.m === 1 && d.s === t.rests[i];
};

/** Die drei Felder von Fabis Wurf in beliebiger Reihenfolge, nur Singles */
export const isSignature = (t: Pick<TurnView, 'darts'>) =>
  t.darts.length === 3 && [20, 19, 5].every((s) => t.darts.some((d) => is(d, s, 1)));

const sevens = (t: TurnView) => t.darts.length === 3 && t.darts.every((d) => !d.x && d.s === 7);
/**
 * Besondere Aufnahmen, die erst aus dem Verlauf des Legs hervorgehen, nur X01. `turns` sind die Aufnahmen eines Spielers in einem Leg.
 * Sie zählen zusätzlich zu dem, was detectTurn findet. `threat`: Könnte ein anderer mit seiner nächsten Aufnahme checken?
 */
export function detectInLeg(turns: TurnView[], ti: number, out: OutMode, threat: () => boolean = () => false): SpecialTurn[] {
  const t = turns[ti];
  const found: SpecialTurn[] = [];
  const [first] = t.darts;
  if (ti === 0 && first && !first.x && first.m === 2) found.push({ kind: 'Double In', name: 'DOUBLE IN!', sub: `${dartLabel(first)} mit dem ersten Dart` });
  // Jedes Double zählt einzeln, D20 fällt besonders auf
  t.darts.forEach((d, i) => { if (earlyDouble(t, i)) found.push({ kind: 'Frühstart', name: `Schon am checken${d.s === 20 ? ' (D20)' : ''}` }); });
  if (ti === 0 && t.darts.length === 3) {
    const [a, b, c] = t.darts.map((d) => (d.x || d.m > 1 ? 0 : d.s));
    if (c === 19 && ((a === 20 && b === 5) || (a === 5 && b === 20))) found.push({ kind: 'Fabi', name: 'Fabi, bist du es?' });
  }
  if (sevens(t) && turns.slice(0, ti).some(sevens)) found.push({ kind: 'Casino', name: 'FRÄNKSETÄNK' });
  if (isSignature(t) && !found.some((x) => x.kind === 'Fabi')) found.push({ kind: 'Fabi', name: 'Signature-Wurf (20, 5, 19)' });
  const math = singleOut(t, out) ? undefined : miscounted(t, out, threat);
  if (math) found.push(math);
  if (singleOut(t, out)) found.push({ kind: 'Single Out', name: 'SINGLE OUT!!1', sub: `${t.darts[t.darts.length - 1].s} Rest und dann die Single` });
  // Bis 158 Rest geht immer etwas, ein weiter Weg ist also nur darüber
  if (t.before > 158 && !t.bust && !t.won && !t.open && oneDartFinish(t.after, out) && !checkouts(t.before, 3, out).length)
    found.push({ kind: 'Gut gelegt', name: 'Gut gelegt!', sub: `Aus ${t.before} mach ${t.after}` });
  return found;
}

/** Verwählt: die Ziffern von Dartnotruf oder Polizei in falscher Reihenfolge oder nach 1, 1 eine falsche. Die 1, 1, 2 gibt es wirklich. */
export function misdialed(darts: Dart[]): boolean {
  if (darts.length !== 3 || detect(darts)) return false;
  const [a, b, c] = darts.map(field);
  if (darts.some((d) => !d.x && d.s && d.m > 1 && !(d.s === 5 && d.m === 3))) return false;
  const sorted = [a, b, c].sort((x, y) => x - y).join();
  return sorted === '1,1,5' || sorted === '0,1,1' || (a === 1 && b === 1 && c > 2 && c < 10);
}

/** Könnte einer der anderen mit drei Darts checken? */
export const canCheck = (score: Record<string, number>, p: string, outOf: (p: string) => OutMode) =>
  Object.keys(score).some((o) => o !== p && checkouts(score[o], 3, outOf(o), 1).length > 0);

/** Triple 0: drei Darts, keiner trifft ein Feld. */
export const isBlank = (t: Pick<TurnView, 'darts' | 'won'>) => t.darts.length === 3 && !t.won && t.darts.every((d) => d.x || !d.s);

/** Check nur mit Bulls: jeder Dart der Aufnahme steckt in der 25 oder im Bullseye. Geht aus 50, 75, 100, 125 und 150. */
export const bullsOnly = (t: Pick<TurnView, 'darts' | 'won'>) => t.won && t.darts.every((d) => !d.x && d.s === 25);

const sorted = (t: Pick<TurnView, 'darts'>) => t.darts.map(dartLabel).sort().join();
/** Dieselben drei Darts wie in der Aufnahme davor, in beliebiger Reihenfolge. Triple 0 zählt nicht. */
export const ditto = (turns: TurnView[], ti: number) =>
  ti > 0 && turns[ti].darts.length === 3 && !isBlank(turns[ti]) && sorted(turns[ti]) === sorted(turns[ti - 1]);

/**
 * Triple 0, als nicht gepunktet wurde: ab 60 Rest beim Checken und Legen, bei Killer immer, denn dort geht es auf die Doubles.
 * Da gehen leicht alle drei daneben, darum zählt es getrennt und ohne Effekt.
 */
export const blankCheck = (t: Pick<TurnView, 'darts' | 'won' | 'before'>, mode: Mode) =>
  isBlank(t) && (mode === 'killer' || ((mode === 'x01' || mode === 'dartpg') && t.before <= 60));

/**
 * Littler: Bei 40 Rest trifft der erste Dart, der nicht danebengeht, die Single 20 statt der Tops, der nächste zielt auf die D10. Alles in einer Aufnahme.
 * Ein Fehlversuch ist nur, was die D10 knapp verfehlt: die Single 10, das Nachbardouble (D6, D15) oder außen vorbei.
 */
export function littler(t: Pick<TurnView, 'darts' | 'before' | 'rests'>, i: number, out: OutMode): 'hit' | 'miss' | undefined {
  if (out === 'single' || t.before !== 40 || !i || t.rests[i - 1] !== 40 || t.rests[i] !== 20) return;
  if (!is(t.darts[i - 1], 20, 1)) return;
  const d = t.darts[i];
  if (is(d, 10, 2)) return 'hit';
  return d.x || !d.s || is(d, 10, 1) || is(d, 6, 2) || is(d, 15, 2) ? 'miss' : undefined;
}
