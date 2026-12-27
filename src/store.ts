import { useEffect, useState } from 'preact/hooks';
import { replay, type MatchView } from './engine/match';
import type { Lookup, Tournament } from './engine/tournament';
import { DEFAULT_CONFIG, type Config, type Match } from './engine/types';

export interface Profile {
  id: string;
  name: string;
  icon: string;
  color: string;
  /** Eigenes Bild als data:-URL */
  photo?: string;
  /** Gewählter Titel, Schlüssel aus TITLES in engine/awards.ts */
  title?: string;
  /** Ausgeblendet statt gelöscht, damit alte Matches ihren Namen behalten */
  gone?: boolean;
}

export type PadLayout = 'ring' | 'rows' | 'board';
export interface Settings {
  pad: PadLayout;
  effects: boolean;
  sound: boolean;
  voice: boolean;
  vibrate: boolean;
  freeSkills: boolean;
  start: 'list' | 'random' | 'bull' | 'last';
  newcomers: boolean;
  setup: { cfg: Config; players: string[] };
}
const DEFAULTS: Settings = {
  pad: 'ring', effects: true, sound: true, voice: false, vibrate: true, freeSkills: false, start: 'list', newcomers: false,
  setup: { cfg: DEFAULT_CONFIG, players: [] },
};

interface Data {
  matches: Match[];
  profiles: Profile[];
  tours: Tournament[];
  settings: Settings;
}
type Table = 'matches' | 'profiles' | 'tours';

export const db: Data & { ready: boolean; persistent: boolean } = {
  matches: [], profiles: [], tours: [], settings: DEFAULTS, ready: false, persistent: true,
};

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
export function useDb() {
  const [, set] = useState(0);
  useEffect(() => {
    const l = () => set((n) => n + 1);
    listeners.add(l);
    l(); // falls sich vor dem Abonnieren schon etwas geändert hat (Laden schlägt sofort fehl)
    return () => void listeners.delete(l);
  }, []);
  return db;
}

let idb: IDBDatabase | undefined;
const TABLES: Table[] = ['matches', 'profiles', 'tours'];
const failed = () => {
  db.persistent = false;
  changed();
};

function write(table: string, fn: (s: IDBObjectStore) => void) {
  if (!idb) return;
  try {
    const tx = idb.transaction(table, 'readwrite');
    tx.onerror = tx.onabort = failed;
    fn(tx.objectStore(table));
  } catch {
    failed();
  }
}

const readAll = (table: string) =>
  new Promise<unknown[]>((ok, no) => {
    const r = idb!.transaction(table).objectStore(table).getAll();
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });

const withDefaults = (s?: Partial<Settings>): Settings => ({
  ...DEFAULTS,
  ...s,
  setup: { players: s?.setup?.players ?? [], cfg: { ...DEFAULT_CONFIG, ...s?.setup?.cfg } },
});

export async function load() {
  try {
    idb = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open('triple1gang', 1);
      r.onupgradeneeded = () => {
        TABLES.forEach((t) => r.result.createObjectStore(t, { keyPath: 'id' }));
        r.result.createObjectStore('kv', { keyPath: 'id' });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = r.onblocked = () => no(r.error);
    });
    const [m, p, t, kv] = await Promise.all([...TABLES, 'kv'].map(readAll));
    db.matches = (m as Match[]).sort((a, b) => a.at - b.at);
    db.profiles = p as Profile[];
    db.tours = (t as Tournament[]).sort((a, b) => a.at - b.at);
    db.settings = withDefaults((kv as { id: string; value: Settings }[]).find((x) => x.id === 'settings')?.value);
    void navigator.storage?.persist?.().catch(() => undefined);
  } catch {
    db.persistent = false;
  }
  db.ready = true;
  changed();
}

export function save<T extends Table>(table: T, item: Data[T][number]) {
  const list = db[table] as { id: string }[];
  const i = list.findIndex((x) => x.id === item.id);
  const next = i < 0 ? [...list, item] : list.map((x, k) => (k === i ? item : x));
  (db as unknown as Record<string, unknown>)[table] = next;
  write(table, (s) => s.put(item));
  changed();
}

export function remove(table: Table, id: string) {
  (db as unknown as Record<string, unknown>)[table] = (db[table] as { id: string }[]).filter((x) => x.id !== id);
  write(table, (s) => s.delete(id));
  changed();
}

export function set(patch: Partial<Settings>) {
  db.settings = { ...db.settings, ...patch };
  write('kv', (s) => s.put({ id: 'settings', value: db.settings }));
  changed();
}

const views = new WeakMap<Match, MatchView>();
/** Match-Objekte werden nie verändert, nur ersetzt. Darum darf das Ergebnis hängen bleiben. */
export function viewOf(m: Match): MatchView {
  let v = views.get(m);
  if (!v) views.set(m, (v = replay(m)));
  return v;
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const profile = (id: string): Profile =>
  db.profiles.find((p) => p.id === id) ?? { id, name: 'Unbekannt', icon: 'target', color: '#8a8275' };
export const activeProfiles = () => db.profiles.filter((p) => !p.gone);
export const lastMatch = () => db.matches.filter((m) => m.done && !m.tour).sort((a, b) => b.done! - a.done!)[0];

/** Ein Ergebnis gilt nur, solange die Paarung noch stimmt (z. B. nach einer Korrektur in einer früheren Runde). */
export const resultsFor = (t: Tournament): Lookup => (game, a, b) => {
  const m = db.matches.find((x) => x.done && x.tour?.id === t.id && x.tour.game === game && x.players.includes(a) && x.players.includes(b));
  const v = m && viewOf(m);
  return v?.winner ? { winner: v.winner, legs: v.legWins } : undefined;
};

export const backup = () =>
  JSON.stringify({ app: 'triple1gang', v: 1, matches: db.matches, profiles: db.profiles, tours: db.tours, settings: db.settings });

/** Führt eine Sicherung mit den vorhandenen Daten zusammen. Wirft bei unbrauchbarem Inhalt. */
export function restore(text: string): number {
  const d = JSON.parse(text) as Partial<Data> & { app?: string };
  if (d.app !== 'triple1gang' || !Array.isArray(d.matches) || !Array.isArray(d.profiles) || !Array.isArray(d.tours)) throw new Error('format');
  // erst alles durchrechnen, damit eine kaputte Datei nichts überschreibt
  d.matches.forEach((m) => replay(m));
  d.profiles.forEach((p) => save('profiles', p));
  d.tours.forEach((t) => save('tours', t));
  d.matches.forEach((m) => save('matches', m));
  if (d.settings) set(withDefaults(d.settings));
  return d.matches.length;
}
