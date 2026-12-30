import { useState } from 'preact/hooks';
import { activeProfiles, db, isAdmin, ownProfile, pending, setDevice, useDb, type Group } from '../store';
import { REPORT, createGroup, joinGroup, lockAdmin, quitGroup, renameGroup, setPin, showCode, status, sync, unlockAdmin } from '../sync';
import { stamp } from './bits';

export const groupName = (g: Group) => (g.tag ? `[${g.tag}] ` : '') + (g.name ?? '');

const digits = (s: string) => s.replace(/\D/g, '').slice(0, 12);
function PinField({ label, value, onChange, onEnter }: { label: string; value: string; onChange: (s: string) => void; onEnter?: () => void }) {
  // Kein type="password", sonst bieten Browser an, die PIN als Passwort zu speichern
  return <label>{label}<input class="pin" value={value} inputMode="numeric" autocomplete="off" placeholder="4 bis 12 Ziffern"
    onInput={(e) => { const v = digits(e.currentTarget.value); e.currentTarget.value = v; onChange(v); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) onEnter?.(); }} /></label>;
}

/** PIN eingeben und Admin-Mode einschalten. Hat die Gruppe noch keinen Admin, legt die erste PIN ihn fest. */
export function AdminAccess({ change, onDone }: { change?: boolean; onDone?: () => void }) {
  const { group } = useDb();
  const [pin, setPinText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const fresh = change || !group?.admin;
  const submit = async () => {
    if (busy || pin.length < 4) return;
    setErr('');
    setBusy(true);
    const e = await (fresh ? setPin(pin) : unlockAdmin(pin));
    setBusy(false);
    setPinText('');
    if (e) setErr(e);
    else onDone?.();
  };
  return (
    <div class="actions">
      {!change && <p class="hint">{fresh ? 'Eure Gruppe hat noch keinen Admin. Wer jetzt eine PIN festlegt, wird es. Merk sie dir gut, sie lässt sich in der App nicht wiederherstellen.' : 'Mit der Admin-PIN eurer Gruppe wird dieses Gerät zum Admin-Gerät.'}</p>}
      <div class="join">
        <PinField label={change ? 'Neue Admin-PIN' : 'Admin-PIN'} value={pin} onChange={(v) => { setErr(''); setPinText(v); }} onEnter={() => void submit()} />
        <button disabled={busy || pin.length < 4} onClick={() => void submit()}>{change ? 'PIN speichern' : fresh ? 'Admin werden' : 'Admin-Mode einschalten'}</button>
      </div>
      {err && <p class="error" role="alert">{err}</p>}
    </div>
  );
}

const DAY = 24 * 60 * 60_000;
function Devices({ group }: { group: Group }) {
  // Serverzeit des letzten Abgleichs, die Uhr alter Geräte geht oft falsch
  const now = group.cursor;
  const list = Object.entries(group.devices ?? {}).filter(([, d]) => now - d.seen < 90 * DAY).sort((a, b) => b[1].seen - a[1].seen);
  return (
    <>
      <h3>Geräte der Gruppe ({list.length})</h3>
      <ul class="rows devices">
        {list.map(([id, d]) => {
          const p = activeProfiles().find((x) => x.id === d.own);
          const live = now - d.seen < REPORT + 5 * 60_000;
          return <li key={id}><i class={live ? 'dot live' : 'dot'} /><span>{p ? p.name : 'Ohne eigenes Profil'}{id === db.device.id ? ' (dieses Gerät)' : ''}
            <small>{[d.name, `App ${d.app}`, d.admin && 'Admin-Mode an'].filter(Boolean).join(', ')}</small><small>{live ? 'Gerade verbunden' : `Zuletzt verbunden: ${stamp(d.seen)}`}</small></span></li>;
        })}
      </ul>
      <p class="hint">Ältere App-Versionen als 0.12.0 tauchen hier nicht auf. Nach 90 Tagen ohne Verbindung verschwindet ein Gerät aus der Liste.</p>
    </>
  );
}

function AdminSection({ group }: { group: Group }) {
  const [change, setChange] = useState(false);
  const own = ownProfile();
  const on = isAdmin();
  return (
    <>
      <h3>Admin-Mode{on ? ' ist an' : ''}</h3>
      <p class="hint">Nur im Admin-Mode lassen sich beliebig viele Spieler anlegen, Profile löschen oder zusammenführen und die Statistik zurücksetzen. {on ? 'Er bleibt auf diesem Gerät an, bis du ihn ausschaltest. An einem gemeinsamen Gerät danach besser ausschalten.' : ''}</p>
      {!on ? <AdminAccess /> : <>
        {change && <AdminAccess change onDone={() => setChange(false)} />}
        <div class="actions">
          <button onClick={lockAdmin}>Admin-Mode ausschalten</button>
          <button onClick={() => setChange(!change)}>{change ? 'PIN nicht ändern' : 'Admin-PIN ändern'}</button>
        </div>
        {change && <p class="hint">Eine neue PIN schaltet den Admin-Mode auf allen anderen Geräten aus.</p>}
        <label class="field"><span>Dieses Gerät gehört<small>Bei einem gemeinsamen Gerät kein Profil wählen</small></span>
          <select value={own?.id ?? ''} onChange={(e) => { setDevice({ own: e.currentTarget.value || undefined }); void sync(); }}>
            <option value="">niemandem allein</option>
            {activeProfiles().map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>
        <Devices group={group} />
      </>}
    </>
  );
}

function NameFields({ name, tag, onName, onTag }: { name: string; tag: string; onName: (s: string) => void; onTag: (s: string) => void }) {
  return (
    <div class="groupname">
      <label>Gruppenname<input value={name} maxLength={30} autocomplete="off" placeholder="z. B. Triple 1 Gang" onInput={(e) => onName(e.currentTarget.value)} /></label>
      <label>Kürzel<input value={tag} maxLength={5} autocomplete="off" autocapitalize="characters" spellcheck={false} placeholder="T1G" onInput={(e) => onTag(e.currentTarget.value.toUpperCase())} /></label>
    </div>
  );
}

export function GroupSection() {
  const { group } = useDb();
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [edit, setEdit] = useState(false);
  const [pin, setPinText] = useState('');
  const fields = <NameFields name={name} tag={tag} onName={setName} onTag={setTag} />;
  const run = async (f: () => Promise<string | undefined>) => {
    if (busy) return;
    setErr('');
    setBusy(true);
    setErr((await f()) ?? '');
    setBusy(false);
    setSure(false);
  };
  const join = () => void run(() => joinGroup(code));

  if (!group) return (
    <section><h2>Online-Gruppe</h2>
      <p class="hint">Gleicht Profile, Turniere, Termine und Matches zwischen euren Geräten ab, ohne Konto. Einer erstellt die Gruppe, die anderen geben den Code ein. Dabei kommt alles von diesem Gerät mit in die Gruppe, auch Namen und Bilder. Gespielt wird weiter ohne Internet.</p>
      <div class="actions">
        {fields}
        <PinField label="Admin-PIN" value={pin} onChange={setPinText} />
        <p class="hint">Mit der PIN schaltest du den Admin-Mode ein, auch auf anderen Geräten. Merk sie dir gut, sie lässt sich in der App nicht wiederherstellen.</p>
        <button disabled={busy || !name.trim() || pin.length < 4} onClick={() => void run(() => createGroup(name.trim(), tag.trim(), pin))}>Gruppe erstellen</button>
        <div class="join">
          <label>Gruppencode<input value={code} maxLength={20} autocomplete="off" autocapitalize="characters" spellcheck={false} placeholder="XXXX-XXXX-XXXX" aria-invalid={!!err}
            onInput={(e) => { setErr(''); setCode(e.currentTarget.value); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) join(); }} /></label>
          <button disabled={busy || !code.trim()} onClick={join}>Beitreten</button>
        </div>
      </div>
      {busy && <p role="status">Verbinde …</p>}
      {err && <p class="error" role="alert">{err}</p>}
    </section>
  );

  const at = group.at && stamp(group.at);
  return (
    <section><h2>{group.name ? groupName(group) : 'Online-Gruppe'}</h2>
      <p class="hint">{group.name && 'Eure Online-Gruppe. '}Mit diesem Code treten andere Geräte bei. Wer ihn hat, sieht alles in der Gruppe und trägt Matches ein, gib ihn also nur an eure Runde. Löschen gilt für alle Geräte.</p>
      <p class="code">{showCode(group.code)}</p>
      <p role="status">{status.busy ? 'Gleicht ab …' : at ? `Zuletzt abgeglichen: ${at}` : 'Noch nicht abgeglichen'}
        {!status.busy && pending.size > 0 && `. ${pending.size === 1 ? 'Eine Änderung wartet' : `${pending.size} Änderungen warten`}.`}</p>
      {status.problem && <p class="error" role="alert">{status.problem}</p>}
      {edit && <div class="actions">
        {fields}
        <button disabled={busy || !name.trim()} onClick={() => void run(async () => { const e = await renameGroup(name.trim(), tag.trim()); if (!e) setEdit(false); return e; })}>Namen speichern</button>
        {err && <p class="error" role="alert">{err}</p>}
      </div>}
      <div class="actions">
        {!edit && <button onClick={() => { setErr(''); setName(group.name ?? ''); setTag(group.tag ?? ''); setEdit(true); }}>{group.name ? 'Gruppe umbenennen' : 'Gruppe benennen'}</button>}
        <button disabled={status.busy} onClick={() => void sync()}>Jetzt abgleichen</button>
        <button class="quiet danger" onClick={() => { if (!sure) return setSure(true); setSure(false); quitGroup(); }}>{sure ? 'Wirklich verlassen? Die Daten bleiben auf diesem Gerät.' : 'Gruppe verlassen'}</button>
      </div>
      <AdminSection group={group} />
    </section>
  );
}
