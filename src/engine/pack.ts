import { ALL_TARGETS, type Dart } from './board';
import { isDart, type Action, type Leg, type Match, type Turn } from './types';

/**
 * Beendete Matches liegen als kurzer Text im Speicher statt als Tausende kleiner Objekte.
 * Eine gewöhnliche Aufnahme wird zu „0Abc“: Platz des Spielers in der Reihenfolge, dann ein Zeichen je Dart.
 * Alles andere (Spezialwürfe, DartPG) bleibt, wie es ist.
 */
const DARTS: Dart[] = [{ s: 0, m: 1 }, ...ALL_TARGETS];
const FIRST = 48; // ab „0“
const code = (a: Action) => {
  if (!isDart(a) || Object.keys(a).length !== 2) return '';
  const i = DARTS.findIndex((d) => d.s === a.s && d.m === a.m);
  return i < 0 ? '' : String.fromCharCode(FIRST + i);
};

const packTurn = (order: string[]) => (t: Turn): Turn | string => {
  const at = order.indexOf(t.p);
  const darts = t.a.map(code);
  return at < 0 || at > 9 || Object.keys(t).length !== 2 || darts.includes('') ? t : at + darts.join('');
};
const unpackTurn = (order: string[]) => (t: Turn | string): Turn =>
  typeof t === 'string' ? { p: order[Number(t[0])], a: Array.from(t.slice(1), (c) => DARTS[c.charCodeAt(0) - FIRST]) } : t;

/** Gleiche Einstellungen und Spielerlisten teilen sich ein Objekt, sie werden nie verändert. */
const shared = new Map<string, unknown>();
function share<T>(x: T): T {
  const key = JSON.stringify(x);
  if (!shared.has(key)) shared.set(key, x);
  return shared.get(key) as T;
}

const TEXT = Symbol('legs');
/** Ein Zugriff für alle, damit nicht jedes Match seinen eigenen mitbringt */
const legs: PropertyDescriptor & ThisType<{ [TEXT]: string }> = {
  enumerable: true,
  configurable: true,
  get() {
    return (JSON.parse(this[TEXT]) as Leg[]).map((l) => ({ ...l, turns: l.turns.map(unpackTurn(l.order)) }));
  },
};

/** Gibt beendete Matches so zurück, dass jeder Zugriff auf `legs` sie frisch auspackt. Kopieren und Speichern gehen wie gewohnt. */
export function pack(m: Match): Match {
  if (!m.done || TEXT in m) return m;
  const { legs: plain, ...rest } = m;
  const text = JSON.stringify(plain.map((l) => ({ ...l, turns: l.turns.map(packTurn(l.order)) })));
  const small = { ...rest, players: share(m.players), cfg: share(m.cfg) };
  Object.defineProperty(small, TEXT, { value: text });
  return Object.defineProperty(small, 'legs', legs) as Match;
}
