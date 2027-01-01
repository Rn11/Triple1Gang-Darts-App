import { BYE, buildTournament, type Game, type Lookup, type Tournament, type TournamentView } from './tournament';

// Turniere nachträglich ändern. Ein Ergebnis gehört zu Spiel und Paarung, darum gilt alles weiter, was nach der Änderung noch zusammenpasst.

/** Läuft zu diesem Spiel schon ein Match? */
type Running = (g: Game) => boolean;
const real = (g: Game) => !!g.a && !!g.b && g.a !== BYE && g.b !== BYE;
const begun = (g: Game, running: Running) => real(g) && (!!g.winner || running(g));

/** Wer im Turnier schon gespielt hat oder gerade spielt */
export const busy = (v: TournamentView, running: Running): Set<string> =>
  new Set(v.games.filter((g) => begun(g, running)).flatMap((g) => [g.a!, g.b!]));

const swissGames = (v: TournamentView, round?: number) => {
  const all = v.games.filter((g) => g.stage === 'round');
  const r = round ?? Math.max(0, ...all.map((g) => g.round));
  return all.filter((g) => g.round === r);
};

/**
 * Was sich noch tauschen oder neu auslosen lässt: im K.-o. die Startplätze aller, die noch nicht gespielt haben,
 * im Schweizer System die offenen Spiele der laufenden Runde, in der Liga der Spielplan.
 */
export function movable(t: Tournament, v: TournamentView, running: Running): { games: Game[]; players: string[] } {
  if (t.format === 'league') {
    const games = v.games.filter((g) => g.stage === 'round');
    return games.some((g) => !begun(g, running)) ? { games, players: t.players } : { games: [], players: [] };
  }
  let games: Game[];
  let players: string[];
  if (t.format === 'ko') {
    const taken = busy(v, running);
    players = t.players.filter((p) => !taken.has(p));
    games = v.games.filter((g) => g.stage === 'winners' && g.round === 1 && [g.a, g.b].some((p) => p && players.includes(p)));
  } else {
    games = swissGames(v).filter((g) => !begun(g, running));
    if (!games.some(real)) games = []; // nur noch das Freilos übrig
    players = games.flatMap((g) => [g.a!, g.b!]).filter((p) => p !== BYE);
  }
  return games.length > 1 ? { games, players } : { games: [], players: [] };
}

/** Paarungen einer Runde in der Reihenfolge ihrer Spielnummern. Lücken bleiben Lücken, daran hängen die Ergebnisse. */
function pairsOf(v: TournamentView, round: number): [string, string][] {
  const list: [string, string][] = [];
  for (const g of swissGames(v, round)) list[Number(g.id.split('-')[1])] = [g.a!, g.b!];
  return Array.from(list, (p) => p ?? [BYE, BYE]);
}
const current = (v: TournamentView) => swissGames(v)[0]?.round ?? 1;

/** Tauscht zwei Spieler aus `movable`. */
export function swapPlayers(t: Tournament, v: TournamentView, a: string, b: string): Tournament {
  const other = (p: string) => (p === a ? b : p === b ? a : p);
  if (t.format !== 'swiss') return { ...t, players: t.players.map(other) };
  const r = current(v);
  return { ...t, draw: { ...t.draw, [r]: pairsOf(v, r).map(([x, y]): [string, string] => [other(x), other(y)]) } };
}

function shuffled<T>(list: T[], rnd: () => number): T[] {
  const l = [...list];
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}

/** Lost alles neu aus, was noch nicht gespielt ist. In der Liga danach `reshape` aufrufen, dort bekommen die Spiele neue Nummern. */
export function redraw(t: Tournament, v: TournamentView, running: Running, rnd = Math.random): Tournament {
  const { games, players } = movable(t, v, running);
  if (!players.length) return t;
  if (t.format !== 'swiss') {
    const mixed = shuffled(players, rnd);
    return { ...t, players: t.players.map((p) => (players.includes(p) ? mixed.shift()! : p)) };
  }
  const r = current(v);
  const before = v.games.filter((g) => g.stage === 'round' && g.round < r);
  const met = (a: string, b: string) => before.some((g) => (g.a === a && g.b === b) || (g.a === b && g.b === a));
  let best: [string, string][] = [];
  let least = Infinity;
  // Zufällig, aber möglichst ohne Wiederholungen und ohne zweites Freilos
  for (let i = 0; i < 80 && least; i++) {
    const mixed = shuffled(players, rnd);
    const pairs: [string, string][] = [];
    while (mixed.length) pairs.push([mixed.shift()!, mixed.shift() ?? BYE]);
    const cost = pairs.filter(([a, b]) => met(a, b)).length; // zählt auch ein zweites Freilos
    if (cost < least) [best, least] = [pairs, cost];
  }
  // Gespielte Partien behalten ihre Spielnummer
  const ids = games.map((g) => Number(g.id.split('-')[1]));
  const next = pairsOf(v, r);
  ids.forEach((id, i) => { next[id] = best[i]; });
  return { ...t, draw: { ...t.draw, [r]: next } };
}

/** Setzt einen Spieler an die Stelle eines anderen, z. B. wenn für einen freigehaltenen Platz jemand feststeht. Ein kampfloser Sieg bleibt. */
export function replacePlayer(t: Tournament, old: string, id: string): Tournament {
  const { [old]: _spot, ...open } = t.open ?? {};
  const { [old]: _h, ...handicaps } = t.cfg.handicaps;
  return JSON.parse(JSON.stringify({ ...t, open, cfg: { ...t.cfg, handicaps } }).split(`"${old}"`).join(`"${id}"`)) as Tournament;
}

/** Jede Begegnung der Liga mit ihren Spielnummern, bei Hin- und Rückrunde zwei */
function meetings(v: TournamentView): Map<string, string[]> {
  const by = new Map<string, string[]>();
  for (const g of v.games) {
    if (g.stage !== 'round' || !real(g)) continue;
    const key = [g.a!, g.b!].sort().join(' ');
    by.set(key, [...(by.get(key) ?? []), g.id]);
  }
  return by;
}

/**
 * Prüft eine Änderung an Teilnehmern, System oder Spielplan und rettet, was geht.
 * `moves`: neue Spielnummern (Liga), auch für Matches und Termine. `lost`: gespielte Ergebnisse, die nicht mehr passen.
 */
export function reshape(t: Tournament, next: Tournament, look: Lookup, running: Running): { tour: Tournament; moves: Map<string, string>; lost: number } {
  const v = buildTournament(t, look);
  const tour: Tournament = { ...next, draw: undefined };
  const moves = new Map<string, string>();
  if (next.format === 'swiss' && t.format === 'swiss') {
    // Begonnene Runden festhalten, sie ergäben sich sonst aus der neuen Tabelle anders
    const fixed: Record<number, [string, string][]> = next.players.length === t.players.length && next.players.every((p) => t.players.includes(p)) ? { ...next.draw } : {};
    for (const g of v.games) if (g.stage === 'round' && begun(g, running)) fixed[g.round] = pairsOf(v, g.round);
    if (Object.keys(fixed).length) tour.draw = fixed;
  }
  if (next.format === 'league' && t.format === 'league') {
    const now = meetings(buildTournament(tour, () => undefined));
    for (const [pair, ids] of meetings(v)) ids.forEach((id, i) => {
      const to = now.get(pair)?.[i];
      if (to) moves.set(id, to);
    });
    tour.walkovers = {};
    for (const [id, p] of Object.entries(next.walkovers)) {
      const to = id.startsWith('p-') ? id : moves.get(id);
      if (to) tour.walkovers[to] = p;
    }
  }
  const from = new Map([...moves].map(([a, b]) => [b, a]));
  const after = new Map(buildTournament(tour, (id, a, b) => look(from.get(id) ?? id, a, b)).games.map((g) => [g.id, g]));
  const lost = v.games.filter((g) => {
    if (!real(g) || !g.winner) return false;
    const n = after.get(moves.get(g.id) ?? g.id);
    return !n?.winner || ![n.a, n.b].includes(g.a) || ![n.a, n.b].includes(g.b);
  }).length;
  return { tour, moves: new Map([...moves].filter(([a, b]) => a !== b)), lost };
}
