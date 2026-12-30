/** Anordnung der Spielerfelder: so groß wie möglich, Blöcke (3x3 bei 9), Zweierreihen oder untereinander */
export type Arrange = 'auto' | 'grid' | 'two' | 'list';

/**
 * Größen der Spielerfelder in px. `row` = Name links, Rest rechts, sonst steht der Rest unter dem Namen.
 * `lines` = so viele der gewünschten Zeilen passen, `min` = Mindesthöhe eines Feldes.
 */
export interface Fit { cols: number; row: boolean; rest: number; name: number; lines: number; min: number }

const GAP = 6;
const clamp = (min: number, x: number, max: number) => Math.max(min, Math.min(x, max));
/** Zeile mit Text und Zeile mit den drei Dartfeldern, Höhe in em des Namens */
export const TEXT_LINE = 1.15;
export const TURN_LINE = 1.9;
const HEAD = 1.4;

/**
 * Verteilt n Spielerfelder so auf die Fläche, dass die Restpunktzahl möglichst groß wird.
 * Gerechnet statt per CSS, weil alte WebViews keine Container-Abfragen kennen.
 * `digits` = Ziffern der breitesten Zahl, `lines` = Höhen der Zeilen unter dem Namen, die wichtigste zuerst.
 */
export function fit(w: number, h: number, n: number, digits: number, lines: number[], arrange: Arrange = 'auto'): Fit {
  const wide = 0.49 * digits; // Ziffernbreite von Barlow Condensed
  const fixed = { auto: 0, grid: Math.ceil(Math.sqrt(n)), two: Math.min(n, 2), list: 1 }[arrange];
  // Wer die Aufnahme im Spielerfeld zeigt, will dort alles sehen: Dann zählen Zeilen mehr als große Zahlen
  // und kleine Schrift kostet ebenfalls.
  const full = lines.length > 2;
  const keep = 0.6; // eine eingeschaltete Zeile entfällt nur, wenn die Zahl sonst sehr viel kleiner würde
  let best: Fit | undefined;
  let score = 0;
  for (let cols = fixed || 1; cols <= (fixed || Math.min(n, 4)); cols++) {
    const rows = Math.ceil(n / cols);
    const cw = (w - GAP * (cols - 1)) / cols;
    const ch = (h - GAP * (rows - 1)) / rows;
    const left = clamp(110, cw * 0.45, cw);
    // Leere Plätze in der letzten Reihe kosten, sonst bleibt Fläche ungenutzt. In sehr schmalen Feldern passt kein Name mehr.
    const used = (n / (cols * rows)) * (cw < 130 ? 0.35 : 1);
    for (let k = lines.length; k >= Math.min(1, lines.length); k--) {
      const text = HEAD + lines.slice(0, k).reduce((a, b) => a + b, 0);
      const tall = clamp(16, Math.min(cw * 0.11, ch * 0.12), 46);
      const side = Math.min(left * 0.112, (ch - 16) / text, 46);
      const options: Fit[] = (full ? [1, 0.85, 0.7] : [1]).map((x) => {
        const name = Math.max(16, tall * x);
        return { cols, row: false, rest: Math.min((cw - 28) / wide, (ch - 24 - name * text) / 0.8), name, lines: k, min: 0 };
      });
      // Neben der Zahl darf die Schrift nicht zu klein werden, dann lieber eine Zeile weniger
      if (side >= 15 || k <= 1) options.push({ cols, row: true, rest: Math.min((cw - left - 28) / wide, (ch - 16) / 0.8), name: Math.max(15, side), lines: k, min: 0 });
      for (const o of options) {
        const value = o.rest * used * (full ? Math.sqrt(o.name) : 1) * (o.row ? 0.9 : 1) * keep ** (lines.length - k); // neben der Zahl bleibt der Name kleiner
        if (!best || value > score * 1.02) { best = o; score = value; }
      }
    }
  }
  const f = best!;
  if (f.rest >= 40) return { ...f, rest: Math.floor(Math.min(f.rest, 520)), name: Math.round(f.name) };
  // Sehr viele Spieler auf kleinem Schirm: lieber scrollen als unlesbar klein
  const cols = fixed || (w >= 560 ? 2 : 1);
  const cw = (w - GAP * (cols - 1)) / cols;
  const row = cw >= 210;
  const k = Math.min(lines.length, row && !fixed ? 1 : lines.length);
  const text = 16 * (HEAD + lines.slice(0, k).reduce((a, b) => a + b, 0));
  const rest = Math.floor(Math.min(44, (cw - 28) / wide));
  return { cols, row, rest, name: 16, lines: k, min: Math.ceil(row ? Math.max(text, rest * 0.8) + 14 : text + rest * 0.8 + 24) };
}
