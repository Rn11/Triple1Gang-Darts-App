// Was zur Statistik zählt: Profile ohne Statistik und ältere Matches.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dart } from '../src/engine/board';
import { addAction, newLeg, replay } from '../src/engine/match';
import { computeStats } from '../src/engine/stats';
import { DEFAULT_CONFIG, type Match } from '../src/engine/types';

const start = async () => {
  vi.resetModules();
  const store = await import('../src/store');
  const sync = await import('../src/sync');
  await store.load();
  return { ...store, ...sync };
};
const D = (s: number): Dart => ({ s, m: 2 });
/** pa checkt mit dem ersten Dart, vorher wirft pb dreimal die 1 */
const won = (id: string, at: number): Match => {
  const cfg = { ...DEFAULT_CONFIG, start: 40, legs: 1 };
  const m: Match = { id, at, players: ['pb', 'pa'], cfg, legs: [newLeg(cfg, ['pb', 'pa'])] };
  const done = [{ s: 1, m: 1 } as Dart, { s: 1, m: 1 } as Dart, { s: 1, m: 1 } as Dart, D(20)].reduce((x, d) => addAction(x, d), m);
  expect(replay(done).winner).toBe('pa');
  return { ...done, done: at + 1 };
};
const face = (id: string, name: string) => ({ id, name, icon: 'dart', color: '#fff' });
const settled = () => new Promise((ok) => setTimeout(ok, 50));

beforeEach(() => { globalThis.indexedDB = new IDBFactory(); });

describe('Was zur Statistik zählt', () => {
  it('lässt ein Profil weg und nimmt es rückwirkend wieder auf', async () => {
    const d = await start();
    d.save('profiles', face('pa', 'Max'));
    d.save('profiles', { ...face('pb', 'Gast'), guest: true });
    d.save('matches', won('m1', 1000));
    expect(d.ratedProfiles().map((p) => p.id)).toEqual(['pa']);
    expect(computeStats(d.ratedMatches(), d.counts).darts).toBe(1);
    // Für den Gegner zählt das Match trotzdem
    expect(computeStats(d.ratedMatches(), 'pa').matches).toEqual({ hit: 1, of: 1 });
    d.save('profiles', { ...d.profile('pb'), guest: undefined });
    expect(computeStats(d.ratedMatches(), d.counts).darts).toBe(4);
  });
  it('schließt ältere Matches aus, behält sie aber', async () => {
    let d = await start();
    d.save('matches', won('alt', 1000));
    d.save('matches', won('neu', 5000));
    expect(d.ratedMatches()).toHaveLength(2);
    expect(await d.cutStats(5000)).toBeUndefined();
    expect(d.ratedMatches().map((m) => m.id)).toEqual(['neu']);
    expect(d.ratedMatches()).toBe(d.ratedMatches());
    await settled();
    d = await start();
    expect(d.db.matches).toHaveLength(2);
    expect(d.ratedMatches().map((m) => m.id)).toEqual(['neu']);
    await d.cutStats();
    expect(d.ratedMatches()).toHaveLength(2);
  });
  it('lässt in einer Gruppe nur den Admin entscheiden', async () => {
    const d = await start();
    d.setGroup({ code: 'ABCDEFGHJKMN', cursor: 0, app: '', since: 5000, admin: { salt: 's', hash: 'h' } });
    d.save('matches', won('alt', 1000));
    expect(d.ratedMatches()).toEqual([]);
    expect(await d.cutStats()).toMatch('Admin-Mode');
    // Nach dem Verlassen bleibt es dabei, bis man es ändert
    d.leaveGroup();
    expect(d.ratedMatches()).toEqual([]);
  });
  it('lässt Matches von anderen Geräten als dem Hauptgerät auf die Prüfung warten', async () => {
    const d = await start();
    d.setGroup({ code: 'ABCDEFGHJKMN', cursor: 0, app: '', admin: { salt: 's', hash: 'h' }, mains: ['tablet'] });
    expect(d.isMain()).toBe(false);
    const { done: _done, ...open } = won('m1', 1000);
    d.saveMatch(open);
    expect(d.waiting()).toEqual([]); // erst nach dem Ende gibt es etwas zu prüfen
    d.saveMatch(won('m1', 1000));
    d.save('matches', { ...won('fremd', 2000), wait: 'handy' });
    d.save('matches', won('gut', 3000));
    expect(d.ratedMatches().map((m) => m.id)).toEqual(['gut']);
    expect(d.shownMatches().map((m) => m.id)).toEqual(['m1', 'gut']); // das eigene ist hier schon zu sehen
    expect(d.waiting()).toHaveLength(2);
    // Auch eine Korrektur an einem gezählten Match muss geprüft werden, außer durch den Admin
    d.saveMatch(won('gut', 3000));
    expect(d.ratedMatches()).toEqual([]);
    d.setGroup({ ...d.db.group!, unlocked: 'h' });
    d.accept(d.waiting());
    expect(d.ratedMatches()).toHaveLength(3);
    d.saveMatch(won('gut', 3000));
    expect(d.ratedMatches()).toHaveLength(3);
    // Neu gespielte Matches warten auch beim Admin
    d.saveMatch(won('m2', 4000));
    expect(d.waiting().map((m) => m.id)).toEqual(['m2']);
  });
  it('wertet auf einem Hauptgerät sofort, auch ein anderswo angefangenes Match', async () => {
    const d = await start();
    d.setGroup({ code: 'ABCDEFGHJKMN', cursor: 0, app: '', admin: { salt: 's', hash: 'h' }, mains: [d.db.device.id] });
    const { done: _done, ...open } = won('m1', 1000);
    d.save('matches', { ...open, wait: 'handy' });
    d.saveMatch({ ...won('m1', 1000), wait: 'handy' });
    expect(d.ratedMatches()).toHaveLength(1);
  });
});
