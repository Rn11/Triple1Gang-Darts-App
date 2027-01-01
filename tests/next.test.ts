// Reihenfolge fürs nächste Spiel und Sortierung der Profile
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dart } from '../src/engine/board';
import { addAction, keepTies, newLeg, replay } from '../src/engine/match';
import { DEFAULT_CONFIG, type Match } from '../src/engine/types';

const start = async () => {
  vi.resetModules();
  const store = await import('../src/store');
  await store.load();
  return store;
};
const S = (s: number, m: 1 | 2 | 3 = 1): Dart => ({ s, m });
/** Rest am Ende: a 40, b 10, c 40, d gewinnt */
const match = (id: string, at: number): Match => {
  const cfg = { ...DEFAULT_CONFIG, start: 40, legs: 1 };
  const order = ['a', 'b', 'c', 'd'];
  const m: Match = { id, at, players: order, cfg, legs: [newLeg(cfg, order)] };
  const done = [S(0), S(0), S(0), S(10), S(20), S(0), S(0), S(0), S(0), S(20, 2)].reduce((x, d) => addAction(x, d), m);
  expect(replay(done).winner).toBe('d');
  return { ...done, done: at + 1 };
};
const face = (id: string, name: string) => ({ id, name, icon: 'dart', color: '#fff' });
beforeEach(() => { globalThis.indexedDB = new IDBFactory(); });

describe('Nächstes Spiel', () => {
  it('merkt sich die Reihenfolge, sobald das Match zu Ende ist', async () => {
    const d = await start();
    d.saveMatch(match('m1', 1000));
    expect(d.db.settings.setup).toMatchObject({ players: ['a', 'c', 'b', 'd'], after: 'm1', ties: [['a', 'c']] });
    // Turniere und Korrekturen an älteren Matches ändern daran nichts
    d.saveMatch({ ...match('m2', 5000), tour: { id: 't', game: 'g' } });
    d.saveMatch(match('m0', 10));
    expect(d.db.settings.setup.after).toBe('m1');
    await new Promise((ok) => setTimeout(ok, 50));
    expect((await start()).db.settings.setup).toMatchObject({ players: ['a', 'c', 'b', 'd'], ties: [['a', 'c']] });
  });
  it('lässt nur noch ausbullen, was nach Änderungen an der Liste offen ist', () => {
    const ties = [['a', 'c']];
    expect(keepTies(ties, ['a', 'c', 'b'], ['a', 'c'])).toEqual(ties);
    expect(keepTies(ties, ['a', 'c', 'b'], ['a', 'b'])).toEqual([]);
    expect(keepTies(ties, ['a', 'c', 'b'], ['a', 'c', 'b', 'x'])).toEqual(ties);
    expect(keepTies(ties, ['a', 'c', 'b'], ['c', 'a', 'b'])).toEqual([]);
  });
});

describe('Spielerprofile', () => {
  it('sortiert nach Erstellung, Name und Matches', async () => {
    const d = await start();
    for (const p of [face('b', 'Ärmel'), face('a', 'Zoe'), face('c', 'Bea')]) d.save('profiles', p);
    const ids = () => d.sortedProfiles().map((p) => p.id).join('');
    expect(ids()).toBe('abc');
    d.set({ sort: 'name' });
    expect(ids()).toBe('bca');
    const m = match('m1', 1000);
    d.save('matches', { ...m, players: ['c'], legs: [{ order: ['c'], turns: [] }] });
    d.set({ sort: 'games' });
    expect(ids()).toBe('cab');
  });
});
