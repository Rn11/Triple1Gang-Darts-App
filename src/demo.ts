import type { Dart } from './engine/board';
import { addAction, newLeg, startFor } from './engine/match';
import { DEFAULT_CONFIG, type Hero, type Match, type Mode } from './engine/types';
import { changed, db, type Layout, type Profile } from './store';

/** Adresse und Match-ID der Vorschau */
export const DEMO = 'demo';
export interface DemoSetup {
  players: number;
  mode: Mode;
  sets: boolean;
  layout: Layout;
}

const NAMES = ['Max', 'Björn', 'Lars', 'Maximiliane', 'Kai', 'Fabi', 'Frank', 'Ole', 'Triple-Tina', 'Jo', 'Der mit dem langen Namen', 'Uwe', 'Mia', 'Tom', 'Eva', 'Ben'];
const COLORS = ['#c8362e', '#3f6fc4', '#2f8f57', '#d9a521', '#7d55b8', '#2a8c99', '#e0702a', '#b9487f'];
const ICONS = ['target', 'crown', 'beer', 'rocket', 'cat', 'flame', 'pizza', 'anchor'];
const T = (s: number): Dart => ({ s, m: 3 });
const S = (s: number): Dart => ({ s, m: 1 });
const TURNS: Dart[][] = [[T(20), S(20), S(5)], [T(19), S(19), S(3)], [S(20), S(1), T(20)], [T(20), T(20), S(20)], [S(18), T(18), S(4)], [S(16), S(17), { s: 25, m: 1 }], [T(20), S(0), S(20)]];

/** Match mit angefangener Aufnahme */
export function demoMatch({ players: n, mode, sets }: Omit<DemoSetup, 'layout'>, ids: string[]): Match {
  const hero: Hero = { cls: 'warrior', skills: [] };
  const cfg = { ...DEFAULT_CONFIG, mode, sets: sets ? 3 : 1, legs: sets ? 3 : 1, heroes: mode === 'dartpg' ? Object.fromEntries(ids.map((p) => [p, hero])) : {} };
  let m: Match = { id: DEMO, at: Date.now(), players: ids, cfg, legs: [newLeg(cfg, ids)] };
  // Zwei Aufnahmen für jeden, der Nächste hat schon zwei Darts geworfen
  const count = startFor(cfg, ids[0]) > 200 || mode !== 'x01' ? 2 * n : n;
  for (let i = 0; i < count; i++) for (const d of TURNS[i % TURNS.length]) m = addAction(m, d);
  for (const d of [T(20), S(20)]) m = addAction(m, d);
  return m;
}

export const demoPlayers = (n: number) =>
  Array.from({ length: n }, (_, i): Profile => ({ id: `demo${i}`, name: NAMES[i % NAMES.length], icon: ICONS[i % ICONS.length], color: COLORS[i % COLORS.length] }));

function show(x: DemoSetup) {
  db.profiles = demoPlayers(x.players);
  db.matches = [demoMatch(x, db.profiles.map((p) => p.id))];
  db.settings = { ...db.settings, ...x.layout, sound: false, voice: false };
  db.ready = true;
  changed();
}

/** Startet die Vorschau, wenn die Seite dafür im Rahmen geladen wurde. Ohne `load` bleibt der Speicher des Geräts unberührt. */
export function startDemo(): boolean {
  if (location.hash !== '#' + DEMO || parent === window) return false;
  addEventListener('message', (e) => { if (e.source === parent && (e.data as { demo?: DemoSetup })?.demo) show((e.data as { demo: DemoSetup }).demo); });
  parent.postMessage('demo-ready', '*');
  return true;
}
