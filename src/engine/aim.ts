import { ringSteps, type Dart } from './board';

/**
 * Genauigkeit und Streuung: Eingetragen werden nur Felder, darum muss das Ziel geschätzt werden. Grundlage ist eine Scheibe in echten Maßen
 * und die Annahme, dass Darts sich wie eine Glocke um das Ziel verteilen. Daraus folgt für jedes Feld, wie wahrscheinlich es bei einem
 * Ziel ist und wie weit es im Schnitt davon entfernt liegt: Die Single 20 liegt näher an der T20 als die D20, die 12 weit daneben.
 */
type Ring = 1 | 2 | 3;
/** Ringe der Scheibe in mm vom Mittelpunkt: [innen, außen, Art]. Art 4 = 25, 5 = Bullseye, 0 = außerhalb */
const RINGS: [number, number, number][] = [[0, 6.35, 5], [6.35, 15.9, 4], [15.9, 99, 1], [99, 107, 3], [107, 162, 1], [162, 170, 2], [170, 260, 0]];
/** Streuung, mit der gerechnet wird, in mm. Passt zu Hobbyspielern, die etwa jeden zwanzigsten Dart ins Triple bringen. */
const SIGMA = 30;
/** Anteil der Würfe, die irgendwo landen. Klein, denn eine 19 zwischen lauter 20ern galt eher der T19, als dass sie 13 cm verrutscht ist. */
const WILD = 0.005;

interface Cell { p: number; mm: number }
type Kind = 'T' | 'D' | 'B';
const tables: Partial<Record<Kind, Record<string, Cell>>> = {};
/** Wahrscheinlichkeit und mittlerer Abstand je Feld. Schlüssel: Art, bei Zahlen dazu der Abstand in Feldern vom Ziel. */
function table(kind: Kind): Record<string, Cell> {
  const known = tables[kind];
  if (known) return known;
  const at = kind === 'T' ? 103 : kind === 'D' ? 166 : 0;
  const sums: Record<string, { w: number; d: number; area: number }> = {};
  let all = 0;
  const PARTS = 8;
  for (const [from, to, ring] of RINGS) for (let i = 0; i < PARTS; i++) {
    const dr = (to - from) / PARTS;
    const r = from + (i + 0.5) * dr;
    // Eine Hälfte reicht, die andere ist gespiegelt
    for (let deg = 1.5; deg < 180; deg += 3) {
      const a = (deg * Math.PI) / 180;
      const mm = Math.sqrt(r * r + at * at - 2 * r * at * Math.cos(a));
      const area = r * dr;
      const w = area * Math.exp(-(mm * mm) / (2 * SIGMA * SIGMA));
      const step = Math.round(deg / 18);
      const key = ring >= 1 && ring <= 3 ? `${ring}/${step}` : String(ring);
      const s = (sums[key] = sums[key] ?? { w: 0, d: 0, area: 0 });
      // Links und rechts sind zwei Felder, gerade voraus und gegenüber nur eines
      s.w += w;
      s.d += w * mm;
      s.area += area;
      all += w;
    }
  }
  const total = Object.values(sums).reduce((n, s) => n + s.area, 0);
  const cells: Record<string, Cell> = {};
  for (const k in sums) {
    const { w, d, area } = sums[k];
    const sides = /\/[1-9]$/.test(k) ? 2 : 1;
    cells[k] = { p: ((1 - WILD) * (w / all) + WILD * (area / total)) / sides, mm: w ? Math.round(d / w) : 0 };
  }
  return (tables[kind] = cells);
}

const cell = (kind: Kind, target: number, d: Dart): Cell => {
  const t = table(kind);
  if (d.x || !d.s) return t['0'];
  if (d.s === 25) return t[d.m === 2 ? '5' : '4'];
  if (kind !== 'B') return t[`${d.m as Ring}/${ringSteps(target, d.s)}`];
  // Vom Bull aus sind alle Zahlen gleich weit weg, die Tabelle kennt sie nur nach Richtung
  return t[`${d.m as Ring}/1`];
};

/** Zu diesen Zielen passt ein Dart beim Punkten, mit der Wahrscheinlichkeit am Anfang eines Legs */
export const AIMS = ['T20', 'T19', 'T18', 'T17', 'D25'] as const;
export type Aim = (typeof AIMS)[number];
const START = [0.76, 0.1, 0.06, 0.04, 0.04];
/** Wer auf ein Feld zielt, bleibt meist dabei */
const STAY = 0.8;
const NUMBER: Record<Aim, number> = { T20: 20, T19: 19, T18: 18, T17: 17, D25: 25 };
const at = (aim: Aim, d: Dart) => cell(aim === 'D25' ? 'B' : 'T', NUMBER[aim], d);

/** Abpraller, Robin Hood und Trickshots sagen nichts darüber, wohin der Dart geflogen ist. Holz und Loch sind daneben. */
export const placed = (d: Dart) => !d.x || d.x === 'wood' || d.x === 'hole';

/** Die wahrscheinlichste Folge von Zielen zu den Darts eines Spielers in einem Leg (Viterbi) */
export function aimsOf(darts: Dart[]): Aim[] {
  let score = START.map(Math.log);
  const from: number[][] = [];
  darts.forEach((d, i) => {
    const back: number[] = [];
    score = AIMS.map((aim, j) => {
      let best = j;
      let top = -Infinity;
      for (let k = 0; k < AIMS.length; k++) {
        // Auch nach einem Wechsel bleibt die 20 das beliebteste Ziel
        const v = score[k] + (i ? Math.log((k === j ? STAY : 0) + (1 - STAY) * START[j]) : k === j ? 0 : -Infinity);
        if (v > top) { top = v; best = k; }
      }
      back.push(best);
      return top + Math.log(at(aim, d).p);
    });
    from.push(back);
  });
  const path: Aim[] = [];
  let j = score.indexOf(Math.max(...score));
  for (let i = darts.length - 1; i >= 0; i--) {
    path[i] = AIMS[j];
    j = from[i][j];
  }
  return path;
}

export interface Aimed {
  /** Genau das Ziel getroffen */
  hit: boolean;
  /** Wenigstens die richtige Zahl */
  number: boolean;
  /** Typischer Abstand des getroffenen Felds vom Ziel in mm, 0 bei einem Treffer */
  mm: number;
}
export function aimed(aim: Aim, d: Dart): Aimed {
  const number = !d.x && d.s === NUMBER[aim];
  const hit = number && d.m === (aim === 'D25' ? 2 : 3);
  return { hit, number, mm: hit ? 0 : at(aim, d).mm };
}
/** Weiter weg war wohl etwas anderes gemeint, etwa ein Split */
const MEANT = 3;
/** Ein Dart auf ein Double zum Check */
export function aimedDouble(n: number, d: Dart): Aimed | undefined {
  if (!d.x && d.s && (d.s === 25 || ringSteps(n, d.s) > MEANT)) return;
  const number = !d.x && d.s === n;
  const hit = number && d.m === 2;
  return { hit, number, mm: hit ? 0 : cell('D', n, d).mm };
}

/** Zähler je Ziel, `D` = Doubles beim Check. `off` = Summe der Abstände in mm */
export interface AimCount {
  darts: Record<string, number>;
  hit: Record<string, number>;
  number: Record<string, number>;
  off: Record<string, number>;
}
export const noAim = (): AimCount => ({ darts: {}, hit: {}, number: {}, off: {} });
export function countAim(c: AimCount, key: string, a: Aimed) {
  c.darts[key] = (c.darts[key] ?? 0) + 1;
  if (a.hit) c.hit[key] = (c.hit[key] ?? 0) + 1;
  if (a.number) c.number[key] = (c.number[key] ?? 0) + 1;
  if (a.mm) c.off[key] = (c.off[key] ?? 0) + a.mm;
}
/** Trägt alle Darts eines Legs beim Punkten ein */
export function countScoring(c: AimCount, darts: Dart[]) {
  const list = darts.filter(placed);
  aimsOf(list).forEach((aim, i) => countAim(c, aim, aimed(aim, list[i])));
}

export interface Precision {
  darts: number;
  hit: number;
  number: number;
  /** Mittlerer Abstand aller Darts und nur der Fehlwürfe vom Ziel in mm */
  spread: number;
  miss: number;
}
export function precision(c: AimCount, keys: readonly string[] = AIMS): Precision | undefined {
  const sum = (x: Record<string, number>) => keys.reduce((n, k) => n + (x[k] ?? 0), 0);
  const darts = sum(c.darts);
  if (!darts) return;
  const hit = sum(c.hit);
  const off = sum(c.off);
  return { darts, hit, number: sum(c.number), spread: off / darts, miss: darts > hit ? off / (darts - hit) : 0 };
}
