import { useState } from 'preact/hooks';
import { leaveGroup, pending, useDb } from '../store';
import { createGroup, joinGroup, showCode, status, sync } from '../sync';
import { day } from './bits';

export function GroupSection() {
  const { group } = useDb();
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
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
      <p class="hint">Gleicht Profile, Turniere und Matches zwischen euren Geräten ab, ohne Konto. Einer erstellt die Gruppe, die anderen geben den Code ein. Dabei kommt alles von diesem Gerät mit in die Gruppe, auch Namen und Bilder. Gespielt wird weiter ohne Internet.</p>
      <div class="actions">
        <button disabled={busy} onClick={() => void run(createGroup)}>Gruppe erstellen</button>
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

  const at = group.at && `${day(group.at)}, ${new Date(group.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
  return (
    <section><h2>Online-Gruppe</h2>
      <p class="hint">Mit diesem Code treten andere Geräte bei. Wer ihn hat, sieht und ändert alles in der Gruppe, gib ihn also nur an eure Runde. Löschen gilt für alle Geräte.</p>
      <p class="code">{showCode(group.code)}</p>
      <p role="status">{status.busy ? 'Gleicht ab …' : at ? `Zuletzt abgeglichen: ${at}` : 'Noch nicht abgeglichen'}
        {!status.busy && pending.size > 0 && `. ${pending.size === 1 ? 'Eine Änderung wartet' : `${pending.size} Änderungen warten`}.`}</p>
      {status.problem && <p class="error" role="alert">{status.problem}</p>}
      <div class="actions">
        <button disabled={status.busy} onClick={() => void sync()}>Jetzt abgleichen</button>
        <button class="quiet danger" onClick={() => { if (!sure) return setSure(true); setSure(false); leaveGroup(); }}>{sure ? 'Wirklich verlassen? Die Daten bleiben auf diesem Gerät.' : 'Gruppe verlassen'}</button>
      </div>
    </section>
  );
}
