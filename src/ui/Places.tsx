import { useState } from 'preact/hooks';
import { Check, Users } from 'lucide-preact';
import { addPlace, nameOf, pending, removePlace, renamePlace, switchPlace, useDb, type Place } from '../store';
import { flush, joinApart, online, signOff } from '../sync';
import { Sheet } from './bits';

/** Lädt die App mit der gewählten Gruppe neu und zeigt das Menü. */
export const restart = () => {
  try { history.replaceState(null, '', '#home'); } catch { /* eingebettete Vorschau ohne eigene Adresse */ }
  location.reload();
};

const FAILED = 'Das hat nicht geklappt. Es wurde nichts verändert.';
/** Führt einen Wechsel aus. `busy` bleibt an, bis die App neu geladen ist, damit niemand dazwischen etwas eingibt. */
function useMove() {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const move = async (text: string, f: () => Promise<string | undefined | void>) => {
    if (busy) return;
    setErr('');
    setBusy(text);
    let e: string | undefined | void;
    try { e = await f(); } catch { e = FAILED; }
    if (!e) return restart();
    setErr(e);
    setBusy('');
  };
  const state = <>{busy && <p role="status">{busy}</p>}{err && <p class="error" role="alert">{err}</p>}</>;
  return { busy: !!busy, move, state, clear: () => setErr('') };
}

const kind = (p: Place) => (p.code ? 'Online-Gruppe' : 'Nur auf diesem Gerät');

function Switcher({ onClose }: { onClose: () => void }) {
  const { places, place } = useDb();
  const [add, setAdd] = useState(false);
  const { busy, move, state } = useMove();
  if (add) return <NewPlace onClose={onClose} />;
  return (
    <Sheet title="Gruppe wechseln" must={busy} onClose={onClose}>
      <div class="pick" role="radiogroup" aria-label="Gruppe">
        {places.map((p) => (
          <button key={p.id} role="radio" aria-checked={p.id === place} disabled={busy}
            onClick={() => (p.id === place ? onClose() : void move(`Wechselt zu „${nameOf(p)}“ …`, async () => { await flush(); await switchPlace(p.id); }))}>
            <span>{nameOf(p)}<small>{kind(p)}</small></span>{p.id === place && <Check class="gold" aria-label="Offen" />}
          </button>
        ))}
      </div>
      {state}
      <button disabled={busy} onClick={() => setAdd(true)}>Weitere Gruppe</button>
    </Sheet>
  );
}

function NewPlace({ onClose }: { onClose: () => void }) {
  const { places } = useDb();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const { busy, move, state, clear } = useMove();
  const taken = places.some((p) => nameOf(p).toLowerCase() === name.trim().toLowerCase());
  const create = () => { if (name.trim() && !taken) void move('Legt die Gruppe an …', async () => { await flush(); await addPlace(name.trim()); }); };
  const join = () => { if (code.trim()) void move('Verbinde …', () => joinApart(code)); };
  return (
    <Sheet title="Weitere Gruppe" must={busy} onClose={onClose}>
      <p class="hint">Jede Gruppe hat eigene Profile, Matches, Turniere und Statistiken. „{nameOf()}“ bleibt, wie sie ist, und du kannst jederzeit zurückwechseln.</p>
      <h3>Neue Gruppe</h3>
      <div class="join plain">
        <label>Name<input value={name} maxLength={30} autocomplete="off" placeholder="z. B. Papa und Ingrid" onInput={(e) => { clear(); setName(e.currentTarget.value); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) create(); }} /></label>
        <button disabled={busy || !name.trim() || taken} onClick={create}>Anlegen</button>
      </div>
      <p class="hint">{taken ? 'Eine Gruppe mit diesem Namen gibt es hier schon.' : `Sie liegt erst nur auf diesem Gerät${online ? ' und braucht kein Internet. Online stellen kannst du sie später in den Optionen' : ''}.`}</p>
      {online && <>
        <h3>Bestehende Online-Gruppe</h3>
        <div class="join">
          <label>Gruppencode<input value={code} maxLength={20} autocomplete="off" autocapitalize="characters" spellcheck={false} placeholder="XXXX-XXXX-XXXX" onInput={(e) => { clear(); setCode(e.currentTarget.value); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) join(); }} /></label>
          <button disabled={busy || !code.trim()} onClick={join}>Beitreten</button>
        </div>
      </>}
      {state}
    </Sheet>
  );
}

/** Im Menü, sobald es mehr als eine Gruppe gibt */
export function PlaceButton() {
  const [open, setOpen] = useState(false);
  return <>
    <button class="placebtn" onClick={() => setOpen(true)}><Users /><span>{nameOf()}</span><b>Wechseln</b></button>
    {open && <Switcher onClose={() => setOpen(false)} />}
  </>;
}

const same = (s: string) => s.trim().toLowerCase();
function RemoveSheet({ onClose }: { onClose: () => void }) {
  const { group, matches, places, place } = useDb();
  const [typed, setTyped] = useState('');
  const { busy, move, state } = useMove();
  const name = nameOf();
  const word = places.find((p) => p.id === place)?.name || name; // ohne Kürzel, die Klammern sind mühsam zu tippen
  const sure = same(typed) === same(word);
  return (
    <Sheet title="Gruppe vom Gerät löschen?" must={busy} onClose={onClose}>
      {group ? <p>„{name}“ verschwindet von diesem Gerät. Online und auf den anderen Geräten bleibt alles, mit dem Code kannst du wieder beitreten.</p>
        : <p>„{name}“ gibt es nur auf diesem Gerät. Alle Profile, Turniere und {matches.length} Matches darin sind danach <b>endgültig weg</b>, außer du hast eine Sicherung erstellt.</p>}
      {group && pending.size > 0 && <p class="error">{pending.size === 1 ? 'Eine Änderung ist' : `${pending.size} Änderungen sind`} noch nicht hochgeladen und {pending.size === 1 ? 'geht' : 'gehen'} dabei verloren.</p>}
      <label class="stacked">Zum Löschen den Namen „{word}“ eintippen<input value={typed} autoComplete="off" autoCapitalize="none" spellcheck={false} onInput={(e) => setTyped(e.currentTarget.value)} /></label>
      <button class="danger" disabled={busy || !sure} onClick={() => void move('Löscht die Gruppe …', async () => { await removePlace(); await signOff(); })}>Vom Gerät löschen</button>
      {state}
    </Sheet>
  );
}

export function PlacesSection() {
  const { places, place, group } = useDb();
  const [sheet, setSheet] = useState<'switch' | 'add' | 'remove'>();
  const [name, setName] = useState<string>();
  const [err, setErr] = useState('');
  if (!places.length) return null; // Speichern ist gesperrt oder Layout-Vorschau
  const here = places.find((p) => p.id === place)!;
  const several = places.length > 1;
  const rename = async () => {
    try { await renamePlace(name!.trim()); setName(undefined); setErr(''); } catch { setErr(FAILED); }
  };
  return (
    <section><h2>Gruppen auf diesem Gerät</h2>
      <p class="hint">{several ? 'Profile, Matches, Turniere und Statistiken sind je Gruppe getrennt. Abgeglichen wird immer nur die offene Gruppe.'
        : 'Ihr spielt am selben Gerät in verschiedenen Runden? Leg eine weitere Gruppe an, dann bleiben Profile, Matches und Statistiken getrennt.'}</p>
      {several && <p>Offen: <b>{nameOf(here)}</b> ({kind(here)})</p>}
      {name !== undefined && <div class="join plain">
        <label>Name<input value={name} maxLength={30} autocomplete="off" onInput={(e) => setName(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing && name.trim()) void rename(); }} /></label>
        <button disabled={!name.trim()} onClick={() => void rename()}>Speichern</button>
      </div>}
      {err && <p class="error" role="alert">{err}</p>}
      <div class="actions">
        {several && <button onClick={() => setSheet('switch')}>Gruppe wechseln</button>}
        <button onClick={() => setSheet('add')}>Weitere Gruppe</button>
        {several && !group && name === undefined && <button onClick={() => setName(here.name ?? '')}>„{nameOf(here)}“ umbenennen</button>}
        {several && <button class="quiet danger" onClick={() => setSheet('remove')}>„{nameOf(here)}“ vom Gerät löschen</button>}
      </div>
      {sheet === 'switch' && <Switcher onClose={() => setSheet(undefined)} />}
      {sheet === 'add' && <NewPlace onClose={() => setSheet(undefined)} />}
      {sheet === 'remove' && <RemoveSheet onClose={() => setSheet(undefined)} />}
    </section>
  );
}
