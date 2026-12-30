import type { Career } from './awards';
import { GOOD_FROM, average, wrongs, type Best, type Stats } from './stats';

/** Rekordbuch: je Eintrag ein Wert pro Spieler, `undefined` = nimmt noch nicht teil. */
export interface RecordDef {
  label: string;
  /** Teilnahmebedingung oder Erklärung */
  hint?: string;
  value: (r: Career) => number | undefined;
  /** Match, in dem der Wert entstand */
  best?: (s: Stats) => Best | undefined;
  kind: 'count' | 'avg' | 'rate' | 'darts';
}
const many = (n: number) => (n > 0 ? n : undefined);
const sum = (x: Record<string, number>) => Object.values(x).reduce((a, b) => a + b, 0);
const best = (label: string, pick: (s: Stats) => Best | undefined, kind: RecordDef['kind']): RecordDef =>
  ({ label, value: (r) => pick(r.s)?.value, best: pick, kind });
const count = (label: string, n: (s: Stats) => number, hint?: string): RecordDef => ({ label, hint, value: (r) => many(n(r.s)), kind: 'count' });

export const MIN_MATCHES = 5;
export const MIN_CHECKS = 20;

export const RECORDS: [string, RecordDef[]][] = [
  ['Siege', [
    { label: 'Höchste Siegquote', hint: `ab ${MIN_MATCHES} Matches gegen andere`, value: (r) => (r.duels.of >= MIN_MATCHES ? r.duels.hit / r.duels.of : undefined), kind: 'rate' },
    { label: 'Meiste Siege', value: (r) => many(r.duels.hit), kind: 'count' },
    { label: 'Längste Siegesserie', value: (r) => many(r.streak), kind: 'count' },
    { label: 'Meiste Turniersiege', value: (r) => many(r.trophies.length), kind: 'count' },
  ]],
  ['Punkten', [
    { label: 'Bester Average insgesamt', hint: `ab ${MIN_MATCHES} Matches`, value: (r) => (r.s.matches.of >= MIN_MATCHES && r.s.x01.darts ? average(r.s.x01) : undefined), kind: 'avg' },
    best('Bester Average in einem Match', (s) => s.bestMatch, 'avg'),
    best('Bester Average in einem Leg', (s) => s.bestLeg, 'avg'),
    best('Höchste Aufnahme', (s) => (s.bestTurn?.value ? s.bestTurn : undefined), 'count'),
    count('Meiste 180er', (s) => s.over[180]),
    count('Meiste Aufnahmen ab 140', (s) => s.over[140]),
    count('Meiste gute Matches', (s) => s.good[GOOD_FROM], `ab ${GOOD_FROM} Average`),
  ]],
  ['Schnellste Legs', [
    best('301', (s) => s.short301, 'darts'),
    best('501', (s) => s.short501, 'darts'),
    best('701', (s) => s.short701, 'darts'),
  ]],
  ['Checken', [
    { label: 'Beste Check-out-Quote', hint: `ab ${MIN_CHECKS} Darts auf ein Finish`, value: (r) => (r.s.checkout.of >= MIN_CHECKS ? r.s.checkout.hit / r.s.checkout.of : undefined), kind: 'rate' },
    best('Höchstes Finish', (s) => s.highestCheckout, 'count'),
    count('Meiste Finishes ab 100', (s) => s.finishes[100]),
    count('Meiste besondere Finishes', (s) => sum(s.checks) + s.gag106[3] + s.quasi106),
  ]],
  ['Kuriositäten', [
    count('Meiste Spezialaufnahmen', (s) => sum(s.named)),
    count('Meiste Triple 0', (s) => s.blank.scoring + s.blank.finish),
    count('Meiste taktische Nullen', (s) => s.tactical),
    count('Meiste falsche Doubles', (s) => wrongs(s, 'D')),
    count('Meiste falsche Triples', (s) => wrongs(s, 'T'), 'nur bei Master Out'),
  ]],
];

/** Rangliste eines Eintrags, der beste Wert zuerst. Gleichstand bleibt nebeneinander stehen. */
export function ranking(def: RecordDef, careers: Record<string, Career>): { p: string; value: number; match?: string }[] {
  return Object.entries(careers)
    .flatMap(([p, r]) => {
      const value = def.value(r);
      return value === undefined ? [] : [{ p, value, match: def.best?.(r.s)?.match }];
    })
    .sort((a, b) => (def.kind === 'darts' ? a.value - b.value : b.value - a.value));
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
