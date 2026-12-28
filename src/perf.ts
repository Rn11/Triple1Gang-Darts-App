import { version } from '../package.json';
import { NEED, judge, type Level, type Quality } from './engine/quality';

/** Dauer eines Messfensters in ms */
const WINDOW = 500;
const KEY = 'qualitaet';
/** Nach einem Update fängt wieder jedes Gerät mit allen Effekten an. */
function load(): Quality {
  try {
    const [app, level, need] = (localStorage.getItem(KEY) ?? '').split(' ');
    if (app === version && /^[012]$/.test(level) && Number(need) >= NEED) return { level: Number(level) as Level, need: Number(need) };
  } catch { /* in eingebetteten Vorschauen gesperrt */ }
  return { level: 2, need: NEED };
}

export const quality = load();
const rate = judge(quality);
const mark = () => document.documentElement.classList.toggle('lite', quality.level === 0);
mark();

/** Misst fortlaufend, solange ein Effekt läuft. Im Stillstand gibt es keine Messung, sie würde nur Strom kosten. */
export function watch(changed: () => void): () => void {
  let start = 0;
  let frames = 0;
  let id = 0;
  const step = (now: number) => {
    id = requestAnimationFrame(step);
    if (!start) start = now;
    else frames++;
    const time = now - start;
    if (time < WINDOW) return;
    const fps = (frames * 1000) / time;
    start = now;
    frames = 0;
    // Lange Pausen sind kein Ruckeln, sondern eine App im Hintergrund
    if (time > 4 * WINDOW || !rate(fps)) return;
    mark();
    try { localStorage.setItem(KEY, `${version} ${quality.level} ${quality.need}`); } catch { /* gilt dann bis zum Schließen */ }
    changed();
  };
  // Der Aufbau des Effekts zählt nicht mit
  const wait = setTimeout(() => { id = requestAnimationFrame(step); }, 200);
  return () => { clearTimeout(wait); cancelAnimationFrame(id); };
}
