import { version } from '../package.json';
import { FIREBASE } from './firebase';
import { replay } from './engine/match';
import { isPlan } from './engine/plan';
import { isTraining, type Training } from './engine/training';
import { buildTournament, type Tournament } from './engine/tournament';
import type { Match } from './engine/types';
import {
  TABLES, addPlace, changed, db, enterGroup, holdBack, isAdmin, leaveGroup, pending, receive, removeMatches, setDevice, setGroup, setRefreshToken, setSince, settle, switchPlace, type Given, type Group, type Peer, type Pending, type Profile, type Remote, type Table,
} from './store';

// Direkt über die REST-Schnittstelle statt mit dem Firebase-SDK: Das SDK nennt keine Mindestversion für alte
// WebViews und wäre größer als die ganze App. Gespielt wird immer lokal, hier wird nur im Hintergrund abgeglichen.

const env = import.meta.env as Record<string, string | undefined>;
const emulator = env.VITE_FIREBASE_EMULATOR; // "host", nur zum Testen
const { apiKey, projectId } = emulator ? { apiKey: 'test', projectId: 'demo-darts' } : FIREBASE;
export const online = !!projectId;

const google = (service: string, port: number) => (emulator ? `http://${emulator}:${port}/` : 'https://') + `${service}.googleapis.com`;
const SIGN_UP = `${google('identitytoolkit', 9099)}/v1/accounts:signUp?key=${apiKey}`;
const REFRESH = `${google('securetoken', 9099)}/v1/token?key=${apiKey}`;
const ROOT = `projects/${projectId}/databases/(default)/documents`;
const STORE = `${emulator ? `http://${emulator}:8080` : 'https://firestore.googleapis.com'}/v1/${ROOT}`;

const PAGE = 50;
const MAX_ITEM = 880_000;
const MAX_BATCH = 2_000_000;

class HttpError extends Error {
  constructor(readonly status: number, readonly reason: string) { super(reason); }
}

async function request(url: string, init: RequestInit): Promise<unknown> {
  // AbortController fehlt in alten WebViews, darum nur nicht länger warten
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new TypeError('timeout')), 30_000); });
  try {
    const r = await Promise.race([fetch(url, init), late]);
    const text = await Promise.race([r.text(), late]);
    let body: unknown;
    try { body = JSON.parse(text); } catch { body = undefined; }
    if (!r.ok) {
      const e = (Array.isArray(body) ? body[0] : body) as { error?: { message?: string } } | undefined;
      throw new HttpError(r.status, e?.error?.message ?? '');
    }
    if (body === undefined) throw new TypeError('kein JSON'); // z. B. Anmeldeseite eines WLANs
    return body;
  } finally {
    clearTimeout(timer);
  }
}

let token: { value: string; until: number } | undefined;
async function idToken(): Promise<string> {
  if (token && Date.now() < token.until) return token.value;
  const keep = (value: string, refresh: string, seconds: string) => {
    token = { value, until: Date.now() + (Number(seconds) - 300) * 1000 };
    if (refresh !== db.refreshToken) setRefreshToken(refresh);
    return value;
  };
  if (db.refreshToken) {
    try {
      const r = (await request(REFRESH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(db.refreshToken)}`,
      })) as { id_token: string; refresh_token: string; expires_in: string };
      return keep(r.id_token, r.refresh_token, r.expires_in);
    } catch (e) {
      if (!(e instanceof HttpError) || e.status !== 400) throw e;
      setRefreshToken(undefined); // Anmeldung gibt es nicht mehr, neu anmelden
    }
  }
  const r = (await request(SIGN_UP, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"returnSecureToken":true}',
  })) as { idToken: string; refreshToken: string; expiresIn: string };
  return keep(r.idToken, r.refreshToken, r.expiresIn);
}

async function firestore(path: string, body?: unknown): Promise<unknown> {
  const send = async () => request(STORE + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${await idToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  try {
    return await send();
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 401) throw e;
    token = undefined;
    return send();
  }
}

const serverTime = [{ fieldPath: 'u', setToServerValue: 'REQUEST_TIME' }];

interface Doc {
  name: string;
  fields: { d: { stringValue: string }; m: { integerValue: string }; u: { timestampValue: string } };
}

/** Prüft fremde Daten, damit ein kaputter Eintrag oder einer aus einer neueren Version die App nicht lahmlegt. */
function parse(doc: Doc): Remote | undefined {
  try {
    const [, table, id] = /_/.test(doc.name) ? /([a-z]+)_([^/]+)$/.exec(doc.name)! : [];
    if (!TABLES.includes(table as Table)) return undefined;
    const row = { table: table as Table, id, mod: Number(doc.fields.m.integerValue) };
    if (!doc.fields.d.stringValue) return row;
    const item = JSON.parse(doc.fields.d.stringValue);
    if (item.id !== id) return undefined;
    if (row.table === 'matches') replay(item as Match);
    else if (row.table === 'profiles') { if (typeof (item as Profile).name !== 'string') return undefined; }
    else if (row.table === 'tours') buildTournament(item as Tournament, () => undefined);
    else if (row.table === 'trainings') { if (!isTraining(item as Training)) return undefined; }
    else if (!isPlan(item)) return undefined;
    return { ...row, item };
  } catch {
    return undefined;
  }
}

const itemWrite = (code: string, entry: string, d: string, mod = Date.now()) => ({
  update: { name: `${ROOT}/groups/${code}/items/${entry}`, fields: { d: { stringValue: d }, m: { integerValue: String(mod) } } },
  updateTransforms: serverTime,
});
/** Ein einzelner Eintrag, `undefined` wenn es ihn nicht gibt. Kostet einen Lesezugriff. */
async function readItem(code: string, entry: string): Promise<(Doc & { updateTime: string }) | undefined> {
  try {
    return (await firestore(`/groups/${code}/items/${entry}`)) as Doc & { updateTime: string };
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 404) throw e;
    return undefined;
  }
}

// Name und Kürzel liegen als eigener Eintrag bei den Daten: So kommen sie mit dem normalen Abgleich und kosten keine zusätzliche Abfrage.
const INFO = 'group_info';
type Info = Pick<Group, 'name' | 'tag' | 'since' | 'mains'>;
const infoWrite = (code: string, { name = '', tag = '', since, mains }: Info) => itemWrite(code, INFO, JSON.stringify({ name, tag, since, mains }));
function readInfo(doc?: Doc): Info {
  try {
    const { name, tag, since, mains } = JSON.parse(doc!.fields.d.stringValue) as Record<string, unknown>;
    return { name: String(name ?? '').slice(0, 30), tag: String(tag ?? '').slice(0, 5), since: typeof since === 'number' ? since : undefined, mains: Array.isArray(mains) ? mains.map(String) : undefined };
  } catch {
    return {};
  }
}

// Prüfwert der Admin-PIN. Er hält ehrliche Mitspieler ab, keine Angreifer: Wer den Code hat, kann laut Regeln weiter alles schreiben.
const ADMIN = 'group_admin';
type Pin = NonNullable<Group['admin']>;
const adminWrite = (code: string, pin: Pin) => itemWrite(code, ADMIN, JSON.stringify(pin));
/** Leer, wenn der Eintrag in der Konsole geleert wurde (PIN vergessen) */
function readAdmin(doc: Doc): Pin | undefined {
  try {
    const { salt, hash } = JSON.parse(doc.fields.d.stringValue) as Record<string, unknown>;
    return typeof salt === 'string' && typeof hash === 'string' && salt && hash ? { salt, hash } : undefined;
  } catch {
    return undefined;
  }
}

const DEVICE = 'devices_';
/**
 * Zuordnung des Admins, ein Eintrag je Gerät: `devices_<Kennung>-own` mit „own:<Profil>“.
 * Bewusst kein JSON: Versionen vor 0.14.0 halten ihn für ein abgemeldetes Gerät und zeigen nichts an.
 */
const GIVEN = '-own';
const givenEntry = (id: string) => DEVICE + id + GIVEN;
function readGiven(doc: Doc): Given | undefined {
  const [, own] = /^own:([\w-]*)$/.exec(doc.fields.d.stringValue) ?? [];
  return own === undefined ? undefined : { own: own || undefined, at: Date.parse(doc.fields.u.timestampValue) };
}
/** Übernimmt, was der Admin für dieses Gerät festgelegt hat, jede Zuordnung einmal. */
function takeGiven() {
  const mine = db.group?.given?.[db.device.id];
  if (mine && mine.at > (db.device.given ?? 0)) setDevice({ own: mine.own, given: mine.at });
}
/** Ordnet einem anderen Gerät ein Profil zu. Es übernimmt das beim nächsten Abgleich. */
export async function assignDevice(id: string, own?: string): Promise<string | undefined> {
  if (!isAdmin()) return 'Das geht nur im Admin-Mode.';
  const { code } = db.group!;
  try {
    await firestore(':commit', { writes: [itemWrite(code, givenEntry(id), `own:${own ?? ''}`)] });
  } catch (e) {
    return e instanceof HttpError ? explain(e) : 'Keine Verbindung. Zum Zuordnen braucht das Gerät Internet.';
  }
  await sync();
  return undefined;
}
function readDevice(doc: Doc): Peer | undefined {
  try {
    const { name, app, own, admin } = JSON.parse(doc.fields.d.stringValue) as Record<string, unknown>;
    return { name: String(name ?? '').slice(0, 60), app: String(app ?? '').slice(0, 20), own: typeof own === 'string' ? own : undefined, admin: admin === true, seen: Date.parse(doc.fields.u.timestampValue) };
  } catch {
    return undefined; // hat die Gruppe verlassen
  }
}

const entryOf = (doc: Doc) => doc.name.slice(doc.name.lastIndexOf('/') + 1);
const isMeta = (doc: Doc) => entryOf(doc) === INFO || entryOf(doc) === ADMIN || entryOf(doc).startsWith(DEVICE);
/** Was über die Gruppe selbst in den geladenen Einträgen steht */
function readMeta(docs: Doc[]): Partial<Group> {
  const meta: Partial<Group> = {};
  for (const doc of docs) {
    const entry = entryOf(doc);
    if (entry === INFO) Object.assign(meta, readInfo(doc));
    else if (entry === ADMIN) meta.admin = readAdmin(doc);
    else if (entry.startsWith(DEVICE) && entry.endsWith(GIVEN)) {
      const given = readGiven(doc);
      if (given) meta.given = { ...(meta.given ?? db.group!.given), [entry.slice(DEVICE.length, -GIVEN.length)]: given };
    } else if (entry.startsWith(DEVICE)) {
      const { [entry.slice(DEVICE.length)]: _, ...others } = meta.devices ?? db.group!.devices ?? {};
      const peer = readDevice(doc);
      meta.devices = peer ? { ...others, [entry.slice(DEVICE.length)]: peer } : others;
    }
  }
  return meta;
}

const deviceWrite = (code: string, d: string) => itemWrite(code, DEVICE + db.device.id, d);
export const REPORT = 15 * 60_000;
let deviceName = '';
let reported = { code: '', d: '', at: 0 };
/** Meldet dieses Gerät für die Geräteliste, bei jedem Start und dann alle 15 Minuten. Öfter kostet zu viele Zugriffe, denn jede Meldung lesen alle anderen. */
async function report(code: string) {
  const d = JSON.stringify({ name: deviceName, app: version, own: db.device.own, admin: isAdmin() });
  if (reported.code === code && reported.d === d && Date.now() - reported.at < REPORT) return;
  await firestore(':commit', { writes: [deviceWrite(code, d)] });
  reported = { code, d, at: Date.now() };
}

/** Gruppe, deren Name seit dem Start schon geprüft ist */
let named = '';
/**
 * Fehlt der Name auf dem Server, trägt ihn ein Gerät nach, das ihn noch kennt. Kostet einen Lesezugriff je Start.
 * Holt dabei auch nach, was eine ältere Version beim Abgleich überlesen hat (`since`, `mains` und die Zuordnung des Geräts).
 */
async function healInfo(code: string) {
  if (named === code) return;
  const doc = await readItem(code, INFO);
  const info = doc && readInfo(doc);
  // Auch die Zuordnung überliest eine ältere Version. Nur nötig, solange noch keine übernommen wurde.
  const mine = db.device.given ? undefined : await readItem(code, givenEntry(db.device.id));
  if (!still(code)) return;
  const given = mine && readGiven(mine);
  if (given) setGroup({ ...db.group!, given: { ...db.group!.given, [db.device.id]: given } });
  const { name } = db.group!;
  if (info?.name || info?.since || info?.mains) setGroup({ ...db.group!, ...info });
  else if (!info && name) {
    try {
      await firestore(':commit', { writes: [{ ...infoWrite(code, db.group!), currentDocument: { exists: false } }] });
    } catch (e) {
      if (!(e instanceof HttpError) || (e.status !== 409 && e.status !== 400)) throw e;
      return; // Ein anderes Gerät war schneller, beim nächsten Abgleich kommt dessen Name
    }
  }
  named = code;
}

/** false = Gruppe wurde währenddessen verlassen oder gewechselt */
const still = (code: string) => db.group?.code === code;

async function pull(code: string) {
  let after: unknown[] | undefined;
  const { app, cursor, missed: before = 0 } = db.group!;
  // Nach einem Update nur ab dem ersten Eintrag neu laden, den die alte Version nicht lesen konnte. Alles zu laden kostet einen Lesezugriff je Match.
  const from = app === version ? cursor : Math.min(cursor, before);
  let missed = app === version ? before : Infinity;
  for (;;) {
    const rows = (await firestore(`/groups/${code}:runQuery`, {
      structuredQuery: {
        from: [{ collectionId: 'items' }],
        orderBy: [{ field: { fieldPath: 'u' } }, { field: { fieldPath: '__name__' } }],
        startAt: after ? { values: after, before: false } : { values: [{ timestampValue: new Date(from).toISOString() }], before: true },
        limit: PAGE,
      },
    })) as { document?: Doc; readTime: string }[];
    if (!still(code)) return;
    const docs = rows.map((r) => r.document).filter((d) => !!d);
    const rest = docs.filter((d) => !isMeta(d));
    const items = rest.map(parse);
    items.forEach((r, i) => { if (!r) missed = Math.min(missed, Date.parse(rest[i].fields.u.timestampValue)); });
    receive(items.filter((r) => !!r));
    const last = docs[docs.length - 1];
    const more = docs.length === PAGE;
    // 10 s Abstand, falls gerade gleichzeitig geschrieben wird
    const safe = Date.parse(rows[rows.length - 1].readTime) - 10_000;
    setGroup({ ...db.group!, ...readMeta(docs), app: version, missed, cursor: more ? Math.min(safe, Date.parse(last.fields.u.timestampValue)) : safe });
    if (!more) return;
    after = [{ timestampValue: last.fields.u.timestampValue }, { referenceValue: last.name }];
  }
}

async function push(code: string) {
  const queue = [...pending.entries()].sort((a, b) => TABLES.indexOf(b[1].table) - TABLES.indexOf(a[1].table)); // Matches zuletzt
  while (queue.length) {
    const batch: { key: string; p: Pending; d: string }[] = [];
    let size = 0;
    while (queue.length && batch.length < PAGE && size < MAX_BATCH) {
      const [key, p] = queue.shift()!;
      const item = p.gone ? undefined : (db[p.table] as { id: string }[]).find((x) => x.id === p.id);
      const d = item ? JSON.stringify(item) : '';
      // Nicht übertragbar: bleibt nur auf diesem Gerät, statt alles andere aufzuhalten
      if ((!item && !p.gone) || d.length > MAX_ITEM || !/^[\w-]{1,60}$/.test(p.id) || p.id.includes('_')) settle([key]);
      else { batch.push({ key, p, d }); size += d.length; }
    }
    if (!batch.length) return;
    await firestore(':commit', {
      writes: batch.map(({ p, d }) => itemWrite(code, `${p.table}_${p.id}`, d, p.mod)),
    });
    if (!still(code)) return;
    // Was sich während des Hochladens geändert hat, bleibt in der Warteschlange
    settle(batch.filter(({ key, p }) => pending.get(key) === p).map((b) => b.key));
  }
}

export const status: { busy: boolean; problem?: string } = { busy: false };
const explain = (e: unknown): string => {
  if (!(e instanceof HttpError)) return 'Keine Verbindung. Alles bleibt gespeichert und wird später abgeglichen.';
  if (e.status === 429) return 'Das kostenlose Tageslimit ist erreicht. Morgen geht der Abgleich von selbst weiter.';
  if (e.status === 401 || e.status === 403) return 'Der Server lehnt den Zugriff ab. Bitte die Firestore-Regeln prüfen.';
  return `Der Server meldet einen Fehler (${e.status}${e.reason ? `, ${e.reason}` : ''}).`;
};

export async function sync(): Promise<void> {
  const code = db.group?.code;
  if (!online || !code || status.busy) return;
  status.busy = true;
  changed();
  try {
    const had = !!db.group!.mains?.length;
    await pull(code);
    if (still(code)) await healInfo(code);
    if (still(code) && !had) holdBack(); // vor dem Hochladen, sonst sehen alle ungeprüfte Matches
    if (still(code)) await push(code);
    if (still(code)) takeGiven();
    if (still(code)) await report(code);
    if (still(code)) setGroup({ ...db.group!, at: Date.now() });
    status.problem = undefined;
  } catch (e) {
    status.problem = explain(e);
  }
  status.busy = false;
  changed();
  if (db.group && db.group.code !== code) void sync();
}

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // ohne 0, 1, I, L und O
export const showCode = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-');

function randomCode() {
  let code = '';
  while (code.length < 12) {
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    if (n < 248) code += ALPHABET[n % 31]; // 248 = 8 * 31, damit alle Zeichen gleich wahrscheinlich sind
  }
  return code;
}

const fresh = (code: string): Group => ({ code, cursor: 0, app: version, missed: Infinity });
const enter = (code: string, info: Partial<Group> = {}) => {
  status.problem = undefined;
  enterGroup({ ...fresh(code), ...info });
  void sync();
};

/** Gibt eine Fehlermeldung zurück oder nichts, wenn es geklappt hat. */
export async function createGroup(name = '', tag = '', pin = ''): Promise<string | undefined> {
  if (pin && !goodPin(pin)) return PIN_RULE;
  const code = randomCode();
  const admin = pin ? await seal(pin) : undefined;
  const info = { name, tag, since: db.since };
  try {
    await firestore(':commit', { writes: [{ update: { name: `${ROOT}/groups/${code}`, fields: {} }, updateTransforms: serverTime, currentDocument: { exists: false } }, infoWrite(code, info), ...(admin ? [adminWrite(code, admin)] : [])] });
  } catch (e) {
    return e instanceof HttpError ? explain(e) : 'Keine Verbindung. Zum Erstellen braucht das Gerät einmal Internet.';
  }
  enter(code, { ...info, admin, unlocked: admin?.hash });
  return undefined;
}

export const PIN_RULE = 'Die Admin-PIN braucht 4 bis 12 Ziffern.';
const goodPin = (pin: string) => /^\d{4,12}$/.test(pin);
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, '0')).join('');
async function seal(pin: string, salt = hex(crypto.getRandomValues(new Uint8Array(16)))): Promise<Pin> {
  const bytes = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
  const key = await crypto.subtle.importKey('raw', bytes(pin), 'PBKDF2', false, ['deriveBits']);
  return { salt, hash: hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: 50_000 }, key, 256)) };
}

/** Schaltet den Admin-Mode auf diesem Gerät ein. Geht auch ohne Internet. */
export async function unlockAdmin(pin: string): Promise<string | undefined> {
  const { code, admin } = db.group!;
  if (!admin) return 'Diese Gruppe hat noch keinen Admin.';
  const { hash } = await seal(pin, admin.salt);
  if (hash !== admin.hash) return 'Diese PIN stimmt nicht.';
  if (still(code)) setGroup({ ...db.group!, unlocked: hash });
  changed();
  void sync();
  return undefined;
}
export function lockAdmin() {
  setGroup({ ...db.group!, unlocked: undefined });
  changed();
  void sync();
}

/** Legt die erste Admin-PIN fest (dann wird dieses Gerät Admin) oder ändert sie im Admin-Mode. Sind zwei gleichzeitig dran, gewinnt der erste. */
export async function setPin(pin: string): Promise<string | undefined> {
  if (!goodPin(pin)) return PIN_RULE;
  const { code, unlocked } = db.group!;
  const taken = 'Die Gruppe hat inzwischen einen Admin oder eine neue PIN. Bitte die aktuelle Admin-PIN eingeben.';
  try {
    const next = await seal(pin);
    const old = await readItem(code, ADMIN);
    if (!still(code)) return undefined;
    const now = old && readAdmin(old);
    if (now && now.hash !== unlocked) {
      setGroup({ ...db.group!, admin: now });
      changed();
      return taken;
    }
    await firestore(':commit', { writes: [{ ...adminWrite(code, next), currentDocument: old ? { updateTime: old.updateTime } : { exists: false } }] });
    if (still(code)) setGroup({ ...db.group!, admin: next, unlocked: next.hash });
  } catch (e) {
    if (e instanceof HttpError && (e.status === 409 || e.status === 400)) {
      void sync(); // holt die PIN des schnelleren Geräts
      return taken;
    }
    return e instanceof HttpError ? explain(e) : 'Keine Verbindung. Zum Festlegen der PIN braucht das Gerät Internet.';
  }
  changed();
  void sync();
  return undefined;
}

/** Verlässt die Gruppe und nimmt das Gerät aus der Liste, wenn es gerade Internet hat. */
export function quitGroup() {
  const { code } = db.group!;
  leaveGroup();
  reported.code = '';
  firestore(':commit', { writes: [deviceWrite(code, '')] }).catch(() => undefined);
}

async function changeInfo(patch: Info, offline: string): Promise<string | undefined> {
  const { code } = db.group!;
  let next: Info;
  try {
    // Frisch lesen, sonst setzt ein Gerät mit altem Stand die anderen Angaben zurück
    const doc = await readItem(code, INFO);
    next = { ...(doc ? readInfo(doc) : db.group!), ...patch };
    await firestore(':commit', { writes: [infoWrite(code, next)] });
  } catch (e) {
    return e instanceof HttpError ? explain(e) : `Keine Verbindung. ${offline}`;
  }
  if (still(code)) {
    const { name, tag, since, mains } = next;
    setGroup({ ...db.group!, name, tag, since, mains });
    changed();
  }
  return undefined;
}
/** Legt die Hauptgeräte fest, leer = Matches aller Geräte zählen sofort. */
export async function setMains(mains: string[]): Promise<string | undefined> {
  return isAdmin() ? changeInfo({ mains: mains.length ? mains : undefined }, 'Zum Festlegen der Hauptgeräte braucht das Gerät Internet.') : 'Das geht nur im Admin-Mode.';
}
export const renameGroup = (name: string, tag: string) => changeInfo({ name, tag }, 'Zum Umbenennen braucht das Gerät Internet.');
/** Statistik erst ab diesem Zeitpunkt zählen, `undefined` = alles. In einer Gruppe gilt es für alle Geräte und braucht den Admin-Mode. */
export async function cutStats(since?: number): Promise<string | undefined> {
  if (db.group) return isAdmin() ? changeInfo({ since }, 'Damit es für alle Geräte gilt, braucht dieses einmal Internet.') : 'In einer Gruppe geht das nur im Admin-Mode.';
  setSince(since);
  changed();
  return undefined;
}

/** Wirft eine Fehlermeldung als Text, wenn der Code nicht stimmt oder die Gruppe nicht erreichbar ist. */
async function findGroup(input: string): Promise<string> {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== 12) throw 'Der Code hat 12 Zeichen.';
  if ([...code].some((c) => !ALPHABET.includes(c))) throw 'Im Code kommen 0, 1, I, L und O nicht vor. Bitte vergleiche ihn noch einmal.';
  if (db.places.some((p) => p.code === code)) return code; // geht auch ohne Internet
  try {
    await firestore(`/groups/${code}`);
  } catch (e) {
    if (!(e instanceof HttpError)) throw 'Keine Verbindung. Zum Beitreten braucht das Gerät einmal Internet.';
    throw e.status === 404 ? 'Diese Gruppe gibt es nicht. Bitte vergleiche den Code noch einmal.' : explain(e);
  }
  return code;
}
const asText = (e: unknown) => (typeof e === 'string' ? e : 'Das Speichern hat nicht geklappt. Es wurde nichts verändert.');

/** Tritt mit allem bei, was in der offenen Gruppe liegt. */
export async function joinGroup(input: string): Promise<string | undefined> {
  try {
    const code = await findGroup(input);
    if (db.places.some((p) => p.code === code)) return 'Diese Gruppe ist schon auf diesem Gerät. Wechsle zu ihr, statt noch einmal beizutreten.';
    enter(code);
  } catch (e) {
    return asText(e);
  }
  return undefined;
}
/** Tritt getrennt von allen vorhandenen Daten bei. Ist die Gruppe schon auf diesem Gerät, wechselt es nur zu ihr. Klappt es, muss die Seite neu laden. */
export async function joinApart(input: string): Promise<string | undefined> {
  try {
    const code = await findGroup(input);
    const there = db.places.find((p) => p.code === code);
    await flush();
    await (there ? switchPlace(there.id) : addPlace(undefined, fresh(code)));
  } catch (e) {
    return asText(e);
  }
  return undefined;
}
/** Lädt vor einem Wechsel noch hoch, was wartet, denn abgeglichen wird nur die offene Gruppe. Ohne Verbindung bleibt es bis zum nächsten Öffnen liegen. */
export async function flush(ms = 4000) {
  const until = Date.now() + ms;
  let tried = false;
  while (db.group && Date.now() < until && (pending.size || status.busy)) {
    if (!status.busy) {
      if (tried && status.problem) return;
      tried = true;
      void sync();
    }
    await new Promise((ok) => setTimeout(ok, 50));
  }
}
/** Nimmt dieses Gerät aus der Geräteliste, bevor die Gruppe von ihm gelöscht wird. Wartet nicht lange, ohne Internet bleibt der Eintrag stehen. */
export async function signOff() {
  const code = db.group?.code;
  if (!code) return;
  await Promise.race([firestore(':commit', { writes: [deviceWrite(code, '')] }).catch(() => undefined), new Promise((ok) => setTimeout(ok, 3000))]);
}

/**
 * Löscht alle Matches, in einer Gruppe auf allen Geräten. Dafür wird vorher abgeglichen, sonst blieben Matches übrig, die dieses Gerät noch nicht kennt.
 * Gibt eine Fehlermeldung zurück oder nichts, wenn es geklappt hat.
 */
export async function resetMatches(): Promise<string | undefined> {
  const code = db.group?.code;
  const denied = 'Es wurde nichts gelöscht. In einer Gruppe geht das nur im Admin-Mode.';
  if (!isAdmin()) return denied;
  if (code) {
    while (status.busy) await new Promise((ok) => setTimeout(ok, 100));
    await sync();
    if (!still(code)) return 'Die Gruppe hat sich gerade geändert. Es wurde nichts gelöscht.';
    if (status.problem) return `Es wurde nichts gelöscht, weil der Abgleich mit der Gruppe nicht geklappt hat. ${status.problem}`;
    if (!isAdmin()) return denied; // PIN wurde inzwischen geändert
  }
  removeMatches();
  if (code) void sync();
  return undefined;
}

/** Abgleich beim Start, jede Minute, bei neuer Verbindung und kurz nach eigenen Änderungen. */
export function startSync(name: string) {
  deviceName = name;
  if (!online) return;
  const visible = () => document.visibilityState === 'visible';
  void sync();
  setInterval(() => { if (visible()) void sync(); }, 60_000);
  // Höchstens alle 10 s hochladen: spart Schreibvorgänge, während Darts eingegeben werden
  setInterval(() => { if (pending.size && !status.problem) void sync(); }, 10_000);
  addEventListener('online', () => void sync());
  document.addEventListener('visibilitychange', () => { if (visible() || pending.size) void sync(); });
}
