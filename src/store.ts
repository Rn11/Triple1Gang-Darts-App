import { useEffect, useState } from 'preact/hooks';
import { version } from '../package.json';
import { orderByScore, replay, sameRest, type MatchView } from './engine/match';
import { fromRow, pack, same, toRow, type Row, type Sum } from './engine/pack';
import { keepStats, loadStats, prepareStats, saveStats } from './engine/stats';
import type { Arrange } from './engine/fit';
import type { Fixture, Plan } from './engine/plan';
import type { Lookup, Result, Tournament } from './engine/tournament';
import type { Training, TrainingKind } from './engine/training';
import { DEFAULT_CONFIG, type Config, type Match, type OutMode } from './engine/types';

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
  /** Mit diesem Profil zusammengeführt, siehe mergeProfiles */
  into?: string;
  /** Löschung beantragt (Zeitpunkt), in einer Gruppe entscheidet der Admin */
  wish?: number;
  /** Zählt nicht zur Statistik, siehe `counts`. Matches bleiben, der Status lässt sich jederzeit ändern. */
  guest?: boolean;
}

export type PadLayout = 'ring' | 'rows' | 'board';
/** Größen der Spielansicht in Prozent, siehe ui/Sizes.tsx */
export interface Sizes { rest: number; name: number; turn: number; last: number; info: number; way: number }
export const NORMAL: Sizes = { rest: 100, name: 100, turn: 100, last: 100, info: 100, way: 100 };
/** Was Spielansicht und Eingabefeld zeigen, siehe LayoutOptions in ui/Layout.tsx */
export interface Layout {
  pad: PadLayout;
  /** Eingabefeld „Wie die Scheibe“: 0, Spezial und Zurück unter den Zahlen */
  under: boolean;
  /** Eingabefeld „Zahlenreihe“: Zahlen je Reihe */
  perRow: 4 | 5;
  arrange: Arrange;
  /** Aktuelle Aufnahme über dem Eingabefeld, beim Spieler oder an beiden Stellen */
  turnAt: 'pad' | 'both' | 'tile';
  /** Die fertige Aufnahme bleibt über dem Eingabefeld stehen, bis der Nächste wirft */
  keepTurn: boolean;
  size: Sizes;
  /** Zeilen im Spielerfeld */
  showLast: boolean;
  showAvg: boolean;
  showDarts: boolean;
}
export interface Settings extends Layout {
  /** Stand der Vorgaben, siehe withDefaults */
  rev: number;
  effects: boolean;
  sound: boolean;
  voice: boolean;
  vibrate: boolean;
  freeSkills: boolean;
  start: 'list' | 'random' | 'bull' | 'last';
  newcomers: boolean;
  /** Wer dieses Gerät im Terminplaner zuletzt benutzt hat */
  me?: string;
  setup: {
    cfg: Config;
    players: string[];
    /** Nach diesem Match stehen die Spieler schon in der Reihenfolge fürs nächste, siehe `planNext` */
    after?: string;
    /** Gleicher Rest in diesem Match: Diese Gruppen bullen vor dem Start noch aus */
    ties?: string[][];
  };
  /** Sortierung der Spielerprofile */
  sort: 'created' | 'name' | 'games';
  /** Zuletzt gewähltes Training. `fields` leer = alle Felder */
  train: { player?: string; kind: TrainingKind; rounds: number; per: number; out: OutMode; fields: string[]; mix: boolean };
}
const DEFAULTS: Settings = {
  pad: 'rows', under: true, perRow: 5, arrange: 'auto', turnAt: 'pad', keepTurn: false, size: NORMAL, showLast: true, showAvg: true, showDarts: true, rev: 1,
  effects: true, sound: true, voice: false, vibrate: true, freeSkills: false, start: 'list', newcomers: false, sort: 'created',
  setup: { cfg: DEFAULT_CONFIG, players: [] },
  train: { kind: 'scoring', rounds: 20, per: 2, out: 'double', fields: [], mix: false },
};

interface Data {
  matches: Match[];
  profiles: Profile[];
  tours: Tournament[];
  plans: Plan[];
  trainings: Training[];
  settings: Settings;
}
export type Table = 'matches' | 'profiles' | 'tours' | 'plans' | 'trainings';
type Item = Match | Profile | Tournament | Plan | Training;
/** Zeitpunkt der letzten Änderung, für den Abgleich zwischen Geräten */
type Stamped = { id: string; mod?: number };

/** Gruppe, mit der dieses Gerät abgeglichen wird, siehe sync.ts */
export interface Group {
  code: string;
  /** Bis zu diesem Serverzeitpunkt (ms) ist alles geladen */
  cursor: number;
  /** App-Version des letzten Abgleichs */
  app: string;
  /** Serverzeitpunkt des ältesten Eintrags, den diese Version nicht lesen konnte, sonst Infinity. Nach einem Update wird ab hier neu geladen, ohne Angabe alles. */
  missed?: number;
  name?: string;
  /** Kürzel der Gruppe */
  tag?: string;
  /** Statistik zählt erst ab diesem Zeitpunkt, siehe `statsFrom` */
  since?: number;
  /** Hauptgeräte: Nur ihre Matches zählen sofort, alle anderen prüft erst der Admin. Leer = alle Geräte zählen. */
  mains?: string[];
  /** Letzter erfolgreicher Abgleich */
  at?: number;
  /** Prüfwert der Admin-PIN. Fehlt, solange die Gruppe keinen Admin hat. */
  admin?: { salt: string; hash: string };
  /** `hash` der PIN, mit der auf diesem Gerät der Admin-Mode eingeschaltet wurde. Eine neue PIN schaltet ihn so überall sonst aus. */
  unlocked?: string;
  /** Geräte der Gruppe nach ihrer Kennung */
  devices?: Record<string, Peer>;
  /** Vom Admin zugeordnete Profile nach Gerätekennung */
  given?: Record<string, Given>;
}
export interface Given {
  /** Fehlt, wenn das Gerät niemandem allein gehört */
  own?: string;
  /** Serverzeitpunkt */
  at: number;
}
export interface Peer {
  /** z. B. „Android 11, WebView 95“ */
  name: string;
  app: string;
  /** Profil, zu dem das Gerät gehört */
  own?: string;
  admin?: boolean;
  /** Serverzeitpunkt der letzten Meldung */
  seen: number;
}
/** Dieses Gerät. Steht nicht in der Sicherung, sonst hätten nach dem Laden zwei Geräte dieselbe Kennung. */
export interface Device {
  id: string;
  /** Eigenes Profil. Ohne Admin-Mode gibt es in einer Gruppe nur eins pro Gerät. */
  own?: string;
  /** `at` der letzten übernommenen Zuordnung des Admins */
  given?: number;
}
/** Noch nicht hochgeladene Änderung, `gone` = gelöscht */
export interface Pending {
  table: Table;
  id: string;
  mod: number;
  gone?: boolean;
}

/**
 * Eine Gruppe auf diesem Gerät, online oder nur lokal. Jede hat ihre eigene Datenbank, geladen ist immer nur eine.
 * So kann nichts aus der einen in die andere geraten, und weitere Gruppen kosten keinen Arbeitsspeicher.
 */
export interface Place {
  id: string;
  /** Name und Kürzel, bei Online-Gruppen vom letzten Abgleich */
  name?: string;
  tag?: string;
  /** Code der Online-Gruppe, fehlt bei Gruppen nur auf diesem Gerät */
  code?: string;
}
/** Steht als `places` in der ersten Datenbank */
interface Places {
  active: string;
  list: Place[];
  /** Gelöschte Gruppen, deren Daten beim nächsten Start entfernt werden */
  trash: string[];
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** `blocked`: Ein anderes Fenster mit einer älteren Version ist noch offen, erst danach darf diese an die Daten. */
export const db: Data & { ready: boolean; blocked: boolean; persistent: boolean; test?: Match; group?: Group; device: Device; refreshToken?: string; places: Place[]; place: string; since?: number } = {
  matches: [], profiles: [], tours: [], plans: [], trainings: [], settings: DEFAULTS, ready: false, blocked: false, persistent: true, device: { id: uid() }, places: [], place: 'main',
};

const listeners = new Set<() => void>();
export const changed = () => listeners.forEach((l) => l());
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
export const TABLES: Table[] = ['matches', 'profiles', 'tours', 'plans', 'trainings'];
const failed = () => {
  db.persistent = false;
  changed();
};

function write(tables: string[], fn: (store: (table: string) => IDBObjectStore) => void) {
  if (!idb) return;
  try {
    const tx = idb.transaction(tables, 'readwrite');
    tx.onerror = tx.onabort = failed;
    fn((t) => tx.objectStore(t));
  } catch {
    failed();
  }
}

const readAll = <T,>(table: string) =>
  new Promise<T[]>((ok, no) => {
    const r = idb!.transaction(table).objectStore(table).getAll();
    r.onsuccess = () => ok(r.result as T[]);
    r.onerror = () => no(r.error);
  });

/** Einstellungen aus der Zeit vor `rev` kennen nur die alten Vorgaben. Wer daran nichts geändert hatte, bekommt einmalig die neuen. */
const oldDefaults = (s?: Partial<Settings>): Partial<Settings> => (!s || s.rev ? {} : { under: true, rev: 1, ...(s.pad === 'ring' && !s.under ? { pad: 'rows' } : {}) });
const withDefaults = (s?: Partial<Settings>): Settings => ({
  ...DEFAULTS,
  ...s,
  ...oldDefaults(s),
  size: { ...NORMAL, ...s?.size },
  train: { ...DEFAULTS.train, ...s?.train },
  setup: { ...s?.setup, players: s?.setup?.players ?? [], cfg: { ...DEFAULT_CONFIG, ...s?.setup?.cfg } },
});

/** Die erste Gruppe behält die Datenbank aus der Zeit, als es nur eine gab. */
const MAIN = 'main';
const fileOf = (place: string) => (place === MAIN ? 'triple1gang' : `triple1gang-${place}`);
const openPlace = (place: string) =>
  new Promise<IDBDatabase>((ok, no) => {
    // Seit 2 liegen beendete Matches gepackt. So öffnen ältere Versionen die Daten gar nicht erst, statt sie falsch zu lesen. 3 bringt die Termine, 4 die Trainings.
    const r = indexedDB.open(fileOf(place), 4);
    r.onupgradeneeded = () => {
      for (const t of [...TABLES, 'kv']) if (!r.result.objectStoreNames.contains(t)) r.result.createObjectStore(t, { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
    r.onblocked = () => {
      db.blocked = true;
      changed();
    };
  });
/** Führt `fn` in einer Transaktion aus und wartet, bis alles gespeichert ist. */
const commit = (on: IDBDatabase, tables: string[], fn: (tx: IDBTransaction) => void) =>
  new Promise<void>((ok, no) => {
    const tx = on.transaction(tables, 'readwrite');
    tx.oncomplete = () => ok();
    tx.onerror = tx.onabort = () => no(tx.error);
    fn(tx);
  });

const placesOf = (x?: { value: Places }): Places => x?.value ?? { active: MAIN, list: [{ id: MAIN }], trash: [] };
/** Ändert die Liste der Gruppen. Liest sie dafür frisch, ein anderes Fenster könnte sie geändert haben. */
async function editPlaces(fn: (p: Places, tx: IDBTransaction) => void) {
  const main = await openPlace(MAIN);
  try {
    let next: Places | undefined;
    await commit(main, [...TABLES, 'kv'], (tx) => {
      const r = tx.objectStore('kv').get('places');
      r.onsuccess = () => {
        next = placesOf(r.result as { value: Places } | undefined);
        fn(next, tx);
        tx.objectStore('kv').put({ id: 'places', value: next });
      };
    });
    db.places = next!.list;
  } finally {
    main.close();
  }
  changed();
}
/** Hält Name und Code der offenen Gruppe in der Liste aktuell, damit man sie auch von einer anderen aus erkennt. */
function notePlace() {
  const now = db.places.find((p) => p.id === db.place);
  if (!now) return;
  const g = db.group;
  const next: Place = { id: now.id, name: g?.name || now.name, tag: g?.name ? g.tag : now.tag, code: g?.code };
  if (next.name === now.name && next.tag === now.tag && next.code === now.code) return;
  db.places = db.places.map((p) => (p === now ? next : p)); // gleich merken, sonst schreibt jeder Abgleich noch einmal
  editPlaces((p) => { p.list = p.list.map((x) => (x.id === next.id ? next : x)); }).catch(() => undefined);
}

/** Was in den Einstellungen Spieler nennt, gehört zur Gruppe. Alles andere gilt für das Gerät und zieht beim Wechsel mit um. */
const moveSettings = (theirs?: Partial<Settings>): Settings => {
  const { me, setup, train } = withDefaults(theirs);
  return { ...db.settings, me, setup, train };
};
/** Bereitet die Datenbank einer Gruppe vor, bevor zu ihr gewechselt wird. */
async function preparePlace(id: string, group?: Group) {
  await saved();
  const on = await openPlace(id);
  try {
    await commit(on, ['kv'], (tx) => {
      const kv = tx.objectStore('kv');
      const r = kv.get('settings');
      r.onsuccess = () => kv.put({ id: 'settings', value: moveSettings((r.result as { value: Settings } | undefined)?.value) });
      if (group) kv.put({ id: 'group', value: group });
    });
  } finally {
    on.close();
  }
}
/** Wartet, bis alle bisherigen Änderungen gespeichert sind. */
const saved = async () => { if (idb) await commit(idb, [...TABLES, 'kv'], (tx) => void tx.objectStore('kv').count()); };

// Nach diesen dreien muss die Seite neu laden (`restart` in ui/Places.tsx). So bleibt nichts von der alten Gruppe im
// Speicher, auch kein Abgleich, der gerade noch läuft. Bei einem Fehler werfen sie, dann hat sich nichts geändert.

/** Legt eine leere Gruppe an und macht sie zur aktiven. Mit `group` ist sie gleich online. */
export async function addPlace(name?: string, group?: Group) {
  const id = uid();
  await preparePlace(id, group);
  await editPlaces((p) => {
    p.list.push({ id, name, code: group?.code });
    p.active = id;
  });
}
export async function switchPlace(id: string, also: (p: Places) => void = () => undefined) {
  await preparePlace(id);
  let there = false;
  await editPlaces((p) => {
    there = p.list.some((x) => x.id === id);
    if (!there) return;
    p.active = id;
    also(p);
  });
  if (!there) throw new Error('Gruppe fehlt'); // in einem anderen Fenster gelöscht
}
/** Löscht die offene Gruppe von diesem Gerät und wechselt zu einer anderen. Online und auf anderen Geräten bleibt sie. */
export async function removePlace() {
  const next = db.places.find((p) => p.id !== db.place);
  if (!next) throw new Error('letzte Gruppe');
  await switchPlace(next.id, (p) => {
    p.list = p.list.filter((x) => x.id !== db.place);
    p.trash.push(db.place);
  });
}
/** Name einer Gruppe, die nur auf diesem Gerät ist */
export const renamePlace = (name: string) => editPlaces((p) => { p.list = p.list.map((x) => (x.id === db.place ? { ...x, name, tag: undefined } : x)); });

/** Entfernt die Daten gelöschter Gruppen. Hat ein anderes Fenster sie noch offen, klappt es erst, wenn es zu ist. */
function emptyTrash({ list, trash }: Places) {
  for (const id of trash) {
    if (list.some((p) => p.id === id)) continue;
    const done = () => void editPlaces((p) => { p.trash = p.trash.filter((x) => x !== id); }).catch(() => undefined);
    if (id !== MAIN) indexedDB.deleteDatabase(fileOf(id)).onsuccess = done;
    // In der ersten Datenbank steht auch die Liste der Gruppen, darum nur leeren
    else editPlaces((p, tx) => {
      TABLES.forEach((t) => tx.objectStore(t).clear());
      tx.objectStore('kv').clear(); // `places` schreibt editPlaces gleich danach wieder
      p.trash = p.trash.filter((x) => x !== id);
    }).catch(() => undefined);
  }
}

export async function load() {
  try {
    idb = await openPlace(MAIN);
    const places = placesOf((await readAll<{ id: string; value: Places }>('kv')).find((x) => x.id === 'places'));
    db.places = places.list;
    db.place = places.active;
    if (db.place !== MAIN) {
      idb.close();
      idb = undefined; // Lässt sich die Gruppe nicht öffnen, darf nichts in die erste geschrieben werden
      idb = await openPlace(db.place);
    }
    const [m, p, t, plans, trainings, kv] = await Promise.all([readAll<Match | Row>('matches'), readAll<Profile>('profiles'), readAll<Tournament>('tours'), readAll<Plan>('plans'), readAll<Training>('trainings'), readAll<{ id: string; value: unknown }>('kv')]);
    db.matches = m.map(open).sort((a, b) => a.at - b.at);
    db.profiles = p;
    db.tours = t.sort((a, b) => a.at - b.at);
    db.plans = plans;
    db.trainings = trainings;
    const one = <T,>(id: string) => kv.find((x) => x.id === id)?.value as T | undefined;
    db.settings = withDefaults(one<Settings>('settings'));
    db.group = one<Group>('group');
    db.test = one<Match>('test');
    db.since = one<number>('since');
    setDevice(one<Device>('device') ?? db.device);
    db.refreshToken = one<string>('refreshToken');
    kv.filter((x) => x.id.startsWith('out:')).forEach((x) => pending.set(x.id, x.value as Pending));
    void navigator.storage?.persist?.().catch(() => undefined);
    notePlace();
    emptyTrash(places);
  } catch {
    db.persistent = false;
  }
  db.ready = true;
  changed();
  prepare();
}

/** Noch nicht hochgeladene Änderungen. Bleibt leer, solange das Gerät in keiner Gruppe ist. */
export const pending = new Map<string, Pending>();
const keyOf = (table: Table, id: string) => `out:${table}/${id}`;
const lists = db as unknown as Record<Table, Stamped[]>;

type Change = { table: Table; id: string; item?: Item };
/** Ändert Daten und merkt sie in derselben Transaktion fürs Hochladen vor, damit ein Absturz nichts verliert. */
function apply(changes: Change[], track: (c: Change) => Pending | undefined) {
  if (!changes.length) return;
  for (const t of TABLES) {
    const own = changes.filter((c) => c.table === t);
    if (!own.length) continue;
    const map = new Map(lists[t].map((x) => [x.id, x]));
    own.forEach((c) => (c.item ? map.set(c.id, c.item) : map.delete(c.id)));
    lists[t] = [...map.values()];
  }
  // Auch ohne Speicherzugriff vormerken, dann läuft der Abgleich wenigstens bis zum Schließen
  const marks = changes.map((c) => {
    const key = keyOf(c.table, c.id);
    const value = track(c);
    const had = value ? !!pending.set(key, value) : pending.delete(key);
    return { key, value, had };
  });
  write([...TABLES, 'kv'], (store) => {
    for (const c of changes) {
      if (c.item) store(c.table).put(c.item);
      else store(c.table).delete(c.id);
    }
    for (const { key, value, had } of marks) {
      if (value) store('kv').put({ id: key, value });
      else if (had) store('kv').delete(key);
    }
  });
  if (changes.some((c) => c.table === 'matches' && c.item)) prepare();
  changed();
}

/** Eigene Änderung: Zeitstempel setzen, immer später als der bisherige, auch wenn die Uhr falsch geht. */
function change(changes: Change[]) {
  const stamped = changes.map((c) => {
    const mod = Math.max(Date.now(), (lists[c.table].find((x) => x.id === c.id)?.mod ?? 0) + 1);
    return { mod, c: c.item ? { ...c, item: Object.assign(c.item, { mod }) } : c };
  });
  const mods = new Map(stamped.map((x) => [x.c, x.mod]));
  apply(stamped.map((x) => x.c), (c) => (db.group ? { table: c.table, id: c.id, mod: mods.get(c)!, gone: !c.item } : undefined));
}

export const save = <T extends Table>(table: T, item: Data[T][number]) => change([{ table, id: item.id, item }]);
export const remove = (table: Table, id: string) => change([{ table, id }]);
/**
 * Das Testspiel liegt neben den Matches statt darunter. So kann es in keiner Statistik, Reihenfolge oder Gruppe auftauchen.
 * Es gibt immer nur eines.
 */
export const TEST = 'test';
export function setTest(m?: Match) {
  db.test = m;
  setKv('test', m);
  changed();
}
export const findMatch = (id: string) => (id === TEST ? db.test : db.matches.find((m) => m.id === id));
/** Zählen Matches von diesem Gerät ohne Prüfung? */
export const isMain = () => !db.group?.mains?.length || db.group.mains.includes(db.device.id);
function accepted(m: Match): Match {
  const { wait: _wait, ...rest } = m;
  return rest;
}
/** Entscheidet beim Spielen und Korrigieren, ob der Admin das Match erst prüfen muss. */
function judge(m: Match): Match {
  const old = findMatch(m.id);
  // Korrekturen auf einem Hauptgerät oder durch den Admin ändern nichts daran, ob es schon geprüft ist
  if (old?.done && (isMain() || isAdmin())) return m;
  if (!isMain()) return { ...m, wait: db.device.id };
  return m.wait ? accepted(m) : m;
}
/** Beendete Matches, die auf die Prüfung warten */
export const waiting = () => db.matches.filter((m) => m.done && m.wait);
/** Der Admin nimmt Matches anderer Geräte in die Wertung auf. */
export const accept = (list: Match[]) => change(list.map((m) => ({ table: 'matches', id: m.id, item: accepted(m) })));
/** Hat die Gruppe Hauptgeräte, von denen dieses Gerät gerade erst erfährt, warten auch Matches, die es vorher offline gespielt hat. */
export function holdBack() {
  if (isMain()) return;
  const mine = db.matches.filter((m) => !m.wait && pending.has(keyOf('matches', m.id)));
  if (mine.length) change(mine.map((m) => ({ table: 'matches', id: m.id, item: { ...m, wait: db.device.id } })));
}
let seen: { all: Match[]; list: Match[] } | undefined;
/** Alle Matches außer denen, die auf anderen Geräten noch auf die Prüfung warten */
export function shownMatches(): Match[] {
  if (seen?.all !== db.matches) {
    const list = db.matches.filter((m) => !m.wait || m.wait === db.device.id);
    seen = { all: db.matches, list: list.length === db.matches.length ? db.matches : list };
  }
  return seen.list;
}

export function saveMatch(m: Match) {
  if (m.id === TEST) return setTest(m);
  save('matches', judge(m));
  if (m.done && !m.tour && lastMatch()?.id === m.id) planNext(m);
}
/** Legt nach einem Match gleich die Reihenfolge fürs nächste fest, der schlechteste Stand beginnt. In „Neues Spiel“ muss man dann nur noch ändern, wer dabei ist. */
function planNext(m: Match) {
  const { winner } = resultOf(m);
  const { order, score } = endOf(m);
  const players = orderByScore(m.cfg, order, { score, winner });
  const ties = sameRest(m.cfg, players, { score, winner });
  set({ setup: { ...db.settings.setup, players, after: m.id, ties: ties.length ? ties : undefined } });
}
export const removeMatch = (m: Match) => (m.id === TEST ? setTest() : remove('matches', m.id));
export const removeMatches = () => change(db.matches.map(({ id }) => ({ table: 'matches', id })));
/** Speichert ein geändertes Turnier. `moves` = neue Spielnummern für seine Matches und Termine, siehe `reshape` in engine/draw.ts */
export function saveTour(t: Tournament, moves = new Map<string, string>()) {
  const fixtures = db.plans.filter((p): p is Fixture => 'game' in p && p.tour === t.id && moves.has(p.game));
  change([
    { table: 'tours', id: t.id, item: t },
    ...db.matches.filter((m) => m.tour?.id === t.id && moves.has(m.tour.game)).map((m) => ({ table: 'matches' as const, id: m.id, item: { ...m, tour: { id: t.id, game: moves.get(m.tour!.game)! } } })),
    // Die Kennung enthält die Spielnummer. Erst alle weg, dann neu, sonst überschreiben sie sich gegenseitig.
    ...fixtures.map((p) => ({ table: 'plans' as const, id: p.id })),
    ...fixtures.map((p) => { const game = moves.get(p.game)!; const id = `${t.id}-${game}`; return { table: 'plans' as const, id, item: { ...p, id, game } }; }),
  ]);
}
export const removeTour = (id: string) =>
  change([{ table: 'tours', id }, ...db.plans.filter((p) => 'tour' in p && p.tour === id).map((p) => ({ table: 'plans' as const, id: p.id }))]);
/** Nach dem Zusammenführen von Profilen kann es mehrere Einträge für eine Person geben, dann bleibt einer. */
export function saveFree(player: string, days: string[]) {
  const [own, ...rest] = db.plans.filter((p) => 'days' in p && p.players[0] === player);
  change([
    { table: 'plans', id: own?.id ?? 'free-' + player, item: { id: own?.id ?? 'free-' + player, players: [player], days } },
    ...rest.map((p) => ({ table: 'plans' as const, id: p.id })),
  ]);
}

export interface Remote {
  table: Table;
  id: string;
  mod: number;
  /** Fehlt, wenn der Eintrag gelöscht wurde */
  item?: Item;
}
/** Übernimmt Änderungen anderer Geräte. Bei gleichzeitigen Änderungen gewinnt die spätere. */
export function receive(rows: Remote[]) {
  const known = {} as Record<Table, Map<string, Stamped>>;
  TABLES.forEach((t) => (known[t] = new Map(lists[t].map((x) => [x.id, x]))));
  const take: Remote[] = [];
  const same: string[] = [];
  for (const r of rows) {
    const key = keyOf(r.table, r.id);
    const mine = pending.get(key);
    const local = known[r.table].get(r.id);
    if (mine && mine.mod > r.mod) continue;
    if (mine?.mod === r.mod) same.push(key);
    else if (r.item ? !local || (local.mod ?? 0) !== r.mod : local) take.push(r);
    else if (mine) same.push(key);
  }
  settle(same);
  apply(take, () => undefined);
  followMerges();
}

/** Streicht erledigte Einträge aus der Warteschlange. */
export function settle(keys: string[]) {
  const done = keys.filter((k) => pending.delete(k));
  if (done.length) write(['kv'], (store) => done.forEach((k) => store('kv').delete(k)));
}

const setKv = (id: string, value: unknown) =>
  write(['kv'], (store) => (value === undefined ? store('kv').delete(id) : store('kv').put({ id, value })));
export function setGroup(group: Group) {
  db.group = group;
  setKv('group', group);
  notePlace();
}
export function setDevice(patch: Partial<Device>) {
  db.device = { ...db.device, ...patch };
  setKv('device', db.device);
}
/** Nur für Gruppen ohne Abgleich, sonst gilt `group.since` (`cutStats` in sync.ts). */
export function setSince(since?: number) {
  db.since = since;
  setKv('since', since);
}
export function setRefreshToken(token: string | undefined) {
  db.refreshToken = token;
  setKv('refreshToken', token);
}

/** Tritt einer Gruppe bei: Alles Vorhandene wird zum Hochladen vorgemerkt. */
export function enterGroup(group: Group) {
  settle([...pending.keys()]);
  const mine = activeProfiles();
  if (!ownProfile() && mine.length === 1) setDevice({ own: mine[0].id });
  db.group = group;
  TABLES.forEach((table) => lists[table].forEach(({ id, mod = 0 }) => pending.set(keyOf(table, id), { table, id, mod })));
  write(['kv'], (store) => {
    store('kv').put({ id: 'group', value: group });
    pending.forEach((value, id) => store('kv').put({ id, value }));
  });
  notePlace();
  changed();
}
/** Verlässt die Gruppe. Die Daten bleiben auf dem Gerät. */
export function leaveGroup() {
  settle([...pending.keys()]);
  setSince(db.group?.since);
  db.group = undefined;
  setKv('group', undefined);
  notePlace();
  changed();
}

export function set(patch: Partial<Settings>) {
  db.settings = { ...db.settings, ...patch };
  setKv('settings', db.settings);
  changed();
}

/** Gleichnamige aktive Profile, entstehen wenn mehrere Geräte einer Gruppe beitreten. Das älteste steht vorn. */
export function doubles(): Profile[][] {
  const by = new Map<string, Profile[]>();
  activeProfiles().forEach((p) => {
    const k = p.name.trim().toLowerCase();
    by.set(k, [...(by.get(k) ?? []), p]);
  });
  return [...by.values()].filter((l) => l.length > 1).map((l) => l.sort((a, b) => (a.id < b.id ? -1 : 1)));
}
const together = (x: { players: string[] }, a: string, b: string) => x.players.includes(a) && x.players.includes(b);
/** Zwei Profile, die gegeneinander gespielt haben, sind nicht dieselbe Person. */
export const canMerge = ([keep, ...rest]: Profile[]) =>
  rest.every((p, i) => [keep, ...rest.slice(0, i)].every((q) => ![...db.matches, ...db.tours].some((x) => together(x, p.id, q.id))));
export function mergeProfiles([keep, ...rest]: Profile[]) {
  change(rest.map((p) => ({ table: 'profiles' as const, id: p.id, item: { ...p, gone: true, into: keep.id } })));
  followMerges();
}
/** Schreibt Matches und Turniere auf das verbliebene Profil um, auch solche, die später von anderen Geräten kommen. */
function followMerges() {
  const merged = db.profiles.filter((p) => p.into);
  if (!merged.length) return;
  const target = (id: string, depth = 0): string => {
    const next = db.profiles.find((p) => p.id === id)?.into;
    return next && depth < 20 ? target(next, depth + 1) : id;
  };
  const to = new Map(merged.map((p) => [p.id, target(p.id)]));
  // Spieler-IDs sind eindeutig und stehen auch als Schlüssel in den Daten, darum über den Text ersetzen
  const rewrite = <T extends { players: string[] }>(x: T): T | undefined => {
    const quit = (x as { quit?: string }).quit; // steht nicht unter den Spielern
    const old = [...x.players, ...(quit ? [quit] : [])].filter((id) => to.has(id) && to.get(id) !== id && !together(x, id, to.get(id)!));
    if (!old.length || new Set(x.players.map((id) => to.get(id) ?? id)).size < x.players.length) return undefined;
    return JSON.parse(old.reduce((s, id) => s.split(`"${id}"`).join(`"${to.get(id)}"`), JSON.stringify(x))) as T;
  };
  const list = (table: 'matches' | 'tours' | 'plans' | 'trainings') =>
    (db[table] as (Match | Tournament | Plan | Training)[]).map((x) => rewrite(x)).filter((x) => !!x).map((item) => ({ table, id: item.id, item }));
  const changes = [...list('matches'), ...list('tours'), ...list('plans'), ...list('trainings')];
  if (changes.length) change(changes);
  const { setup } = db.settings;
  if (setup.players.some((id) => to.has(id))) set({ setup: { ...setup, players: [...new Set(setup.players.map((id) => to.get(id) ?? id))], ties: setup.ties?.map((g) => g.map((id) => to.get(id) ?? id)) } });
}

const views = new Map<Match, MatchView>();
const KEEP = 4;
/** Match-Objekte werden nie verändert, nur ersetzt. Der ganze Verlauf braucht viel Speicher, darum bleiben nur die zuletzt gebrauchten. */
export function viewOf(m: Match): MatchView {
  const v = views.get(m) ?? replay(m);
  views.delete(m);
  views.set(m, v);
  if (views.size > KEEP) views.delete(views.keys().next().value!);
  return v;
}

/** Endstand des letzten Legs, für Matches-Liste und Reihenfolge */
type Ended = Partial<Result> & Pick<Sum, 'order' | 'score' | 'gang'>;
const results = new WeakMap<Match, Ended>();
function resultOf(m: Match, view = viewOf): Ended {
  let r = results.get(m);
  if (!r) {
    const v = view(m);
    results.set(m, (r = { winner: v.winner, legs: v.legWins, order: v.leg.clean.order, score: v.leg.score, gang: gangsIn(v) }));
    if (m.done) prepareStats(m, () => v); // gleich mit, sonst wird der Verlauf für jeden Spieler neu durchgerechnet
  }
  return r;
}
/** Beendete Matches, die gepackt und mit ihrer Statistik gespeichert sind */
const stored = new WeakSet<Match>();
function open(row: Match | Row): Match {
  const m = fromRow(row);
  // Nach einem Update wird neu gerechnet, die neue Version könnte anders zählen
  if ('sum' in row && row.sum.app === version) {
    results.set(m, { winner: row.sum.winner, legs: row.sum.legs, order: row.sum.order, score: row.sum.score, gang: row.sum.gang });
    loadStats(m, row.sum.stats);
    stored.add(m);
  }
  return m;
}
/** Speichert die gepackte Fassung, aber nur anstelle von genau demselben Inhalt. Ein anderes Fenster könnte das Match geändert oder gelöscht haben. */
const storePacked = (rows: Row[]) =>
  write(['matches'], (store) => rows.forEach((row) => {
    const r = store('matches').get(row.id);
    r.onsuccess = () => {
      if (r.result && same(fromRow(r.result as Match | Row), fromRow(row))) store('matches').put(row);
    };
  }));

let restUntil = 0;
/** Wer gerade tippt, soll vom Packen nichts merken. */
export const postpone = () => { restUntil = performance.now() + 1000; };
let preparing = false;
/**
 * Packt beendete Matches, rechnet ihre Statistik aus und speichert beides, in kurzen Schritten mit Pausen.
 * Danach sind Start und Statistik auch mit vielen Matches schnell und brauchen wenig Speicher.
 */
function prepare() {
  if (preparing) return;
  preparing = true;
  const shown = gang();
  const step = () => {
    const now = performance.now();
    if (now < restUntil) {
      setTimeout(step, restUntil - now);
      return;
    }
    const rows: Row[] = [];
    let at = 0;
    for (; at < db.matches.length; at++) {
      const m = db.matches[at];
      if (!m.done || stored.has(m)) continue;
      let v: MatchView | undefined;
      const view = () => (v = v ?? replay(m)); // ohne viewOf, das soll sich das laufende Spiel merken
      const { winner, legs = {}, order, score, gang } = resultOf(m, view);
      prepareStats(m, view);
      const small = (db.matches[at] = pack(m)); // gleicher Inhalt, darum ohne changed()
      results.set(small, { winner, legs, order, score, gang });
      keepStats(m, small);
      stored.add(small);
      rows.push(toRow(small, { app: version, winner, legs, order, score, gang, stats: saveStats(small) }));
      if (performance.now() > now + 8) break; // ein Bild dauert 16 ms, so bleibt alles flüssig
    }
    if (rows.length) storePacked(rows);
    preparing = at < db.matches.length;
    if (!preparing) rated = seen = played = undefined; // hält sonst die ungepackten Matches im Speicher
    if (preparing) setTimeout(step, 30);
    else if (gang() !== shown) changed(); // das Menü zeigt sonst noch den alten Namen
  };
  setTimeout(step, 1000);
}

/** Alle TRIPLE 1 und TRIPLE 5 GANGs eines Matches der Reihe nach, meistens keine */
const gangsIn = (v: MatchView) =>
  v.legs.map((l) => l.turns.map(({ darts: [a, b, c] }) => (c && [a, b, c].every((d) => !d.x && d.m === 3 && d.s === a.s) && (a.s === 1 || a.s === 5) ? a.s : '')).join('')).join('') || undefined;
/**
 * Heißt die Runde TRIPLE 1 oder TRIPLE 5 GANG? Es gewinnt, was sie öfter geworfen hat, bei Gleichstand der letzte Wurf.
 * Nimmt nur schon ausgewertete Matches, das Menü soll nie rechnen müssen. Den Rest holt `prepare` nach.
 */
export function gang(): '1' | '5' {
  let ones = 0;
  let fives = 0;
  let last: { done: number; n: string } | undefined;
  for (const m of db.matches) {
    const thrown = isRated(m) && results.get(m)?.gang;
    if (!thrown) continue;
    for (const n of thrown) if (n === '5') fives++; else ones++;
    if (!last || m.done! >= last.done) last = { done: m.done!, n: thrown[thrown.length - 1] };
  }
  return fives > ones || (fives === ones && last?.n === '5') ? '5' : '1';
}

export const winnerOf = (m: Match) => resultOf(m).winner;
/** Reihenfolge und Stand im letzten Leg eines beendeten Matches */
export const endOf = (m: Match): Pick<Sum, 'order' | 'score'> => resultOf(m);

/** Beispielspieler für die Vorschau der Größen, stehen in keiner Liste */
export const samples: Profile[] = [];
/** Freigehaltene Plätze eines Turniers, das gerade erst angelegt oder bearbeitet wird */
export const spots = new Map<string, string>();
const spotName = (id: string) => db.tours.find((t) => t.open?.[id])?.open![id] ?? spots.get(id);
export const profile = (id: string): Profile =>
  db.profiles.find((p) => p.id === id) ?? samples.find((p) => p.id === id) ?? { id, name: spotName(id) ?? 'Unbekannt', icon: 'target', color: '#8a8275' };
export const activeProfiles = () => db.profiles.filter((p) => !p.gone);

let played: { all: Match[]; by: Map<string, number> } | undefined;
/** Beendete Matches eines Profils */
export function gamesOf(id: string): number {
  if (played?.all !== db.matches) {
    const by = new Map<string, number>();
    for (const m of db.matches) if (m.done && !m.wait) for (const p of m.players) by.set(p, (by.get(p) ?? 0) + 1);
    played = { all: db.matches, by };
  }
  return played.by.get(id) ?? 0;
}
/** Aktive Profile, sortiert wie in den Spielerprofilen eingestellt. Die Kennung beginnt mit dem Zeitpunkt der Erstellung. */
export function sortedProfiles(): Profile[] {
  const { sort } = db.settings;
  const list = activeProfiles().sort((a, b) => (a.id < b.id ? -1 : 1));
  if (sort === 'name') return list.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return sort === 'games' ? list.sort((a, b) => gamesOf(b.id) - gamesOf(a.id)) : list;
}

// Was zur Statistik zählt. Statistik, Vergleich, Rekorde, Titel und Meilensteine fragen nur hier nach.
/** Ältere Matches zählen nicht. In einer Online-Gruppe gilt das für alle Geräte. */
export const statsFrom = () => (db.group ? db.group.since : db.since);
export const isRated = (m: Match) => !!m.done && !m.wait && m.at >= (statsFrom() ?? 0);
let rated: { all: Match[]; from?: number; list: Match[] } | undefined;
/** Alle beendeten Matches, die zählen. Dieselbe Liste, solange sich nichts ändert. */
export function ratedMatches(): Match[] {
  const from = statsFrom();
  if (!rated || rated.all !== db.matches || rated.from !== from) rated = { all: db.matches, from, list: db.matches.filter(isRated) };
  return rated.list;
}
let guests: { all: Profile[]; ids: Set<string> } | undefined;
/** Zählt dieser Spieler zur Statistik? Seine Gegner zählen auch dann, wenn er es nicht tut. */
export function counts(id: string): boolean {
  if (guests?.all !== db.profiles) guests = { all: db.profiles, ids: new Set(db.profiles.filter((p) => p.guest).map((p) => p.id)) };
  return !guests.ids.has(id);
}
export const ratedProfiles = () => activeProfiles().filter((p) => !p.guest);
/** Nach so langer Pause entscheidet das Bull über die Reihenfolge, nicht mehr das letzte Match. */
const BREAK = 12 * 3600_000;
export const longBreak = () => shownMatches().length > 0 && Date.now() - Math.max(...shownMatches().map((m) => m.last ?? m.done ?? m.at)) > BREAK;
/** Darf dieses Gerät alles? Ohne Gruppe immer, in einer Gruppe nur im Admin-Mode. */
export const isAdmin = () => !db.group || (!!db.group.admin && db.group.unlocked === db.group.admin.hash);
/** Das Profil dieses Geräts, auch nachdem es mit einem anderen zusammengeführt wurde. */
export function ownProfile(): Profile | undefined {
  let p = db.profiles.find((x) => x.id === db.device.own);
  for (let i = 0; p?.into && i < 20; i++) p = db.profiles.find((x) => x.id === p!.into);
  return p?.gone ? undefined : p;
}
export const lastMatch = () => shownMatches().filter((m) => m.done && !m.tour).sort((a, b) => b.done! - a.done!)[0];

/** Ein Ergebnis gilt nur, solange die Paarung noch stimmt (z. B. nach einer Korrektur in einer früheren Runde). */
export const resultsFor = (t: Tournament): Lookup => {
  const own = db.matches.filter((x) => x.done && !x.wait && x.tour?.id === t.id);
  return (game, a, b) => {
    const pair = own.filter((x) => x.players.includes(a) && x.players.includes(b));
    // Ein Match kann noch die Spielnummer von vor einer neuen Auslosung haben. In der einfachen Liga ist es trotzdem eindeutig.
    const m = pair.find((x) => x.tour!.game === game) ?? (t.format === 'league' && !t.double && !game.startsWith('p-') ? pair.find((x) => !x.tour!.game.startsWith('p-')) : undefined);
    const r = m && resultOf(m);
    return r?.winner ? (r as Result) : undefined;
  };
};

/** Name einer Gruppe auf diesem Gerät, ohne Angabe der offenen */
export const nameOf = (p = db.places.find((x) => x.id === db.place)) => (p?.tag ? `[${p.tag}] ` : '') + (p?.name ?? '') || (p?.code ? 'Online-Gruppe' : 'Bisherige Gruppe');
/** Enthält nur die offene Gruppe */
export const backup = () =>
  JSON.stringify({ app: 'triple1gang', v: 1, from: db.places.length ? nameOf() : undefined, matches: db.matches, profiles: db.profiles, tours: db.tours, plans: db.plans, trainings: db.trainings, settings: db.settings, since: statsFrom() });

type Backup = Partial<Data> & Pick<Data, 'matches' | 'profiles' | 'tours'> & { from?: string; since?: number };
/** Wirft bei unbrauchbarem Inhalt. */
export function readBackup(text: string): Backup {
  const d = JSON.parse(text) as Backup & { app?: string };
  if (d.app !== 'triple1gang' || !Array.isArray(d.matches) || !Array.isArray(d.profiles) || !Array.isArray(d.tours)) throw new Error('format');
  return d;
}
/** Führt eine Sicherung mit den Daten der offenen Gruppe zusammen. Wirft bei unbrauchbarem Inhalt. */
export function restore(d: Backup): number {
  // erst alles durchrechnen, damit eine kaputte Datei nichts überschreibt
  d.matches.forEach((m) => replay(m));
  change([
    ...d.profiles.map((item) => ({ table: 'profiles' as const, id: item.id, item })),
    ...d.tours.map((item) => ({ table: 'tours' as const, id: item.id, item })),
    ...(d.plans ?? []).map((item) => ({ table: 'plans' as const, id: item.id, item })),
    ...(d.trainings ?? []).map((item) => ({ table: 'trainings' as const, id: item.id, item })),
    // Auch eine Sicherung bringt nichts an der Prüfung vorbei in die Gruppe
    ...d.matches.map((m) => ({ table: 'matches' as const, id: m.id, item: isMain() || isAdmin() || m.wait || (findMatch(m.id) && !findMatch(m.id)!.wait) ? m : { ...m, wait: db.device.id } })),
  ]);
  if (d.since && !db.group) setSince(d.since); // in einer Gruppe entscheidet der Admin
  if (d.settings) set(withDefaults(d.settings));
  return d.matches.length;
}
