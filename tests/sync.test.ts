// Abgleich zwischen zwei Geräten gegen den Firebase-Emulator, siehe README. Ohne Emulator werden die Tests übersprungen.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addAction, newLeg } from '../src/engine/match';
import { DEFAULT_CONFIG, type Match } from '../src/engine/types';

const device = async () => {
  vi.resetModules();
  const store = await import('../src/store');
  const sync = await import('../src/sync');
  return { ...store, ...sync };
};
type Device = Awaited<ReturnType<typeof device>>;
const match = (id: string, players: string[], at = 1): Match => {
  const cfg = { ...DEFAULT_CONFIG, legs: 1 };
  return { id, at, players, cfg, legs: [newLeg(cfg, players)] };
};
const face = (id: string, name: string) => ({ id, name, icon: 'dart', color: '#fff' });
const ids = (l: { id: string }[]) => l.map((x) => x.id).sort();

describe.skipIf(!import.meta.env.VITE_FIREBASE_EMULATOR)('Online-Gruppe', () => {
  let a: Device, b: Device, code: string;
  const both = async () => {
    for (const d of [a, b, a]) {
      while (d.status.busy) await new Promise((ok) => setTimeout(ok, 5));
      await d.sync();
      expect(d.status.problem).toBeUndefined();
    }
  };
  beforeEach(async () => {
    a = await device();
    b = await device();
    expect(a.db).not.toBe(b.db);
    a.save('profiles', face('pa', 'Max'));
    a.save('matches', match('m1', ['pa', 'x']));
    b.save('profiles', face('pb', 'max'));
    b.save('matches', match('m2', ['pb', 'y']));
    expect(a.pending.size).toBe(0);
    expect(await a.createGroup('', '', '1234')).toBeUndefined();
    code = a.db.group!.code;
    expect(await b.joinGroup(b.showCode(code).toLowerCase())).toBeUndefined();
    await both();
  });

  it('bringt beide Geräte auf denselben Stand', () => {
    for (const d of [a, b]) {
      expect(ids(d.db.profiles)).toEqual(['pa', 'pb']);
      expect(ids(d.db.matches)).toEqual(['m1', 'm2']);
      expect(d.pending.size).toBe(0);
    }
  });
  it('überträgt Änderungen und Löschungen', async () => {
    a.save('matches', { ...addAction(a.db.matches.find((m) => m.id === 'm2')!, { s: 20, m: 3 }) });
    b.remove('matches', 'm1');
    await both();
    for (const d of [a, b]) {
      expect(ids(d.db.matches)).toEqual(['m2']);
      expect(d.db.matches[0].legs[0].turns).toHaveLength(1);
    }
  });
  it('behält bei gleichzeitigen Änderungen die spätere', async () => {
    const m = () => a.db.matches.find((x) => x.id === 'm1')!;
    b.save('profiles', { ...face('pa', 'Früher') });
    await new Promise((ok) => setTimeout(ok, 5));
    a.save('profiles', { ...face('pa', 'Später') });
    a.remove('matches', 'm1');
    await new Promise((ok) => setTimeout(ok, 5));
    b.save('matches', { ...b.db.matches.find((x) => x.id === 'm1')!, done: 5 });
    await both();
    for (const d of [a, b]) expect(d.profile('pa').name).toBe('Später');
    expect(m().done).toBe(5);
  });
  it('führt gleichnamige Profile zusammen, auch für später eintreffende Matches', async () => {
    const [double] = a.doubles();
    expect(ids(double)).toEqual(['pa', 'pb']);
    expect(a.canMerge(double)).toBe(true);
    b.save('matches', match('m3', ['pb', 'z'])); // b weiß noch nichts davon
    a.mergeProfiles(double);
    await both();
    await both();
    for (const d of [a, b]) {
      expect(d.activeProfiles().map((p) => p.id)).toEqual(['pa']);
      expect(d.db.matches.every((m) => m.players[0] === 'pa' && m.legs[0].order.includes('pa'))).toBe(true);
      expect(d.db.matches).toHaveLength(3);
      expect(d.pending.size).toBe(0);
    }
  });
  it('lädt mehr als eine Seite', async () => {
    for (let i = 0; i < 120; i++) a.save('matches', match(`n${i}`, ['pa', 'x'], i));
    await both();
    expect(b.db.matches).toHaveLength(122);
  });
  it('lässt nach dem Verlassen alles auf dem Gerät und überträgt nichts mehr', async () => {
    b.leaveGroup();
    b.save('matches', match('m9', ['pb', 'y']));
    expect(b.pending.size).toBe(0);
    await a.sync();
    expect(ids(a.db.matches)).toEqual(['m1', 'm2']);
    expect(ids(b.db.matches)).toEqual(['m1', 'm2', 'm9']);
  });
  it('überträgt Name und Kürzel der Gruppe', async () => {
    expect(await a.renameGroup('Triple 1 Gang', 'T1G')).toBeUndefined();
    await both();
    for (const d of [a, b]) expect(d.db.group).toMatchObject({ name: 'Triple 1 Gang', tag: 'T1G' });
    expect(b.db.matches).toHaveLength(2);
    const c = await device();
    expect(await c.createGroup('Neu', 'N')).toBeUndefined();
    expect(c.db.group).toMatchObject({ name: 'Neu', tag: 'N' });
  });
  it('trägt einen auf dem Server fehlenden Gruppennamen nach', async () => {
    await a.renameGroup('Triple 1 Gang', 'T1G');
    const url = `http://127.0.0.1:8080/v1/projects/demo-darts/databases/(default)/documents/groups/${code}/items/group_info`;
    expect((await fetch(url, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } })).status).toBe(200);
    // Nach einem Neustart: Ein Gerät kennt den Namen noch, das andere nicht
    const [knows, blank] = [await device(), await device()];
    const group = { code, cursor: 0, app: '', missed: Infinity };
    blank.setGroup({ ...group });
    await blank.sync();
    expect(blank.db.group!.name).toBeUndefined();
    knows.setGroup({ ...group, name: 'Triple 1 Gang', tag: 'T1G' });
    await knows.sync();
    expect(knows.status.problem).toBeUndefined();
    await blank.sync();
    expect(blank.db.group).toMatchObject({ name: 'Triple 1 Gang', tag: 'T1G' });
    // Ein alter Name überschreibt den auf dem Server nicht
    const old = await device();
    old.setGroup({ ...group, cursor: Date.now(), name: 'Alt', tag: 'A' });
    await old.sync();
    expect(old.db.group).toMatchObject({ name: 'Triple 1 Gang', tag: 'T1G' });
  });
  it('überträgt freie Tage und Termine und löscht sie mit dem Turnier', async () => {
    a.save('tours', { id: 't', at: 1, name: 'T', format: 'league', players: ['pa', 'x', 'y'], cfg: DEFAULT_CONFIG, double: false, losers: false, rounds: 1, playoffs: 0, walkovers: {} });
    a.saveFree('pa', ['2027-01-02']);
    b.saveFree('x', ['2027-01-02']);
    a.save('plans', { id: 't-r1-0', tour: 't', game: 'r1-0', players: ['pa', 'x'], at: 5, by: 'pa', ok: false });
    await both();
    for (const d of [a, b]) expect(ids(d.db.plans)).toEqual(['free-pa', 'free-x', 't-r1-0']);
    b.removeTour('t');
    await both();
    for (const d of [a, b]) expect(ids(d.db.plans)).toEqual(['free-pa', 'free-x']);
  });
  it('lädt nach einem Update nur, was die alte Version nicht lesen konnte', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    const loaded = async () => {
      spy.mockClear();
      await b.sync();
      const from = spy.mock.calls.filter(([, i]) => String(i?.body).includes('startAt')).map(([, i]) => JSON.parse(String(i!.body)).structuredQuery.startAt.values[0].timestampValue as string);
      return Date.parse(from[0]);
    };
    const update = (missed?: number) => b.setGroup({ ...b.db.group!, app: 'alt', missed });
    const { cursor } = b.db.group!;
    expect(b.db.group!.missed).toBe(Infinity);
    update(Infinity);
    expect(await loaded()).toBe(cursor);
    update(1000);
    expect(await loaded()).toBe(1000);
    update(undefined); // Stand aus 0.7.0 oder früher
    expect(await loaded()).toBe(0);
    expect(b.db.group!.missed).toBe(Infinity);
    // Ein unlesbarer Eintrag wird gemerkt, ohne den Rest aufzuhalten
    a.save('plans', { id: 'kaputt', players: ['pa'] } as never);
    await a.sync();
    await b.sync();
    expect(b.db.plans).toHaveLength(0);
    expect(b.db.group!.missed).toBeGreaterThan(cursor - 60_000);
    expect(b.db.group!.missed).toBeLessThan(Infinity);
    spy.mockRestore();
  });
  it('setzt die Statistik für alle zurück, auch nach erneutem Beitritt', async () => {
    const c = await device();
    c.save('matches', match('m1', ['pa', 'x'])); // alte Kopie auf einem Gerät außerhalb der Gruppe
    b.save('matches', match('m3', ['pb', 'y']));
    await b.sync(); // a kennt m3 noch nicht
    expect(await a.resetMatches()).toBeUndefined();
    await both();
    expect(await c.joinGroup(code)).toBeUndefined();
    while (c.status.busy) await new Promise((ok) => setTimeout(ok, 5));
    await both();
    for (const d of [a, b, c]) {
      expect(d.db.matches).toHaveLength(0);
      expect(ids(d.db.profiles)).toEqual(['pa', 'pb']);
      expect(d.pending.size).toBe(0);
    }
  });
  it('löscht ohne Verbindung nichts', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    expect(await a.resetMatches()).toMatch(/nichts gelöscht/);
    spy.mockRestore();
    expect(a.db.matches).toHaveLength(2);
    expect(a.pending.size).toBe(0);
  });
  it('lässt Gäste die Statistik nicht zurücksetzen, nach der PIN schon', async () => {
    expect(b.isAdmin()).toBe(false);
    expect(await b.resetMatches()).toMatch(/Admin-Mode/);
    expect(b.db.matches).toHaveLength(2);
    expect(await b.unlockAdmin('9999')).toMatch(/stimmt nicht/);
    expect(await b.setPin('5678')).toMatch(/aktuelle Admin-PIN/);
    expect(b.isAdmin()).toBe(false);
    expect(await b.unlockAdmin('1234')).toBeUndefined();
    expect(b.isAdmin()).toBe(true);
    b.lockAdmin();
    expect(b.isAdmin()).toBe(false);
    b.leaveGroup();
    expect(b.isAdmin()).toBe(true);
  });
  it('schaltet mit einer neuen PIN den Admin-Mode auf anderen Geräten aus', async () => {
    await b.unlockAdmin('1234');
    expect(await b.setPin('123')).toMatch(/4 bis 12/);
    expect(await b.setPin('5678')).toBeUndefined();
    expect(b.isAdmin()).toBe(true);
    await both();
    expect(a.isAdmin()).toBe(false);
    expect(await a.unlockAdmin('5678')).toBeUndefined();
    expect(a.isAdmin()).toBe(true);
  });
  it('lässt in einer Gruppe ohne Admin nur ein Gerät die erste PIN festlegen', async () => {
    const [c, d] = [await device(), await device()];
    await c.createGroup('Alt');
    await d.joinGroup(c.db.group!.code);
    for (const x of [c, d]) while (x.status.busy) await new Promise((ok) => setTimeout(ok, 5));
    expect(c.isAdmin()).toBe(false);
    const got = await Promise.all([c.setPin('1111'), d.setPin('2222')]);
    expect(got.filter((x) => !x)).toHaveLength(1);
    for (const x of [c, d]) { while (x.status.busy) await new Promise((ok) => setTimeout(ok, 5)); await x.sync(); }
    expect([c, d].filter((x) => x.isAdmin())).toHaveLength(1);
    // Vergessene PIN: in der Konsole geleerter Eintrag
    const { code: id } = c.db.group!;
    const name = `projects/demo-darts/databases/(default)/documents/groups/${id}/items/group_admin`;
    const r = await fetch('http://127.0.0.1:8080/v1/projects/demo-darts/databases/(default)/documents:commit', {
      method: 'POST', headers: { Authorization: 'Bearer owner' },
      body: JSON.stringify({ writes: [{ update: { name, fields: { d: { stringValue: '' }, m: { integerValue: '1' } } }, updateTransforms: [{ fieldPath: 'u', setToServerValue: 'REQUEST_TIME' }] }] }),
    });
    expect(r.status).toBe(200);
    for (const x of [c, d]) await x.sync();
    expect([c, d].filter((x) => x.isAdmin() || x.db.group!.admin)).toHaveLength(0);
    expect(await d.setPin('3333')).toBeUndefined();
    expect(d.isAdmin()).toBe(true);
  });
  it('zeigt die Geräte der Gruppe und nimmt sie beim Verlassen heraus', async () => {
    await both();
    expect(a.db.device.id).not.toBe(b.db.device.id);
    for (const d of [a, b]) expect(Object.keys(d.db.group!.devices!).sort()).toEqual([a.db.device.id, b.db.device.id].sort());
    expect(b.db.group!.devices![a.db.device.id]).toMatchObject({ admin: true, own: 'pa' });
    expect(b.db.group!.devices![b.db.device.id]).toMatchObject({ admin: false, own: 'pb' });
    expect(a.db.group!.missed).toBe(Infinity);
    b.quitGroup();
    await vi.waitFor(async () => {
      await a.sync();
      expect(Object.keys(a.db.group!.devices!)).toEqual([a.db.device.id]);
    });
  });
  it('überträgt Löschanträge und findet das eigene Profil auch nach dem Zusammenführen', async () => {
    b.save('profiles', { ...b.db.profiles.find((p) => p.id === 'pb')!, wish: 5 });
    await both();
    expect(a.profile('pb').wish).toBe(5);
    a.mergeProfiles(a.doubles()[0]);
    await both();
    expect(b.ownProfile()?.id).toBe('pa');
    a.save('profiles', { ...a.profile('pa'), gone: true });
    await both();
    expect(b.ownProfile()).toBeUndefined();
  });
  it('ordnet Geräten Profile zu, auch solchen, die danach erst aktualisiert werden', async () => {
    await both();
    const id = b.db.device.id;
    expect(await b.assignDevice(a.db.device.id, 'pb')).toMatch(/Admin-Mode/);
    expect(await a.assignDevice(id, 'pa')).toBeUndefined();
    expect(a.db.group!.given![id].own).toBe('pa');
    expect(Object.keys(a.db.group!.devices!)).toHaveLength(2);
    await both();
    expect(b.db.device.own).toBe('pa');
    expect(a.db.group!.devices![id].own).toBe('pa');
    // Eine übernommene Zuordnung gilt nur einmal, danach darf sich das Gerät wieder ändern
    b.setDevice({ own: 'pb' });
    await both();
    expect(b.db.device.own).toBe('pb');
    expect(await a.assignDevice(id)).toBeUndefined();
    await both();
    expect(b.db.device.own).toBeUndefined();
    // Neustart nach einem Update: Der Eintrag ist schon gelesen, wurde aber von der alten Version nicht verstanden
    await a.cutStats(5000);
    await a.assignDevice(id, 'pb');
    const c = await device();
    c.setDevice({ id });
    c.setGroup({ code, cursor: Date.now() + 1000, app: 'alt', missed: Infinity });
    await c.sync();
    expect(c.status.problem).toBeUndefined();
    expect(c.db.device.own).toBe('pb');
    expect(c.statsFrom()).toBe(5000);
  });
  it('schließt ältere Matches für die ganze Gruppe aus', async () => {
    expect(await b.cutStats(5000)).toMatch(/Admin-Mode/);
    expect(await a.cutStats(5000)).toBeUndefined();
    await both();
    for (const d of [a, b]) expect(d.statsFrom()).toBe(5000);
    await a.renameGroup('Neu', 'N');
    await both();
    expect(b.db.group).toMatchObject({ name: 'Neu', since: 5000 });
    await a.cutStats();
    await both();
    expect(b.statsFrom()).toBeUndefined();
  });
  it('hält Matches von Geräten zurück, die keine Hauptgeräte sind, bis der Admin sie wertet', async () => {
    expect(await b.setMains(['x'])).toMatch(/Admin-Mode/);
    const done = (id: string) => ({ ...match(id, ['pb', 'y']), done: 2 });
    // b hat offline gespielt und weiß noch nichts vom Hauptgerät
    b.saveMatch(done('m3'));
    expect(await a.setMains([a.db.device.id])).toBeUndefined();
    await both();
    expect(b.isMain()).toBe(false);
    b.saveMatch(done('m4'));
    a.saveMatch(done('m5'));
    await both();
    for (const d of [a, b]) {
      expect(ids(d.waiting())).toEqual(['m3', 'm4']);
      expect(ids(d.ratedMatches())).toEqual(['m5']);
    }
    expect(ids(a.shownMatches())).toEqual(['m1', 'm2', 'm5']);
    a.accept(a.waiting());
    await both();
    for (const d of [a, b]) expect(ids(d.ratedMatches())).toEqual(['m3', 'm4', 'm5']);
    // Umbenennen auf einem Gerät mit altem Stand lässt die Hauptgeräte stehen
    b.setGroup({ ...b.db.group!, mains: undefined });
    expect(await b.renameGroup('Neu', 'N')).toBeUndefined();
    await both();
    for (const d of [a, b]) expect(d.db.group).toMatchObject({ name: 'Neu', mains: [a.db.device.id] });
    expect(await a.setMains([])).toBeUndefined();
    await both();
    expect(b.isMain()).toBe(true);
  });
  it('weist falsche Codes ab', async () => {
    expect(await b.joinGroup('ABC')).toMatch(/12 Zeichen/);
    expect(await b.joinGroup('ABCD-EFGH-0123')).toMatch(/nicht vor/);
    expect(await b.joinGroup('ABCD-EFGH-2345')).toMatch(/gibt es nicht/);
  });

  describe('Regeln', () => {
    const host = `http://${import.meta.env.VITE_FIREBASE_EMULATOR}`;
    const root = 'projects/demo-darts/databases/(default)/documents';
    const call = async (path: string, body?: unknown, auth = true, method = body ? 'POST' : 'GET') => {
      const user = (await (await fetch(`${host}:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=k`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' })).json()) as { idToken: string };
      return (await fetch(`${host}:8080/v1/${root}${path}`, { method, headers: auth ? { Authorization: `Bearer ${user.idToken}` } : {}, body: body ? JSON.stringify(body) : undefined })).status;
    };
    const query = (from: object, limit?: number) => ({ structuredQuery: { from: [from], limit } });
    const write = (fields: object, id = 'matches_q', stamp = true) => ({ writes: [{ update: { name: `${root}/groups/${code}/items/${id}`, fields }, ...(stamp ? { updateTransforms: [{ fieldPath: 'u', setToServerValue: 'REQUEST_TIME' }] } : {}) }] });
    const good = { d: { stringValue: '' }, m: { integerValue: '1' } };

    it('erlaubt nur, was die App braucht', async () => {
      const path = `/groups/${code}`;
      expect(await call(path)).toBe(200);
      expect(await call(`${path}:runQuery`, query({ collectionId: 'items' }, 50))).toBe(200);
      expect(await call(':commit', write(good))).toBe(200);
      expect(await call(':commit', write(good, 'plans_q'))).toBe(200);
      for (const id of ['group_info', 'group_admin', 'devices_q', 'trainings_q']) expect(await call(':commit', write(good, id))).toBe(200);
      expect(await call(':commit', write(good, 'group_other'))).toBe(403);
      const denied: [string, unknown?, boolean?, string?][] = [
        [path, undefined, false],
        [`${path}:runQuery`, query({ collectionId: 'items' }, 50), false],
        [`${path}:runQuery`, query({ collectionId: 'items' })],
        [':runQuery', query({ collectionId: 'groups' }, 10)],
        [':runQuery', query({ collectionId: 'items', allDescendants: true }, 10)],
        ['/groups'],
        [':commit', write(good), false],
        [':commit', write(good, 'matches_q', false)],
        [':commit', write(good, 'fremd_q')],
        [':commit', write({ ...good, extra: { stringValue: 'x' } })],
        [':commit', write({ ...good, d: { stringValue: 'x'.repeat(900_001) } })],
        [`${path}/items/matches_q`, undefined, true, 'DELETE'],
        [path, undefined, true, 'DELETE'],
      ];
      for (const [p, body, auth, method] of denied) expect([p, body && JSON.stringify(body).slice(0, 200), await call(p, body, auth, method)]).toEqual([p, body && JSON.stringify(body).slice(0, 200), 403]);
    });
  });
});
