import type { Career, Title } from './awards';
import { MIN_CHECKS, MIN_MATCHES, ranking, type RecordDef } from './records';
import { average, type Stats } from './stats';

/**
 * Titel, die nur einer haben kann: der Beste aller Profile, bei Gleichstand alle Besten. Wer übertroffen wird, verliert den Titel.
 * Die Schlüssel stehen wie die aus TITLES in den Profilen und dürfen sich nicht ändern.
 */
interface CrownDef extends Pick<RecordDef, 'value' | 'kind'> {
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
  kingavg: { name: 'Punktemaschine', text: `Der beste Average, ab ${MIN_MATCHES} Matches`, kind: 'avg', value: (r) => (r.s.matches.of >= MIN_MATCHES && r.s.x01.darts ? average(r.s.x01) : undefined) },
  kingout: { name: 'Checkout King', text: `Die beste Check-out-Quote, ab ${MIN_CHECKS} Darts auf ein Finish`, kind: 'rate', value: (r) => (r.s.checkout.of >= MIN_CHECKS ? r.s.checkout.hit / r.s.checkout.of : undefined) },
  kinghigh: { name: 'Gipfelstürmer', text: 'Das höchste Finish, ab 100', kind: 'count', value: (r) => ((r.s.highestCheckout?.value ?? 0) >= 100 ? r.s.highestCheckout!.value : undefined) },
  kingwins: most('Boss der Gang', 'Die meisten Siege gegen andere', 10, (r) => r.duels.hit),
  kingplay: most('Dauergast', 'Die meisten Matches', 25, (r) => r.s.matches.of),
  kingdarts: most('Wurfmaschine', 'Die meisten geworfenen Darts', 1000, (r) => r.s.darts),
  kingsnack: most('Snack King', 'Die meisten Chips, Flips und Zwiebelringe', 25, (r) => snacks(r.s)),
  kingzero: most('King of Nix', 'Die meisten taktischen Nullen', 25, (r) => r.s.tactical),
};

/** Wer welche Krone trägt, `careers` sind alle Profile, die mitzählen. */
export function crowns(careers: Record<string, Career>): Record<string, { holders: string[]; value?: number }> {
  return Object.fromEntries(Object.entries(CROWNS).map(([id, def]) => {
    const rank = ranking({ ...def, label: def.name }, careers);
    return [id, { holders: rank.filter((r) => r.value === rank[0].value).map((r) => r.p), value: rank[0]?.value }];
  }));
}

/** Die Kronen aus Sicht eines Spielers, in derselben Form wie die übrigen Titel. */
export const crownTitles = (held: ReturnType<typeof crowns>, p: string, show: (kind: RecordDef['kind'], n: number) => string): Title[] =>
  Object.entries(CROWNS).map(([id, { name, text, kind }]) => {
    const { holders, value } = held[id];
    const done = holders.includes(p);
    return { id, name, text, goal: 1, have: +done, done, kind: 'crown', holders, best: value === undefined ? undefined : show(kind, value) };
  });
