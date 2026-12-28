/**
 * Qualität der Effekte: 2 voll, 1 weniger Teilchen, 0 sparsam. Jedes Gerät fängt mit allem an.
 * Gesenkt und wieder angehoben wird nur nach gemessener Bildrate, nie nach Alter oder Android-Version.
 */
export type Level = 0 | 1 | 2;
export interface Quality {
  level: Level;
  /** So viele flüssige Messfenster hintereinander braucht es zum Anheben */
  need: number;
}

const SLOW = 30;
const SMOOTH = 50;
export const NEED = 15; // etwa drei Effekte

/** Bewertet Messfenster. Zwischen den beiden Schwellen bleibt alles, wie es ist. */
export function judge(q: Quality) {
  let last: boolean[] = [];
  let good = 0;
  return (fps: number): boolean => {
    const slow = fps < SLOW;
    last = [...last, slow].slice(-12);
    good = fps >= SMOOTH ? good + 1 : 0;
    const tooLong = slow && last[last.length - 2];
    const tooOften = last.filter(Boolean).length >= 4;
    if ((tooLong || tooOften) && q.level > 0) {
      q.level--;
      // Nach jedem Absenken länger warten, sonst springt die Stufe hin und her
      q.need = Math.min(240, q.need * 2);
    } else if (good >= q.need && q.level < 2) q.level++;
    else return false;
    last = [];
    good = 0;
    return true;
  };
}
