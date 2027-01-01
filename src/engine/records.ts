import type { Career } from './awards';
import { precision } from './aim';
import { PICKABLE } from './board';
import { GOOD_FROM, average, wrongs, type Best, type Stats } from './stats';

const PLURAL: Record<(typeof PICKABLE)[number], string> = { bounce: 'Bounce Outs', robin: 'Robin Hoods', wood: 'Treffer ins Holz', hole: 'Löcher einer Zahl', trick: 'Trickshots' };

/** `darts`, `mean` und `mm`: der kleinste Wert ist der beste */
export type Kind = 'count' | 'avg' | 'rate' | 'darts' | 'mean' | 'mm';
const isLow = (k: Kind) => k === 'darts' || k === 'mean' || k === 'mm';

/** Rekordbuch: je Eintrag ein Wert pro Spieler, `undefined` = nimmt noch nicht teil. */
export interface RecordDef {
  label: string;
  /** Erklärung */
  hint?: string;
  value: (r: Career) => number | undefined;
  /** Match, in dem der Wert entstand */
  best?: (s: Stats) => Best | undefined;
  kind: Kind;
  /** Quoten und Durchschnitte zählen erst ab genug Spielen, siehe `needed` */
  min?: Min;
}
export interface Min {
  of: (r: Career) => number;
  /** So viele sind es immer */
  floor: number;
  unit: string;
}
const DUELS: Min = { of: (r) => r.duels.of, floor: 5, unit: 'Matches gegen andere' };
const MATCHES: Min = { of: (r) => r.s.x01Matches, floor: 5, unit: 'X01-Matches' };
const LEGS: Min = { of: (r) => r.s.legs.of, floor: 10, unit: 'Legs' };
const CHECKS: Min = { of: (r) => r.s.checkout.of, floor: 20, unit: 'Darts auf ein Finish' };
const WON: Min = { of: (r) => r.s.checkout.hit, floor: 5, unit: 'Checks' };
const AIMED: Min = { of: (r) => precision(r.s.aim)?.darts ?? 0, floor: 60, unit: 'Darts beim Punkten' };
const DOUBLES: Min = { of: (r) => r.s.aim.darts.D ?? 0, floor: 20, unit: 'Darts auf ein Double' };
const BULLING: Min = { of: (r) => r.s.bull.of, floor: 5, unit: 'Ausbullen' };

/** Anteil am Durchschnitt aller Spieler, den man für eine Quote mindestens gespielt haben muss */
const SHARE = 0.25;
/**
 * Mindestanzahl für eine Quote: ein Viertel dessen, was ein Spieler im Schnitt hat. Bei Matches ist das die Anzahl aller Matches mal
 * Spieler pro Match, geteilt durch die Anzahl der Spieler. So wächst sie mit, und wer erst 12 von 5000 Matches dabei war, hält keinen Rekord.
 */
export function needed(min: Min, careers: Record<string, Career>): number {
  const all = Object.values(careers).map(min.of).filter((n) => n > 0);
  return Math.max(min.floor, Math.ceil((all.reduce((a, b) => a + b, 0) / (all.length || 1)) * SHARE));
}

const many = (n: number) => (n > 0 ? n : undefined);
const sum = (x: Record<string, number>) => Object.values(x).reduce((a, b) => a + b, 0);
const best = (label: string, pick: (s: Stats) => Best | undefined, kind: Kind): RecordDef =>
  ({ label, value: (r) => pick(r.s)?.value, best: pick, kind });
const count = (label: string, n: (s: Stats) => number, hint?: string): RecordDef => ({ label, hint, value: (r) => many(n(r.s)), kind: 'count' });
/** Nur wer überhaupt etwas geworfen hat, kann eine Quote haben */
const quota = (label: string, hit: (r: Career) => number, of: (r: Career) => number, min: Min, hint?: string): RecordDef =>
  ({ label, hint, value: (r) => (of(r) ? hit(r) / of(r) : undefined), kind: 'rate', min });
const mean3 = (label: string, pick: (s: Stats) => { points: number; darts: number }): RecordDef =>
  ({ label, value: (r) => (pick(r.s).darts ? average(pick(r.s)) : undefined), kind: 'avg', min: MATCHES });
const field = (s: Stats, n: number, m: number) => s.fields[n]?.[m - 1] ?? 0;
const ring = (s: Stats, m: number) => Object.values(s.fields).reduce((a, c) => a + c[m - 1], 0);
const named = (s: Stats, re: RegExp) => Object.keys(s.named).reduce((n, k) => (re.test(k) ? n + s.named[k] : n), 0);

export const BEST_AVERAGE: RecordDef = mean3('Bester Average insgesamt', (s) => s.x01);
export const BEST_CHECKOUT: RecordDef = quota('Beste Check-out-Quote', (r) => r.s.checkout.hit, (r) => r.s.checkout.of, CHECKS);
export const LEAST_SPREAD: RecordDef = { label: 'Kleinste Streuung beim Punkten', hint: 'typischer Abstand vom Ziel', value: (r) => precision(r.s.aim)?.spread, kind: 'mm', min: AIMED };

export const RECORDS: [string, RecordDef[]][] = [
  ['Siege', [
    quota('Höchste Siegquote', (r) => r.duels.hit, (r) => r.duels.of, DUELS),
    { label: 'Meiste Siege', value: (r) => many(r.duels.hit), kind: 'count' },
    { label: 'Längste Siegesserie', value: (r) => many(r.streak), kind: 'count' },
    { label: 'Meiste Turniersiege', value: (r) => many(r.trophies.length), kind: 'count' },
    quota('Beste Leg-Quote', (r) => r.s.legs.hit, (r) => r.s.legs.of, LEGS),
    count('Meiste gewonnene Legs', (s) => s.legs.hit),
    count('Meiste Matches', (s) => s.matches.of),
    quota('Bester beim Ausbullen', (r) => r.s.bull.won, (r) => r.s.bull.of, BULLING),
  ]],
  ['Punkten', [
    BEST_AVERAGE,
    mean3('Bester First-9-Average', (s) => s.first9),
    best('Bester Average in einem Match', (s) => s.bestMatch, 'avg'),
    best('Bester Average in einem Satz', (s) => s.bestSet, 'avg'),
    best('Bester Average in einem Leg', (s) => s.bestLeg, 'avg'),
    best('Höchste Aufnahme', (s) => (s.bestTurn?.value ? s.bestTurn : undefined), 'count'),
    count('Meiste 180er', (s) => s.over[180]),
    count('Meiste Aufnahmen ab 140', (s) => s.over[140]),
    count('Meiste Aufnahmen ab 100', (s) => s.over[100]),
    count('Meiste gute Matches', (s) => s.good[GOOD_FROM], `ab ${GOOD_FROM} Average`),
    ...[0, 1, 2].map((i): RecordDef => ({ label: `Bester ${i + 1}. Dart`, hint: 'Punkte im Schnitt', value: (r) => (r.s.nth.darts[i] ? r.s.nth.points[i] / r.s.nth.darts[i] : undefined), kind: 'avg', min: MATCHES })),
  ]],
  ['Genauigkeit', [
    quota('Meiste Treffer im Ziel beim Punkten', (r) => precision(r.s.aim)?.hit ?? 0, (r) => precision(r.s.aim)?.darts ?? 0, AIMED, 'das Triple oder Bullseye'),
    LEAST_SPREAD,
    quota('Sicherster auf die Doubles', (r) => r.s.aim.hit.D ?? 0, (r) => r.s.aim.darts.D ?? 0, DOUBLES),
  ]],
  ['Schnellste Legs', [
    best('301', (s) => s.short301, 'darts'),
    best('501', (s) => s.short501, 'darts'),
    best('701', (s) => s.short701, 'darts'),
  ]],
  ['Checken', [
    BEST_CHECKOUT,
    best('Höchstes Finish', (s) => s.highestCheckout, 'count'),
    count('Meiste Checks', (s) => s.checkout.hit),
    quota('Am öftesten gleich beim ersten Versuch', (r) => r.s.tries.first.hit, (r) => r.s.tries.first.of, CHECKS, 'erster Dart auf ein Finish im Leg'),
    { label: 'Wenigste Versuche pro Check', hint: 'Darts auf ein Finish', value: (r) => (r.s.checkout.hit && r.s.tries.darts ? r.s.tries.darts / r.s.checkout.hit : undefined), kind: 'mean', min: WON },
    count('Meiste Finishes ab 100', (s) => s.finishes[100]),
    count('Meiste besondere Finishes', (s) => sum(s.checks) + s.gag106[3] + s.quasi106),
    count('Meiste Checks auf D20', (s) => s.checkedOn.D20 ?? 0),
    count('Meiste Checks auf D16', (s) => s.checkedOn.D16 ?? 0),
    count('Meiste verschiedene Check-Felder', (s) => Object.keys(s.checkedOn).length),
  ]],
  ['Totale', [
    count('Meiste geworfene Punkte', (s) => s.thrown),
    count('Meiste überworfene Punkte', (s) => s.bustPoints),
    count('Meiste geworfene Darts', (s) => s.darts),
    count('Meiste T20', (s) => field(s, 20, 3)),
    count('Meiste T19', (s) => field(s, 19, 3)),
    count('Meiste T5', (s) => field(s, 5, 3)),
    count('Meiste T1', (s) => field(s, 1, 3)),
    count('Meiste Bullseyes', (s) => field(s, 25, 2)),
    count('Meiste Triples', (s) => ring(s, 3)),
    count('Meiste Doubles', (s) => ring(s, 2)),
  ]],
  ['Spezial-Darts', PICKABLE.map((n) => count(`Meiste ${PLURAL[n]}`, (s) => s.specials[n] ?? 0))],
  ['Kuriositäten', [
    count('Meiste Spezialaufnahmen', (s) => sum(s.named)),
    count('Meiste Snacks', (s) => named(s, /^(?!Leere).*(Chips|Flips|Zwiebelringe)/), 'Chips, Flips und Zwiebelringe'),
    count('Meiste Tonnen', (s) => named(s, /tonne/i), 'aller Art'),
    count('Meiste Shanghais', (s) => named(s, /^(\d+er-)?Shanghai/)),
    count('Meiste Triple 0', (s) => s.blank.scoring, 'beim Punkten'),
    { label: 'Meiste Ragequits', hint: 'höchster Rest und dann weg', value: (r) => many(r.quits), kind: 'count' },
    count('Meiste taktische Nullen', (s) => s.tactical),
    count('Meiste Littler', (s) => s.littler.hit),
    count('Am öftesten zweimal dieselben drei Darts', (s) => s.ditto),
    count('Meiste falsche Doubles', (s) => wrongs(s, 'D')),
    count('Meiste falsche Triples', (s) => wrongs(s, 'T'), 'nur bei Master Out'),
  ]],
];

/** Jede Spezialaufnahme und jedes besondere Finish einzeln, soweit schon einmal geworfen, in alphabetischer Reihenfolge */
export function singleRecords(careers: Record<string, Career>): RecordDef[] {
  const defs = (pick: (s: Stats) => Record<string, number>) => {
    const names = new Set(Object.values(careers).flatMap((r) => Object.keys(pick(r.s)).filter((k) => pick(r.s)[k] > 0)));
    return [...names].map((k) => count(k, (s) => pick(s)[k] ?? 0));
  };
  const all = [...defs((s) => s.named), ...defs((s) => s.checks), count('106 über D8, D25, D20', (s) => s.gag106[3]), count('Quasi 106', (s) => s.quasi106)];
  return all.filter((d) => Object.values(careers).some((r) => d.value(r))).sort((a, b) => (a.label < b.label ? -1 : 1));
}

/** Rangliste eines Eintrags, der beste Wert zuerst. Gleichstand bleibt nebeneinander stehen. */
export function ranking(def: Pick<RecordDef, 'value' | 'kind' | 'min' | 'best'>, careers: Record<string, Career>): { p: string; value: number; match?: string }[] {
  const need = def.min ? needed(def.min, careers) : 0;
  return Object.entries(careers)
    .flatMap(([p, r]) => {
      const value = def.min && def.min.of(r) < need ? undefined : def.value(r);
      return value === undefined ? [] : [{ p, value, match: def.best?.(r.s)?.match }];
    })
    .sort((a, b) => (isLow(def.kind) ? a.value - b.value : b.value - a.value));
}

const PERSONAL = [
  ['bestMatch', 'Average im Match', 'avg'], ['bestLeg', 'Average im Leg', 'avg'], ['highestCheckout', 'Finish', 'count'], ['bestTurn', 'Aufnahme', 'count'],
  ['short301', '301-Leg', 'darts'], ['short501', '501-Leg', 'darts'], ['short701', '701-Leg', 'darts'],
] as const;
export interface NewRecord {
  p: string;
  label: string;
  kind: RecordDef['kind'];
  value: number;
  /** Bisheriger eigener Bestwert */
  old?: number;
  /** Besser als alle anderen je zuvor und in diesem Match */
  all: boolean;
}
/**
 * Neue Bestwerte eines Matches. `now` sind die Zahlen dieses Matches, `before` die der Spieler und `everyone` die aller Profile vor dem Match.
 * Ein erster Wert ist noch kein Rekord, sonst wäre im ersten Match alles einer.
 */
export function newRecords(players: string[], now: Stats[], before: Stats[], everyone: Stats): NewRecord[] {
  return PERSONAL.flatMap(([k, label, kind]) => {
    const better = (a: number, b: number) => (kind === 'darts' ? a < b : a > b);
    return players.flatMap((p, i): NewRecord[] => {
      const value = now[i][k]?.value;
      const old = before[i][k]?.value;
      const top = everyone[k]?.value;
      if (value === undefined || top === undefined) return [];
      const all = better(value, top) && now.every((s) => !s[k] || !better(s[k]!.value, value));
      return all || (old !== undefined && better(value, old)) ? [{ p, label, kind, value, old, all }] : [];
    });
  });
}

/** Runde Zahlen, die ein eigener Meilenstein sind. Die kleinste steht je Zähler dabei. */
const COUNTERS: { unit: string; from: number; own: number; n: (s: Stats) => number; dart?: true }[] = [
  { unit: 'geworfener Dart', from: 1000, own: 1000, n: (s) => s.darts, dart: true },
  { unit: 'Punkt in X01', from: 100000, own: 10000, n: (s) => s.x01.points },
  { unit: 'Triple 20', from: 100, own: 100, n: (s) => s.fields[20]?.[2] ?? 0 },
  { unit: 'Check', from: 100, own: 100, n: (s) => s.checkout.hit },
  { unit: '180er', from: 25, own: 25, n: (s) => s.over[180] },
];
/** Größte runde Zahl (1, 2,5 oder 5 mal Zehnerpotenz, ab einer Million jede volle), die zwischen `before` und `after` erreicht wurde */
export function crossed(before: number, after: number, from: number): number | undefined {
  const million = Math.floor(after / 1e6) * 1e6;
  if (million > before) return million;
  let hit: number | undefined;
  for (let ten = 10; ten <= after; ten *= 10) for (const n of [ten, ten * 2.5, ten * 5]) if (n >= from && n > before && n <= after) hit = n;
  return hit;
}
export interface Landmark {
  /** Fehlt, wenn die ganze Runde gemeinsam gezählt wird */
  p?: string;
  n: number;
  unit: string;
  /** Der wievielte Dart dieses Matches es war, gezählt über alle oder nur über `p` */
  dart?: number;
}
/** Runde Zahlen, die mit diesem Match erreicht wurden, gemeinsam und je Spieler. Parameter wie bei newRecords. */
export function landmarks(players: string[], now: Stats[], before: Stats[], everyone: Stats): Landmark[] {
  return COUNTERS.flatMap(({ unit, from, own, n, dart }) => {
    const mark = (had: number, got: number, min: number, p?: string): Landmark[] => {
      const hit = crossed(had, had + got, min);
      return hit ? [{ p, n: hit, unit, ...(dart ? { dart: hit - had } : {}) }] : [];
    };
    const all = mark(n(everyone), now.reduce((a, s) => a + n(s), 0), from);
    // Wer bisher allein spielt, bekommt dieselbe Zahl nicht zweimal
    return [...all, ...players.flatMap((p, i) => (n(before[i]) === n(everyone) ? [] : mark(n(before[i]), n(now[i]), own, p)))];
  });
}
