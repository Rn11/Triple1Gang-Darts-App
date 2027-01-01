// Turniere nachträglich ändern
import { describe, expect, it } from 'vitest';
import { busy, movable, redraw, replacePlayer, reshape, swapPlayers } from '../src/engine/draw';
import { BYE, buildTournament, type Game, type Lookup, type Tournament } from '../src/engine/tournament';
import { DEFAULT_CONFIG } from '../src/engine/types';

const P = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const T = (x: Partial<Tournament>): Tournament => ({ id: 't', at: 0, name: 'T', format: 'ko', players: P(8), cfg: DEFAULT_CONFIG, double: false, losers: false, rounds: 3, playoffs: 0, walkovers: {}, ...x });
const idle = () => false;
/** Gespielte Ergebnisse: Spielnummer und Paarung müssen stimmen, es gewinnt der Erste */
const played = (...list: [string, string, string][]): Lookup => (id, a, b) => {
  const r = list.find(([g, x, y]) => g === id && [a, b].includes(x) && [a, b].includes(y));
  return r && { winner: r[1], legs: { [r[1]]: 2, [r[2]]: 0 } };
};
const pair = (g?: Game) => g && [g.a, g.b];
const game = (t: Tournament, look: Lookup, id: string) => buildTournament(t, look).games.find((g) => g.id === id);
const decided = (t: Tournament, look: Lookup) => buildTournament(t, look).games.filter((g) => g.winner && g.b !== BYE && g.a !== BYE).length;

describe('Paarungen ändern', () => {
  it('tauscht im K.-o. nur, wer noch nicht gespielt hat', () => {
    const t = T({});
    const look = played(['w1-0', 'p1', 'p8']);
    const v = buildTournament(t, look);
    expect([...busy(v, idle)]).toEqual(['p1', 'p8']);
    const m = movable(t, v, idle);
    expect(m.players).toHaveLength(6);
    expect(m.games.map((g) => g.id)).toEqual(['w1-1', 'w1-2', 'w1-3']);
    const next = swapPlayers(t, v, 'p4', 'p2');
    expect(pair(game(next, look, 'w1-1'))).toEqual(['p2', 'p5']);
    for (let i = 0; i < 20; i++) {
      const d = redraw(t, v, idle);
      expect([...d.players].sort()).toEqual([...t.players].sort());
      expect(pair(game(d, look, 'w1-0'))).toEqual(['p1', 'p8']);
      expect(decided(d, look)).toBe(1);
    }
    // Ein laufendes Match zählt wie ein gespieltes
    expect(movable(t, v, (g) => g.id === 'w1-1').players).toHaveLength(4);
  });
  it('lässt das Freilos mittauschen und sperrt es, sobald die nächste Runde gespielt ist', () => {
    const t = T({ players: P(3) });
    expect(movable(t, buildTournament(t, () => undefined), idle).players).toHaveLength(3);
    const look = played(['w1-1', 'p2', 'p3']);
    expect(movable(t, buildTournament(t, look), idle).players).toEqual([]);
  });
  it('tauscht und lost im Schweizer System die laufende Runde neu aus', () => {
    const t = T({ format: 'swiss', players: P(5) });
    const first = buildTournament(t, () => undefined);
    const swapped = swapPlayers(t, first, 'p1', 'p3');
    expect(pair(game(swapped, () => undefined, 'r1-0'))).toEqual(['p3', 'p2']);
    const look = played(['r1-0', 'p1', 'p2'], ['r1-1', 'p3', 'p4'], ['r2-0', 'p1', 'p3']);
    const v = buildTournament(t, look);
    const r2 = v.games.filter((g) => g.round === 2);
    expect(pair(r2[0])).toEqual(['p1', 'p3']);
    for (let i = 0; i < 20; i++) {
      const d = redraw(t, v, idle);
      const now = buildTournament(d, look).games.filter((g) => g.round === 2);
      expect(pair(now[0])).toEqual(['p1', 'p3']);
      expect(now.flatMap((g) => [g.a, g.b]).sort()).toEqual([BYE, ...t.players].sort());
      // p5 hatte schon das Freilos, p4 und p2 haben noch nicht gegeneinander gespielt
      expect(now.find((g) => g.b === BYE)!.a).not.toBe('p5');
    }
  });
  it('lost den Spielplan der Liga neu aus und behält alle Ergebnisse', () => {
    for (const double of [false, true]) {
      const t = T({ format: 'league', players: P(5), double });
      const all = buildTournament(t, () => undefined).games;
      const some = all.filter((_, i) => i % 3 === 0);
      const look = played(...some.map((g): [string, string, string] => [g.id, g.a!, g.b!]));
      const w = all[1];
      const old = { ...t, walkovers: { [w.id]: w.a! } };
      const r = reshape(old, redraw(old, buildTournament(old, look), idle, () => 0.3), look, idle);
      expect(r.lost).toBe(0);
      expect(r.moves.size).toBeGreaterThan(0);
      const back = new Map([...r.moves].map(([a, b]) => [b, a]));
      const moved: Lookup = (id, a, b) => look(back.get(id) ?? id, a, b);
      expect(decided(r.tour, moved)).toBe(some.length + 1);
    }
  });
});

describe('Teilnehmer ändern', () => {
  it('besetzt einen freien Platz und behält Wertungen', () => {
    const t = T({ open: { p8: 'Platz 8', p7: 'Kai' }, walkovers: { 'w1-0': 'p8' }, format: 'ko' });
    const n = replacePlayer(t, 'p8', 'neu');
    expect(n.open).toEqual({ p7: 'Kai' });
    expect(pair(game(n, () => undefined, 'w1-0'))).toEqual(['p1', 'neu']);
    expect(game(n, () => undefined, 'w1-0')!.winner).toBe('neu');
  });
  it('zählt Ergebnisse, die nicht mehr passen', () => {
    const t = T({ players: P(4) });
    const look = played(['w1-0', 'p1', 'p4'], ['w1-1', 'p2', 'p3']);
    expect(reshape(t, { ...t, name: 'Neu' }, look, idle).lost).toBe(0);
    expect(reshape(t, { ...t, players: P(4).slice(1) }, look, idle).lost).toBe(2);
  });
  it('hält im Schweizer System begonnene Runden fest, wenn jemand dazukommt', () => {
    const t = T({ format: 'swiss', players: P(4) });
    const look = played(['r1-0', 'p1', 'p2'], ['r1-1', 'p3', 'p4'], ['r2-0', 'p1', 'p3'], ['r2-1', 'p2', 'p4']);
    const r = reshape(t, { ...t, players: P(5) }, look, idle);
    expect(r.lost).toBe(0);
    const v = buildTournament(r.tour, look);
    expect(v.games.filter((g) => g.round === 3).flatMap((g) => [g.a, g.b])).toContain('p5');
  });
  it('behält in der Liga alle Ergebnisse, wenn jemand dazukommt', () => {
    const t = T({ format: 'league', players: P(4) });
    const look = played(...buildTournament(t, () => undefined).games.slice(0, 4).map((g): [string, string, string] => [g.id, g.a!, g.b!]));
    expect(reshape(t, { ...t, players: P(6) }, look, idle).lost).toBe(0);
  });
});
