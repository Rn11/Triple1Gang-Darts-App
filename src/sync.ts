import { version } from '../package.json';
import { FIREBASE } from './firebase';
import { replay } from './engine/match';
import { isPlan } from './engine/plan';
import { isTraining, type Training } from './engine/training';
import { buildTournament, type Tournament } from './engine/tournament';
import type { Match } from './engine/types';
import {
  TABLES, changed, db, enterGroup, pending, receive, removeMatches, setGroup, setRefreshToken, settle, type Pending, type Profile, type Remote, type Table,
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

// Name und Kürzel liegen als eigener Eintrag bei den Daten: So kommen sie mit dem normalen Abgleich und kosten keine zusätzliche Abfrage.
const INFO = 'group_info';
const infoWrite = (code: string, name: string, tag: string) => ({
  update: { name: `${ROOT}/groups/${code}/items/${INFO}`, fields: { d: { stringValue: JSON.stringify({ name, tag }) }, m: { integerValue: String(Date.now()) } } },
  updateTransforms: serverTime,
});
const isInfo = (doc: Doc) => doc.name.endsWith('/' + INFO);
function readInfo(doc?: Doc): { name?: string; tag?: string } {
  try {
    const { name, tag } = JSON.parse(doc!.fields.d.stringValue) as Record<string, unknown>;
    return { name: String(name ?? '').slice(0, 30), tag: String(tag ?? '').slice(0, 5) };
  } catch {
    return {};
  }
}

/** Gruppe, deren Name seit dem Start schon geprüft ist */
let named = '';
/** Fehlt der Name auf dem Server, trägt ihn ein Gerät nach, das ihn noch kennt. Kostet einen Lesezugriff je Start. */
async function healInfo(code: string) {
  if (named === code) return;
  let info: ReturnType<typeof readInfo> | undefined;
  try {
    info = readInfo((await firestore(`/groups/${code}/items/${INFO}`)) as Doc);
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 404) throw e;
  }
  if (!still(code)) return;
  const { name, tag = '' } = db.group!;
  if (info?.name) setGroup({ ...db.group!, ...info });
  else if (!info && name) {
    try {
      await firestore(':commit', { writes: [{ ...infoWrite(code, name, tag), currentDocument: { exists: false } }] });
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
    const rest = docs.filter((d) => !isInfo(d));
    const items = rest.map(parse);
    items.forEach((r, i) => { if (!r) missed = Math.min(missed, Date.parse(rest[i].fields.u.timestampValue)); });
    receive(items.filter((r) => !!r));
    const last = docs[docs.length - 1];
    const more = docs.length === PAGE;
    // 10 s Abstand, falls gerade gleichzeitig geschrieben wird
    const safe = Date.parse(rows[rows.length - 1].readTime) - 10_000;
    setGroup({ ...db.group!, ...readInfo(docs.find(isInfo)), app: version, missed, cursor: more ? Math.min(safe, Date.parse(last.fields.u.timestampValue)) : safe });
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
      writes: batch.map(({ p, d }) => ({
        update: { name: `${ROOT}/groups/${code}/items/${p.table}_${p.id}`, fields: { d: { stringValue: d }, m: { integerValue: String(p.mod) } } },
        updateTransforms: serverTime,
      })),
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
    await pull(code);
    if (still(code)) await push(code);
    if (still(code)) await healInfo(code);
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

const enter = (code: string, info = {}) => {
  status.problem = undefined;
  enterGroup({ code, cursor: 0, app: version, missed: Infinity, ...info });
  void sync();
};

/** Gibt eine Fehlermeldung zurück oder nichts, wenn es geklappt hat. */
export async function createGroup(name = '', tag = ''): Promise<string | undefined> {
  const code = randomCode();
  try {
    await firestore(':commit', { writes: [{ update: { name: `${ROOT}/groups/${code}`, fields: {} }, updateTransforms: serverTime, currentDocument: { exists: false } }, infoWrite(code, name, tag)] });
  } catch (e) {
    return e instanceof HttpError ? explain(e) : 'Keine Verbindung. Zum Erstellen braucht das Gerät einmal Internet.';
  }
  enter(code, { name, tag });
  return undefined;
}

export async function renameGroup(name: string, tag: string): Promise<string | undefined> {
  const { code } = db.group!;
  try {
    await firestore(':commit', { writes: [infoWrite(code, name, tag)] });
  } catch (e) {
    return e instanceof HttpError ? explain(e) : 'Keine Verbindung. Zum Umbenennen braucht das Gerät Internet.';
  }
  if (still(code)) {
    setGroup({ ...db.group!, name, tag });
    changed();
  }
  return undefined;
}

export async function joinGroup(input: string): Promise<string | undefined> {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== 12) return 'Der Code hat 12 Zeichen.';
  if ([...code].some((c) => !ALPHABET.includes(c))) return 'Im Code kommen 0, 1, I, L und O nicht vor. Bitte vergleiche ihn noch einmal.';
  try {
    await firestore(`/groups/${code}`);
  } catch (e) {
    if (!(e instanceof HttpError)) return 'Keine Verbindung. Zum Beitreten braucht das Gerät einmal Internet.';
    return e.status === 404 ? 'Diese Gruppe gibt es nicht. Bitte vergleiche den Code noch einmal.' : explain(e);
  }
  enter(code);
  return undefined;
}

/**
 * Löscht alle Matches, in einer Gruppe auf allen Geräten. Dafür wird vorher abgeglichen, sonst blieben Matches übrig, die dieses Gerät noch nicht kennt.
 * Gibt eine Fehlermeldung zurück oder nichts, wenn es geklappt hat.
 */
export async function resetMatches(): Promise<string | undefined> {
  const code = db.group?.code;
  if (code) {
    while (status.busy) await new Promise((ok) => setTimeout(ok, 100));
    await sync();
    if (!still(code)) return 'Die Gruppe hat sich gerade geändert. Es wurde nichts gelöscht.';
    if (status.problem) return `Es wurde nichts gelöscht, weil der Abgleich mit der Gruppe nicht geklappt hat. ${status.problem}`;
  }
  removeMatches();
  if (code) void sync();
  return undefined;
}

/** Abgleich beim Start, jede Minute, bei neuer Verbindung und kurz nach eigenen Änderungen. */
export function startSync() {
  if (!online) return;
  const visible = () => document.visibilityState === 'visible';
  void sync();
  setInterval(() => { if (visible()) void sync(); }, 60_000);
  // Höchstens alle 10 s hochladen: spart Schreibvorgänge, während Darts eingegeben werden
  setInterval(() => { if (pending.size && !status.problem) void sync(); }, 10_000);
  addEventListener('online', () => void sync());
  document.addEventListener('visibilitychange', () => { if (visible() || pending.size) void sync(); });
}
