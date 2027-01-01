import type { Career, Title } from './awards';
import { BEST_AVERAGE, BEST_CHECKOUT, LEAST_SPREAD, needed, ranking, type RecordDef } from './records';
import type { Stats } from './stats';

/**
 * Titel, die nur einer haben kann: der Beste aller Profile, bei Gleichstand alle Besten. Wer übertroffen wird, verliert den Titel.
 * Die Schlüssel stehen wie die aus TITLES in den Profilen und dürfen sich nicht ändern.
 */
interface CrownDef extends Pick<RecordDef, 'value' | 'kind' | 'min'> {
  name: string;
  text: string;
}
/** Zählt erst ab `min`, damit der Titel nicht gleich im ersten Match vergeben ist. */
const most = (name: string, text: string, min: number, n: (r: Career) => number): CrownDef =>
  ({ name, text: `${text}, ab ${min}`, kind: 'count', value: (r) => (n(r) >= min ? n(r) : undefined) });
const snacks = (s: Stats) => Object.keys(s.named).reduce((n, k) => (/^(?!Leere).*(Chips|Flips|Zwiebelringe)/.test(k) ? n + s.named[k] : n), 0);

export const CROWNS: Record<string, CrownDef> = {
  king1: most('Triple 1 King', 'Die meisten T1', 50, (r) => r.s.fields[1]?.[2] ?? 0),
  king5: most('Triple 5 King', 'Die meisten T5', 50, (r) => r.s.fields[5]?.[2] ?? 0),
  king20: most('Triple 20 King', 'Die meisten T20', 50, (r) => r.s.fields[20]?.[2] ?? 0),
  kingbull: most('Bull King', 'Die meisten Bullseyes', 25, (r) => r.s.fields[25]?.[1] ?? 0),
  king180: most('King of 180', 'Die meisten 180er', 3, (r) => r.s.over[180]),
  fast301: { name: 'Blitz 301', text: 'Das schnellste 301-Leg', kind: 'darts', value: (r) => r.s.short301?.value },
  fast501: { name: 'Blitz 501', text: 'Das schnellste 501-Leg', kind: 'darts', value: (r) => r.s.short501?.value },
  kingavg: { ...BEST_AVERAGE, name: 'Punktemaschine', text: 'Der beste Average' },
  kingout: { ...BEST_CHECKOUT, name: 'Checkout King', text: 'Die beste Check-out-Quote' },
  kingaim: { ...LEAST_SPREAD, name: 'Laserpointer', text: 'Die kleinste Streuung beim Punkten' },
  kingpoints: most('Punktekönig', 'Die meisten geworfenen Punkte', 10000, (r) => r.s.thrown),
  kingbust: most('Überflieger', 'Die meisten überworfenen Punkte', 500, (r) => r.s.bustPoints),
  kinghigh: { name: 'Gipfelstürmer', text: 'Das höchste Finish, ab 100', kind: 'count', value: (r) => ((r.s.highestCheckout?.value ?? 0) >= 100 ? r.s.highestCheckout!.value : undefined) },
  kingwins: most('Boss der Gang', 'Die meisten Siege gegen andere', 10, (r) => r.duels.hit),
  kingplay: most('Dauergast', 'Die meisten Matches', 25, (r) => r.s.matches.of),
  kingdarts: most('Wurfmaschine', 'Die meisten geworfenen Darts', 1000, (r) => r.s.darts),
  kingsnack: most('Snack King', 'Die meisten Chips, Flips und Zwiebelringe', 25, (r) => snacks(r.s)),
  kingzero: most('King of Nix', 'Die meisten taktischen Nullen', 25, (r) => r.s.tactical),
};

/** Wer welche Krone trägt, `careers` sind alle Profile, die mitzählen. */
export function crowns(careers: Record<string, Career>): Record<string, { holders: string[]; value?: number; need?: string }> {
  return Object.fromEntries(Object.entries(CROWNS).map(([id, def]) => {
    const rank = ranking(def, careers);
    return [id, { holders: rank.filter((r) => r.value === rank[0].value).map((r) => r.p), value: rank[0]?.value, ...(def.min ? { need: `ab ${needed(def.min, careers)} ${def.min.unit}` } : {}) }];
  }));
}

/** Die Kronen aus Sicht eines Spielers, in derselben Form wie die übrigen Titel. */
export const crownTitles = (held: ReturnType<typeof crowns>, p: string, show: (kind: RecordDef['kind'], n: number) => string): Title[] =>
  Object.entries(CROWNS).map(([id, { name, text, kind }]) => {
    const { holders, value, need } = held[id];
    const done = holders.includes(p);
    return { id, name, text: need ? `${text}, ${need}` : text, goal: 1, have: +done, done, kind: 'crown', holders, best: value === undefined ? undefined : show(kind, value) };
  });
