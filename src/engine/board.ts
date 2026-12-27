/** Zahlen im Uhrzeigersinn, beginnend oben. */
export const RING = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

export type Mult = 1 | 2 | 3;

export const SPECIALS = {
  bounce: 'Abpraller',
  robin: 'Robin Hood',
  oops: 'Huch / Ups',
  curse: '„Scheiße!“',
  wood: 'Holz',
  hole: 'Loch einer Zahl',
  trick: 'Trickshot',
} as const;
export type Special = keyof typeof SPECIALS;

export interface Dart {
  /** Feld 1–20, 25 = Bull, 0 = kein Treffer */
  s: number;
  m: Mult;
  /** Spezialwurf, zählt immer 0 */
  x?: Special;
  /** Zahl, in deren Loch der Dart steckt (nur x = 'hole') */
  n?: number;
  /** Bestätigter Check über beide Löcher der 8 */
  c?: 1;
}

export const points = (d: Dart) => (d.x ? 0 : d.s * d.m);

export function neighbours(n: number): [number, number] {
  const i = RING.indexOf(n);
  return [RING[(i + 19) % 20], RING[(i + 1) % 20]];
}

/** Schwarze Einzelfelder haben rote Doppel/Triple, weiße haben grüne. Bull: 25 grün, 50 rot. */
export function isBlack(d: Dart): boolean {
  if (d.s === 25) return d.m === 2;
  return RING.indexOf(d.s) % 2 === 0;
}

export function dartLabel(d: Dart): string {
  if (d.x === 'hole') return `Loch ${d.n}`;
  if (d.x) return SPECIALS[d.x];
  if (d.s === 0) return 'Daneben';
  if (d.s === 25) return d.m === 2 ? 'Bull' : '25';
  return ['', '', 'D', 'T'][d.m] + d.s;
}

export const ALL_TARGETS: Dart[] = [
  ...([3, 2, 1] as Mult[]).flatMap((m) => Array.from({ length: 20 }, (_, i) => ({ s: 20 - i, m }))),
  { s: 25, m: 2 },
  { s: 25, m: 1 },
];
