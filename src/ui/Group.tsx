import { useState } from 'preact/hooks';
import { leaveGroup, pending, useDb, type Group } from '../store';
import { createGroup, joinGroup, renameGroup, showCode, status, sync } from '../sync';
import { stamp } from './bits';

export const groupName = (g: Group) => (g.tag ? `[${g.tag}] ` : '') + (g.name ?? '');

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
        <button disabled={busy || !name.trim()} onClick={() => void run(() => createGroup(name.trim(), tag.trim()))}>Gruppe erstellen</button>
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
      <p class="hint">{group.name && 'Eure Online-Gruppe. '}Mit diesem Code treten andere Geräte bei. Wer ihn hat, sieht und ändert alles in der Gruppe, gib ihn also nur an eure Runde. Löschen gilt für alle Geräte.</p>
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
        <button class="quiet danger" onClick={() => { if (!sure) return setSure(true); setSure(false); leaveGroup(); }}>{sure ? 'Wirklich verlassen? Die Daten bleiben auf diesem Gerät.' : 'Gruppe verlassen'}</button>
      </div>
    </section>
  );
}
