/** Anordnung der Spielerfelder: so groß wie möglich, Blöcke (3x3 bei 9), Zweierreihen oder untereinander */
export type Arrange = 'auto' | 'grid' | 'two' | 'list';

/**
 * Größen der Spielerfelder in px. `row` = Name links, Rest rechts, sonst steht der Rest unter dem Namen.
 * `lines` = so viele der gewünschten Zeilen passen, `min` = Mindesthöhe eines Feldes.
 * `sizes` = Faktoren für Name und Zeilen, so weit die Breite sie zulässt.
 */
export interface Fit { cols: number; row: boolean; rest: number; name: number; lines: number; min: number; sizes: number[] }
/** Vom Nutzer gewünschte Größen, 1 = wie berechnet */
export interface Wish { rest: number; name: number; lines: number[] }

const GAP = 6;
const clamp = (min: number, x: number, max: number) => Math.max(min, Math.min(x, max));
/** Zeile mit Text und Zeile mit den drei Dartfeldern, Höhe in em des Namens */
export const TEXT_LINE = 1.15;
export const TURN_LINE = 1.9;
const HEAD = 1.4;
/** So breit werden die Zeilen höchstens, in em des Namens. Nur zum Begrenzen vergrößerter Zeilen. */
const wideOf = (tall: number) => (tall === TURN_LINE ? 8.8 : 7.2);

/**
 * Verteilt n Spielerfelder so auf die Fläche, dass die Restpunktzahl möglichst groß wird.
 * Gerechnet statt per CSS, weil alte WebViews keine Container-Abfragen kennen.
 * `digits` = Ziffern der breitesten Zahl, `lines` = Höhen der Zeilen unter dem Namen, die wichtigste zuerst.
 */
export function fit(w: number, h: number, n: number, digits: number, lines: number[], arrange: Arrange = 'auto', wish?: Wish): Fit {
  const wide = 0.49 * digits; // Ziffernbreite von Barlow Condensed
  const fixed = { auto: 0, grid: Math.ceil(Math.sqrt(n)), two: Math.min(n, 2), list: 1 }[arrange];
  // Wer die Aufnahme im Spielerfeld zeigt, will dort alles sehen: Dann zählen Zeilen mehr als große Zahlen
  // und kleine Schrift kostet ebenfalls.
  const full = lines.length > 2;
  const big = wish?.rest ?? 1;
  const grown = !!wish && [wish.name, ...wish.lines].some((x) => x > 1);
  // Eine eingeschaltete Zeile entfällt nur, wenn die Zahl sonst sehr viel kleiner würde. Wer Zeilen vergrößert, nimmt das eher in Kauf.
  const keep = grown ? 0.4 : 0.6;
  const all = [HEAD, ...lines];
  const sizesFor = (k: number, name: number, room: number) =>
    all.slice(0, k + 1).map((tall, i) => {
      const x = (i ? wish?.lines[i - 1] : wish?.name) ?? 1;
      return x > 1 ? Math.min(x, Math.max(1, room / (wideOf(tall) * name))) : x;
    });
  const height = (sizes: number[]) => sizes.reduce((sum, x, i) => sum + x * all[i], 0);
  let best: Fit | undefined;
  let score = 0;
  for (let cols = fixed || 1; cols <= (fixed || Math.min(n, 4)); cols++) {
    const rows = Math.ceil(n / cols);
    const cw = (w - GAP * (cols - 1)) / cols;
    const ch = (h - GAP * (rows - 1)) / rows;
    const half = clamp(110, cw * 0.45, cw);
    const left = big > 1 ? clamp(Math.min(125, half), half / big, half) : half;
    // Leere Plätze in der letzten Reihe kosten, sonst bleibt Fläche ungenutzt. In sehr schmalen Feldern passt kein Name mehr.
    const used = (n / (cols * rows)) * (cw < 130 ? 0.35 : 1);
    for (let k = lines.length; k >= Math.min(1, lines.length); k--) {
      const tall = clamp(16, Math.min(cw * 0.11, ch * 0.12), 46);
      const options: Fit[] = (full ? [1, 0.85, 0.7] : [1]).map((x) => {
        let name = Math.max(16, tall * x);
        const sizes = sizesFor(k, name, cw - 24);
        const text = height(sizes);
        const most = (cw - 28) / wide;
        let rest = Math.min(most, (ch - 24 - name * text) / 0.8);
        if (big > 1) {
          // Der größere Rest nimmt den Zeilen Platz weg, bis sie gerade noch lesbar sind
          const want = Math.min(rest * big, most);
          name = clamp(Math.min(14, name), (ch - 24 - 0.8 * want) / text, name);
          rest = Math.min(want, (ch - 24 - name * text) / 0.8);
        }
        return { cols, row: false, rest, name, lines: k, min: 0, sizes };
      });
      const sideSizes = sizesFor(k, Math.min(left * 0.112, 46), left - 16);
      const side = Math.min(left * 0.112, (ch - 16) / height(sideSizes), 46);
      // Neben der Zahl darf die Schrift nicht zu klein werden, dann lieber eine Zeile weniger
      if (side >= 15 / Math.max(1, big) || k <= 1) options.push({ cols, row: true, rest: Math.min((cw - left - 28) / wide, (ch - 16) / 0.8), name: Math.max(big > 1 ? 13 : 15, side), lines: k, min: 0, sizes: sideSizes });
      for (const o of options) {
        const value = o.rest * used * (full ? Math.sqrt(o.name) : 1) * (o.row ? 0.9 : 1) * keep ** (lines.length - k); // neben der Zahl bleibt der Name kleiner
        if (!best || value > score * 1.02) { best = o; score = value; }
      }
    }
  }
  const f = best!;
  const small = Math.min(1, big);
  if (f.rest >= 40) return { ...f, rest: Math.floor(Math.min(f.rest, 520) * small), name: Math.round(f.name) };
  // Sehr viele Spieler auf kleinem Schirm: lieber scrollen als unlesbar klein
  const cols = fixed || (w >= 560 ? 2 : 1);
  const cw = (w - GAP * (cols - 1)) / cols;
  const row = cw >= 210;
  const k = Math.min(lines.length, row && !fixed ? 1 : lines.length);
  const sizes = sizesFor(k, 16, row ? cw * 0.55 : cw - 24);
  const text = 16 * height(sizes);
  const rest = Math.floor(Math.min(44 * big, (cw - 28) / wide / (row && big > 1 ? 1.8 : 1)));
  return { cols, row, rest, name: 16, lines: k, min: Math.ceil(row ? Math.max(text, rest * 0.8) + 14 : text + rest * 0.8 + 24), sizes };
}
