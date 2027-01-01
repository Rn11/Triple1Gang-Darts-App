import type { Config } from './types';

export type Format = 'league' | 'ko' | 'swiss';
export const FORMAT_NAMES: Record<Format, string> = { league: 'Jeder gegen jeden', ko: 'K.-o.-System', swiss: 'Schweizer System' };

export interface Tournament {
  id: string;
  at: number;
  name: string;
  format: Format;
  /** Setzliste */
  players: string[];
  cfg: Config;
  /** Liga: Hin- und Rückrunde */
  double: boolean;
  /** K.-o.: Losers-Bracket */
  losers: boolean;
  /** Schweizer System: Rundenzahl */
  rounds: number;
  /** Liga / Schweizer: Playoffs mit den besten 2, 4 oder 8, 0 = keine */
  playoffs: number;
  /** Kampflos gewertete Spiele */
  walkovers: Record<string, string>;
  /** Spieltage der Turnierleitung als JJJJ-MM-TT, leer = jeder Tag ist möglich */
  days?: string[];
  /** Freigehaltene Plätze in `players`: Kennung und Name, bis ein Profil sie übernimmt */
  open?: Record<string, string>;
  /** Schweizer System: festgelegte Paarungen einer Runde, sonst ergeben sie sich aus der Tabelle. Siehe draw.ts */
  draw?: Record<number, [string, string][]>;
}

export interface Result {
  winner: string;
  /** Leg-Siege je Spieler */
  legs: Record<string, number>;
}

/** null = steht noch nicht fest, BYE = Freilos */
export const BYE = '-';
export type Slot = string | null;

export interface Game {
  id: string;
  stage: 'round' | 'winners' | 'losers' | 'final';
  round: number;
  title: string;
  a: Slot;
  b: Slot;
  winner?: string;
}

export interface Row {
  p: string;
  played: number;
  won: number;
  lost: number;
  diff: number;
  byes: number;
}

export interface TournamentView {
  games: Game[];
  table?: Row[];
  champion?: string;
}

export type Lookup = (game: string, a: string, b: string) => Result | undefined;

/** Setzplätze so, dass sich 1 und 2 erst im Finale treffen. */
function seeding(size: number): number[] {
  let s = [0];
  while (s.length < size) s = s.flatMap((x) => [x, s.length * 2 - 1 - x]);
  return s;
}

function knockout(players: Slot[], prefix: string, losers: boolean, look: Lookup): { games: Game[]; champion?: string } {
  let size = 2;
  while (size < players.length) size *= 2;
  const k = Math.log2(size);
  const games: Game[] = [];
  const play = (id: string, stage: Game['stage'], round: number, title: string, a: Slot, b: Slot) => {
    const g: Game = { id: prefix + id, stage, round, title, a, b };
    if (a === BYE) g.winner = b ?? undefined;
    else if (b === BYE) g.winner = a ?? undefined;
    else if (a && b) g.winner = look(g.id, a, b)?.winner;
    games.push(g);
    const loser: Slot = !g.winner ? null : a === BYE || b === BYE ? BYE : g.winner === a ? b : a;
    return { win: (g.winner ?? null) as Slot, lose: loser };
  };
  const name = (left: number, round: number) => ({ 1: 'Finale', 2: 'Halbfinale', 4: 'Viertelfinale', 8: 'Achtelfinale' })[left] ?? `Runde ${round}`;

  let field: Slot[] = seeding(size).map((i) => (i < players.length ? players[i] : BYE));
  const out: Slot[][] = [];
  for (let r = 1; r <= k; r++) {
    const next: Slot[] = [];
    out[r] = [];
    for (let i = 0; i < field.length; i += 2) {
      const n = field.length / 2;
      const title = losers ? (n === 1 ? 'Winners-Finale' : `Winners Runde ${r}`) : name(n, r);
      const x = play(`w${r}-${i / 2}`, 'winners', r, title, field[i], field[i + 1]);
      next.push(x.win);
      out[r].push(x.lose);
    }
    field = next;
  }
  if (!losers) return { games, champion: field[0] ?? undefined };

  let low = out[1];
  let lr = 0;
  const pairs = (list: Slot[]) => {
    lr++;
    const next: Slot[] = [];
    for (let i = 0; i < list.length; i += 2)
      next.push(play(`l${lr}-${i / 2}`, 'losers', lr, `Losers Runde ${lr}`, list[i], list[i + 1]).win);
    return next;
  };
  for (let r = 2; r <= k; r++) {
    low = pairs(low);
    // Reihenfolge drehen, damit sich Erstrundengegner nicht sofort wiedersehen
    const drop = [...out[r]].reverse();
    low = pairs(low.flatMap((p, i) => [p, drop[i]]));
  }
  const [wb] = field;
  const [lb] = low;
  const f1 = play('f1', 'final', 1, 'Grand Final', wb, lb);
  if (!f1.win || f1.win === wb) return { games, champion: f1.win ?? undefined };
  // Der Sieger des Winners-Brackets hat erst einmal verloren
  const f2 = play('f2', 'final', 2, 'Grand Final, Entscheidung', wb, lb);
  return { games, champion: f2.win ?? undefined };
}

function table(players: string[], games: Game[], look: Lookup): Row[] {
  const rows = new Map(players.map((p) => [p, { p, played: 0, won: 0, lost: 0, diff: 0, byes: 0 } as Row]));
  const direct = new Map<string, number>();
  for (const g of games) {
    if (!g.winner) continue;
    if (g.b === BYE) {
      const r = rows.get(g.a!)!;
      r.won++;
      r.byes++;
      continue;
    }
    const legs = look(g.id, g.a!, g.b!)?.legs ?? {};
    for (const [me, foe] of [[g.a!, g.b!], [g.b!, g.a!]]) {
      const r = rows.get(me)!;
      r.played++;
      if (g.winner === me) {
        r.won++;
        direct.set(me + foe, (direct.get(me + foe) ?? 0) + 1);
      } else r.lost++;
      r.diff += (legs[me] ?? 0) - (legs[foe] ?? 0);
    }
  }
  return [...rows.values()].sort(
    (a, b) =>
      b.won - a.won || b.diff - a.diff ||
      (direct.get(b.p + a.p) ?? 0) - (direct.get(a.p + b.p) ?? 0) ||
      players.indexOf(a.p) - players.indexOf(b.p),
  );
}

/** Paart nach Tabellenstand und vermeidet Wiederholungen, solange es geht. */
function swissPairs(order: string[], met: Set<string>): [string, string][] | undefined {
  if (!order.length) return [];
  const [a, ...rest] = order;
  for (const b of rest) {
    if (met.has(a + b)) continue;
    const more = swissPairs(rest.filter((x) => x !== b), met);
    if (more) return [[a, b], ...more];
  }
  return;
}

/** Baut den ganzen Turnierstand aus Setzliste und Ergebnissen neu auf. */
export function buildTournament(t: Tournament, results: Lookup): TournamentView {
  const look: Lookup = (id, a, b) => {
    const w = t.walkovers[id];
    return results(id, a, b) ?? (w === a || w === b ? { winner: w, legs: {} } : undefined);
  };
  if (t.format === 'ko') return knockout(t.players, '', t.losers, look);

  const games: Game[] = [];
  const add = (r: number, i: number, a: string, b: string) =>
    games.push({
      id: `r${r}-${i}`, stage: 'round', round: r, title: `Runde ${r}`, a, b,
      winner: b === BYE ? a : look(`r${r}-${i}`, a, b)?.winner,
    });

  if (t.format === 'league') {
    const ring = t.players.length % 2 ? [...t.players, BYE] : [...t.players];
    const n = ring.length;
    for (let r = 0; r < (n - 1) * (t.double ? 2 : 1); r++) {
      const rot = [ring[0], ...ring.slice(1).map((_, i) => ring[1 + ((i + r) % (n - 1))])];
      for (let i = 0, g = 0; i < n / 2; i++) {
        const pair = [rot[i], rot[n - 1 - i]];
        if (pair.includes(BYE)) continue;
        if (r % 2) pair.reverse();
        add(r + 1, g++, pair[0], pair[1]);
      }
    }
  } else {
    for (let r = 1; r <= t.rounds; r++) {
      const drawn = t.draw?.[r];
      if (drawn) {
        drawn.forEach(([a, b], i) => { if (t.players.includes(a) && (b === BYE || t.players.includes(b))) add(r, i, a, b); });
        if (games.some((g) => g.round === r && !g.winner)) break;
        continue;
      }
      const order = table(t.players, games, look).map((x) => x.p);
      let bye: string | undefined;
      if (order.length % 2) {
        const had = new Set(games.filter((g) => g.b === BYE).map((g) => g.a));
        bye = [...order].reverse().find((p) => !had.has(p)) ?? order[order.length - 1];
      }
      const met = new Set(games.flatMap((g) => [`${g.a}${g.b}`, `${g.b}${g.a}`]));
      const free = order.filter((p) => p !== bye);
      const pairs = swissPairs(free, met) ?? swissPairs(free, new Set())!;
      pairs.forEach(([a, b], i) => add(r, i, a, b));
      if (bye) add(r, pairs.length, bye, BYE);
      if (games.some((g) => g.round === r && !g.winner)) break;
    }
  }

  const rows = table(t.players, games, look);
  const lastRound = t.format === 'league' || games.some((g) => g.round === t.rounds);
  const complete = lastRound && games.every((g) => g.winner);
  if (!t.playoffs) return { games, table: rows, champion: complete ? rows[0].p : undefined };
  const size = Math.min(t.playoffs, t.players.length);
  const ko = knockout(Array.from({ length: size }, (_, i) => (complete ? rows[i].p : null)), 'p-', false, look);
  return { games: [...games, ...ko.games], table: rows, champion: ko.champion };
}
