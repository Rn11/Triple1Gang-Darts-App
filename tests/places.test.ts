// Mehrere Gruppen auf einem Gerät: Trennung der Daten, Wechsel, Übernahme alter Bestände.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newLeg } from '../src/engine/match';
import { DEFAULT_CONFIG, type Match } from '../src/engine/types';

const fresh = async () => {
  vi.resetModules();
  const store = await import('../src/store');
  const sync = await import('../src/sync');
  return { ...store, ...sync };
};
type Device = Awaited<ReturnType<typeof fresh>>;
/** Startet die App mit dem, was gespeichert ist, wie nach `restart` */
const start = async () => {
  const d = await fresh();
  await d.load();
  expect(d.db.persistent).toBe(true);
  return d;
};
const match = (id: string, players: string[]): Match => {
  const cfg = { ...DEFAULT_CONFIG, legs: 1 };
  return { id, at: 1, players, cfg, legs: [newLeg(cfg, players)] };
};
const face = (id: string, name: string) => ({ id, name, icon: 'dart', color: '#fff' });
const ids = (l: { id: string }[]) => l.map((x) => x.id).sort();
const open = (name: string) => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const settled = () => new Promise((ok) => setTimeout(ok, 50));
const names = async () => (await indexedDB.databases()).map((x) => x.name).sort();

beforeEach(() => { globalThis.indexedDB = new IDBFactory(); });

describe('Gruppen auf einem Gerät', () => {
  it('behält Daten aus 0.12.0 unverändert in der ersten Gruppe', async () => {
    const old = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open('triple1gang', 4);
      r.onupgradeneeded = () => ['matches', 'profiles', 'tours', 'plans', 'trainings', 'kv'].forEach((t) => r.result.createObjectStore(t, { keyPath: 'id' }));
      r.onsuccess = () => ok(r.result);
    });
    const tx = old.transaction(['matches', 'profiles', 'kv'], 'readwrite');
    tx.objectStore('matches').put(match('m1', ['pa', 'x']));
    tx.objectStore('profiles').put(face('pa', 'Max'));
    tx.objectStore('kv').put({ id: 'group', value: { code: 'ABCDEFGHJKMN', cursor: 7, app: '0.12.0', name: 'Triple 1 Gang', tag: 'T1G' } });
    tx.objectStore('kv').put({ id: 'device', value: { id: 'geraet', own: 'pa' } });
    tx.objectStore('kv').put({ id: 'out:matches/m1', value: { table: 'matches', id: 'm1', mod: 3 } });
    await new Promise((ok) => { tx.oncomplete = ok; });
    old.close();

    let d = await start();
    await settled();
    d = await start();
    expect(ids(d.db.matches)).toEqual(['m1']);
    expect(d.db.device).toEqual({ id: 'geraet', own: 'pa' });
    expect(d.db.group).toMatchObject({ code: 'ABCDEFGHJKMN', cursor: 7 });
    expect([...d.pending.keys()]).toEqual(['out:matches/m1']);
    expect(d.db.places).toEqual([{ id: 'main', name: 'Triple 1 Gang', tag: 'T1G', code: 'ABCDEFGHJKMN' }]);
    expect(d.nameOf()).toBe('[T1G] Triple 1 Gang');
  });

  it('trennt alles und verliert beim Hin- und Herwechseln nichts', async () => {
    let d = await start();
    d.save('profiles', face('pa', 'Max'));
    d.save('matches', match('m1', ['pa', 'x']));
    d.setTest(match('test', ['pa', 'x']));
    d.set({ me: 'pa', voice: true, setup: { cfg: DEFAULT_CONFIG, players: ['pa', 'x'] } });
    await d.addPlace('Ingrid');
    const first = d.db.device.id;

    d = await start();
    expect(d.nameOf()).toBe('Ingrid');
    for (const t of d.TABLES) expect(d.db[t]).toHaveLength(0);
    expect([d.db.test, d.db.group, d.db.settings.me, d.db.settings.setup.players]).toEqual([undefined, undefined, undefined, []]);
    expect(d.db.settings.voice).toBe(true); // gilt fürs Gerät
    expect(d.db.device.id).not.toBe(first);
    d.save('profiles', face('pi', 'Ingrid'));
    d.save('matches', match('m2', ['pi', 'y']));
    d.set({ voice: false, me: 'pi' });
    await d.switchPlace('main');

    d = await start();
    expect([ids(d.db.matches), ids(d.db.profiles)]).toEqual([['m1'], ['pa']]);
    expect(d.db.settings).toMatchObject({ me: 'pa', voice: false, setup: { players: ['pa', 'x'] } });
    expect(d.db.device.id).toBe(first);
    expect(d.db.test?.id).toBe('test');
    await d.switchPlace(d.db.places[1].id);
    d = await start();
    expect([ids(d.db.matches), ids(d.db.profiles), d.db.settings.me]).toEqual([['m2'], ['pi'], 'pi']);
  });

  it('löscht nur die offene Gruppe, auch die erste, und merkt sich neue Namen', async () => {
    let d = await start();
    d.save('matches', match('m1', ['pa', 'x']));
    await d.addPlace('Ingrid');
    d = await start();
    d.save('matches', match('m2', ['pi', 'y']));
    await d.renamePlace('Papa');
    expect(d.nameOf()).toBe('Papa');
    await d.switchPlace('main');
    d = await start();
    await d.removePlace();
    d = await start();
    await settled();
    expect(d.db.places.map((p) => p.name)).toEqual(['Papa']);
    expect(ids(d.db.matches)).toEqual(['m2']);
    const main = await open('triple1gang');
    const count = (t: string) => new Promise((ok) => { const r = main.transaction(t).objectStore(t).getAllKeys(); r.onsuccess = () => ok(r.result); });
    expect([await count('matches'), await count('kv')]).toEqual([[], ['places']]);
    main.close();
    await expect(d.removePlace()).rejects.toThrow(); // die letzte bleibt
    await d.addPlace('Dritte');
    d = await start();
    await d.removePlace();
    expect(await names()).toHaveLength(3);
  });

  it('ändert nichts, wenn die Zielgruppe fehlt', async () => {
    let d = await start();
    d.save('matches', match('m1', ['pa', 'x']));
    await expect(d.switchPlace('weg')).rejects.toThrow();
    d = await start();
    expect([d.db.place, ids(d.db.matches)]).toEqual(['main', ['m1']]);
  });

  it('nennt in der Sicherung die Gruppe und lädt sie in die offene', async () => {
    let d = await start();
    d.save('matches', match('m1', ['pa', 'x']));
    const text = d.backup();
    await d.addPlace('Ingrid');
    d = await start();
    const b = d.readBackup(text);
    expect([b.from, d.restore(b), ids(d.db.matches)]).toEqual(['Bisherige Gruppe', 1, ['m1']]);
    expect(() => d.readBackup('{}')).toThrow();
  });
});

// Braucht den Firebase-Emulator, siehe README
describe.skipIf(!import.meta.env.VITE_FIREBASE_EMULATOR)('Mehrere Online-Gruppen', () => {
  const idle = async (d: Device) => { while (d.status.busy) await new Promise((ok) => setTimeout(ok, 5)); };
  const synced = async (d: Device) => { await idle(d); await d.sync(); expect(d.status.problem).toBeUndefined(); };

  it('lädt nichts aus der einen Gruppe in die andere und holt Liegengebliebenes nach', async () => {
    // Zwei andere Geräte, jedes in seiner Gruppe. Ohne load() speichern sie nur im Arbeitsspeicher.
    const [one, two] = [await fresh(), await fresh()];
    one.save('matches', match('m1', ['pa', 'x']));
    await one.createGroup('Eins', 'E', '1234');
    two.save('matches', match('m2', ['pi', 'y']));
    await two.createGroup('Zwei', 'Z', '5678');
    await synced(one); await synced(two);
    const [a, b] = [one.db.group!.code, two.db.group!.code];

    let d = await start();
    expect(await d.joinGroup(a)).toBeUndefined();
    await synced(d);
    expect(await d.joinApart(b)).toBeUndefined();
    expect(d.db.group!.code).toBe(a); // die offene bleibt bis zum Neustart unberührt
    d = await start();
    expect(d.db.group!.code).toBe(b);
    await synced(d);
    expect(ids(d.db.matches)).toEqual(['m2']);
    await settled();
    expect(d.db.places.map((p) => [d.nameOf(p), p.code])).toEqual([['[E] Eins', a], ['[Z] Zwei', b]]);

    // Match ohne Verbindung, dann Wechsel: Es wartet, bis die Gruppe wieder offen ist
    const spy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    d.save('matches', match('m3', ['pi', 'y']));
    await d.flush();
    expect(await d.joinApart(d.showCode(a))).toBeUndefined(); // schon auf dem Gerät: nur wechseln, auch offline
    spy.mockRestore();
    d = await start();
    expect([d.db.places.length, d.db.group!.code, ids(d.db.matches), d.pending.size]).toEqual([2, a, ['m1'], 0]);
    d.save('matches', match('m4', ['pa', 'x']));
    await d.flush();
    expect(d.pending.size).toBe(0);
    await synced(one); await synced(two);
    expect([ids(one.db.matches), ids(two.db.matches)]).toEqual([['m1', 'm4'], ['m2']]);

    await d.switchPlace(d.db.places[1].id);
    d = await start();
    expect([...d.pending.keys()]).toEqual(['out:matches/m3']);
    await synced(d); await synced(one); await synced(two);
    expect([ids(one.db.matches), ids(two.db.matches)]).toEqual([['m1', 'm4'], ['m2', 'm3']]);

    // Verlassen: Die Daten bleiben hier, und zweimal in derselben Gruppe geht nicht
    d.quitGroup();
    await settled();
    expect(d.nameOf()).toBe('[Z] Zwei');
    expect(await d.joinGroup(a)).toMatch(/schon auf diesem Gerät/);
    // Löschen vom Gerät ändert online nichts
    expect(await d.joinGroup(b)).toBeUndefined();
    await synced(d);
    await d.removePlace();
    await d.signOff();
    d = await start();
    expect([d.db.places.length, d.db.group!.code]).toEqual([1, a]);
    await synced(two);
    expect(ids(two.db.matches)).toEqual(['m2', 'm3']);
    expect(Object.keys(two.db.group!.devices!)).toEqual([two.db.device.id]);
  });
});
