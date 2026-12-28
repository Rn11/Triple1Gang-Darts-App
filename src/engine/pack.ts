import { ALL_TARGETS, type Dart } from './board';
import { isDart, type Leg, type Match, type Turn } from './types';

/**
 * Beendete Matches liegen als kurzer Text im Speicher statt als Tausende kleiner Objekte.
 * Eine gewöhnliche Aufnahme wird zu „0Abc“: Platz des Spielers in der Reihenfolge, dann ein Zeichen je Dart.
 * Alles andere (Spezialwürfe, DartPG) bleibt, wie es ist.
 */
const DARTS: Dart[] = [{ s: 0, m: 1 }, ...ALL_TARGETS];
const FIRST = 48; // ab „0“
const codes: string[] = [];
DARTS.forEach((d, i) => (codes[d.s * 4 + d.m] = String.fromCharCode(FIRST + i)));
/** Zählt die Einträge, damit unbekannte Zusätze aus neueren Versionen nicht verloren gehen. */
const size = (o: object) => {
  let n = 0;
  for (const _ in o) n++;
  return n;
};

const packTurn = (order: string[]) => (t: Turn): Turn | string => {
  const at = order.indexOf(t.p);
  if (at < 0 || at > 9 || size(t) !== 2) return t;
  let text = String(at);
  for (const a of t.a) {
    const code = isDart(a) && a.m < 4 && size(a) === 2 && codes[a.s * 4 + a.m];
    if (!code) return t;
    text += code;
  }
  return text;
};
const unpack = (text: string): Leg[] => {
  const legs = JSON.parse(text) as (Omit<Leg, 'turns'> & { turns: (Turn | string)[] })[];
  for (const l of legs) l.turns = l.turns.map((t) => {
    if (typeof t !== 'string') return t;
    const a: Dart[] = [];
    for (let i = 1; i < t.length; i++) a.push(DARTS[t.charCodeAt(i) - FIRST]);
    return { p: l.order[Number(t[0])], a };
  });
  return legs as Leg[];
};

/** Gleiche Einstellungen und Spielerlisten teilen sich ein Objekt, sie werden nie verändert. */
const shared = new Map<string, unknown>();
function share<T>(x: T): T {
  const key = JSON.stringify(x);
  if (!shared.has(key)) shared.set(key, x);
  return shared.get(key) as T;
}

const TEXT = Symbol('legs');
export const packed = (m: Match) => TEXT in m;
/** Ein Zugriff für alle, damit nicht jedes Match seinen eigenen mitbringt */
const legs: PropertyDescriptor & ThisType<{ [TEXT]: string }> = {
  enumerable: true,
  configurable: true,
  get() {
    return unpack(this[TEXT]);
  },
};

/** Gibt beendete Matches so zurück, dass jeder Zugriff auf `legs` sie frisch auspackt. Kopieren und Speichern gehen wie gewohnt. */
export function pack(m: Match): Match {
  if (!m.done || packed(m)) return m;
  const text = JSON.stringify(m.legs.map((l) => Object.assign({}, l, { turns: l.turns.map(packTurn(l.order)) })));
  const small: Partial<Match> = {};
  for (const k in m) if (k !== 'legs') small[k as 'id'] = m[k as 'id'];
  small.players = share(m.players);
  small.cfg = share(m.cfg);
  Object.defineProperty(small, TEXT, { value: text });
  return Object.defineProperty(small, 'legs', legs) as Match;
}
