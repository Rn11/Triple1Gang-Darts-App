/** Größen der Spielerfelder in px. `row` = Name links, Rest rechts, sonst steht der Rest unter dem Namen. */
export interface Fit { cols: number; row: boolean; rest: number; name: number; roomy: boolean }

const GAP = 6;
const clamp = (min: number, x: number, max: number) => Math.max(min, Math.min(x, max));

/**
 * Verteilt n Spielerfelder so auf die Fläche, dass die Restpunktzahl möglichst groß wird.
 * Gerechnet statt per CSS, weil alte WebViews keine Container-Abfragen kennen.
 * `digits` = Ziffern der breitesten Zahl, `lines` = Zeilen unter der Zahl.
 */
export function fit(w: number, h: number, n: number, digits: number, lines: number): Fit {
  const wide = 0.49 * digits; // Ziffernbreite von Barlow Condensed
  let best: Fit | undefined;
  let score = 0;
  for (let cols = 1; cols <= Math.min(n, 4); cols++) {
    const rows = Math.ceil(n / cols);
    const cw = (w - GAP * (cols - 1)) / cols;
    const ch = (h - GAP * (rows - 1)) / rows;
    const tall = clamp(16, Math.min(cw * 0.11, ch * 0.12), 46);
    const left = clamp(110, cw * 0.45, cw);
    const side = clamp(16, Math.min(left * 0.112, ch * 0.24), 46);
    const options: Fit[] = [
      { cols, row: false, rest: Math.min((cw - 28) / wide, (ch - 24 - tall * (1.4 + lines * 1.15)) / 0.8), name: tall, roomy: true },
      { cols, row: true, rest: Math.min((cw - left - 28) / wide, (ch - 16) / 0.8), name: side, roomy: ch > side * 4.4 },
    ];
    // Leere Plätze in der letzten Reihe kosten, sonst bleibt Fläche ungenutzt. In sehr schmalen Feldern passt kein Name mehr.
    const used = (n / (cols * rows)) * (cw < 130 ? 0.35 : 1);
    for (const o of options) {
      const value = o.rest * used * (o.row ? 0.9 : 1); // neben der Zahl bleibt der Name kleiner
      if (!best || value > score * 1.02) { best = o; score = value; }
    }
  }
  const f = best!;
  // Sehr viele Spieler auf kleinem Schirm: lieber scrollen als unlesbar klein
  return f.rest < 40 ? { cols: w >= 560 ? 2 : 1, row: true, rest: 44, name: 16, roomy: false } : { ...f, rest: Math.floor(Math.min(f.rest, 520)), name: Math.round(f.name) };
}
