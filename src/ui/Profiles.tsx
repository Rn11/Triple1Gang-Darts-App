import { useState } from 'preact/hooks';
import { ChartColumn, Pencil, Plus } from 'lucide-preact';
import { activeProfiles, canMerge, db, doubles, mergeProfiles, remove, save, uid, useDb, type Profile } from '../store';
import { awardsOf, titleOf } from './Player';
import { Avatar, COLORS, Face, ICONS, Page, Sheet, go } from './bits';

async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const s = Math.min(img.width, img.height);
  c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
  return c.toDataURL('image/jpeg', 0.85);
}

export function ProfileEditor({ id, onClose }: { id?: string; onClose: (saved?: string) => void }) {
  const old = db.profiles.find((p) => p.id === id);
  const [p, setP] = useState<Profile>(() => old ?? {
    id: uid(), name: '', icon: Object.keys(ICONS)[db.profiles.length % 10], color: COLORS[(db.profiles.length * 3) % 10],
  });
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  const [typed, setTyped] = useState('');
  const titles = old ? awardsOf(old.id).titles.filter((t) => t.done) : [];
  const submit = () => {
    const name = p.name.trim();
    if (!name) return setErr('Bitte einen Namen eingeben.');
    if (activeProfiles().some((x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) return setErr('Diesen Namen gibt es schon.');
    save('profiles', { ...p, name });
    onClose(p.id);
  };
  // Erst nach dem Abtippen des Namens, ein Profil soll nicht aus Versehen verschwinden
  const same = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const del = () => {
    if (!old || same(typed) !== same(old.name)) return;
    // In einer Gruppe kann ein anderes Gerät Matches mit diesem Profil haben, die hier noch fehlen
    if (db.group || db.matches.some((m) => m.players.includes(old.id)) || db.tours.some((t) => t.players.includes(old.id)) || db.trainings.some((t) => t.players.includes(old.id))) save('profiles', { ...old, gone: true });
    else remove('profiles', old.id);
    onClose();
  };
  if (old && ask) return (
    <Sheet key="delete" title="Profil löschen?" onClose={() => setAsk(false)}>
      <div class="namerow"><Face p={old} size={64} /><p>{old.name} verschwindet {db.group ? <b>auf allen Geräten der Gruppe</b> : 'von diesem Gerät'}, samt Statistik, Titeln und Trophäen. Gespielte Matches bleiben erhalten. Das lässt sich in der App nicht rückgängig machen.</p></div>
      <label class="stacked">Zum Löschen den Namen „{old.name}“ eintippen<input value={typed} autoComplete="off" autoCapitalize="none" spellcheck={false} onInput={(e) => setTyped(e.currentTarget.value)} /></label>
      <button class="danger" disabled={same(typed) !== same(old.name)} onClick={del}>Endgültig löschen</button>
      <button class="quiet" onClick={() => setAsk(false)}>Abbrechen</button>
    </Sheet>
  );
  return (
    <Sheet key="edit" title={old ? 'Profil bearbeiten' : 'Neuer Spieler'} onClose={() => onClose()}>
      {/* Kein <form>: eingebettete Vorschauen (Sandbox ohne allow-forms) blockieren das Absenden */}
      <div class="stack">
        <div class="namerow"><Face p={p} size={64} />
          <label>Name<input value={p.name} maxLength={24} autoFocus={!old} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) submit(); }} aria-invalid={!!err} onInput={(e) => { setErr(''); setP({ ...p, name: e.currentTarget.value }); }} /></label>
        </div>
        {err && <p class="error" role="alert">{err}</p>}
        {old && (titles.length ? <label class="stacked">Titel<select value={titles.some((t) => t.id === p.title) ? p.title : ''} onChange={(e) => setP({ ...p, title: e.currentTarget.value || undefined })}>
          <option value="">Kein Titel</option>{titles.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          : <p class="hint">Noch kein Titel freigeschaltet. Im Profil steht, wie du welche bekommst.</p>)}
        <div class="swatches" role="radiogroup" aria-label="Farbe">
          {COLORS.map((c, i) => <button key={c} role="radio" aria-label={`Farbe ${i + 1}`} aria-checked={c === p.color} style={{ background: c }} onClick={() => setP({ ...p, color: c })} />)}
        </div>
        <div class="icons" role="radiogroup" aria-label="Symbol">
          {Object.entries(ICONS).map(([k, { label, C }]) => <button key={k} role="radio" aria-label={label} aria-checked={!p.photo && k === p.icon} onClick={() => setP({ ...p, icon: k, photo: undefined })}><C size={26} /></button>)}
        </div>
        <label class="file">Eigenes Bild wählen<input type="file" accept="image/*" onChange={async (e) => {
          const f = e.currentTarget.files?.[0];
          if (!f) return;
          try { const photo = await shrink(f); setP((x) => ({ ...x, photo })); } catch { setErr('Dieses Bild lässt sich nicht öffnen.'); }
        }} /></label>
        <button class="primary" onClick={submit}>Speichern</button>
        {old && <button class="quiet danger" onClick={() => { setTyped(''); setAsk(true); }}>Profil löschen</button>}
      </div>
    </Sheet>
  );
}

function Double({ list }: { list: Profile[] }) {
  const [sure, setSure] = useState(false);
  const { name } = list[0];
  if (!canMerge(list)) return <p class="hint">„{name}“ gibt es mehrfach. Die Profile haben gegeneinander gespielt, gib einem davon einen anderen Namen.</p>;
  return (
    <div class="actions">
      <p class="hint">„{name}“ gibt es {list.length}-mal, vermutlich von verschiedenen Geräten. Zusammengeführt zählen alle Matches für ein Profil.</p>
      <button onClick={() => (sure ? mergeProfiles(list) : setSure(true))}>{sure ? 'Wirklich zusammenführen? Das lässt sich nicht trennen.' : `${name} zusammenführen`}</button>
    </div>
  );
}

const cups = (id: string) => {
  const n = awardsOf(id).trophies.length;
  return n ? `${n} ${n === 1 ? 'Trophäe' : 'Trophäen'}` : '';
};

export function Profiles() {
  useDb();
  const [edit, setEdit] = useState<string>();
  const list = activeProfiles();
  return (
    <Page title="Spielerprofile" foot={<button class="primary" onClick={() => setEdit('')}><Plus size={20} />Neuer Spieler</button>}>
      {!list.length && <p class="empty">Noch keine Spieler. Lege für jeden aus der Gang ein Profil an, dann werden Statistiken mitgeschrieben.</p>}
      {doubles().map((d) => <Double key={d[0].id} list={d} />)}
      <ul class="rows">
        {list.map((p) => (
          <li key={p.id}><button onClick={() => go('player-' + p.id)}><Avatar id={p.id} size={48} /><span>{p.name}<small>{[titleOf(p.id), `${db.matches.filter((m) => m.done && m.players.includes(p.id)).length} Matches`, cups(p.id)].filter(Boolean).join(', ')}</small></span></button>
            <button class="icon" aria-label={`Statistik von ${p.name}`} onClick={() => go('stats-' + p.id)}><ChartColumn /></button>
            <button class="icon" aria-label={`${p.name} bearbeiten`} onClick={() => setEdit(p.id)}><Pencil /></button></li>
        ))}
      </ul>
      {edit !== undefined && <ProfileEditor id={edit || undefined} onClose={() => setEdit(undefined)} />}
    </Page>
  );
}
