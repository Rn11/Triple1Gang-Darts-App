import { useState } from 'preact/hooks';
import { ChartColumn, Pencil, Plus } from 'lucide-preact';
import { activeProfiles, canMerge, db, doubles, isAdmin, mergeProfiles, ownProfile, gamesOf, remove, save, set, setDevice, sortedProfiles, uid, useDb, type Profile, type Settings } from '../store';
import { AdminAccess } from './Group';
import { TitleName, awardsOf, titleOf, wonTitles } from './Player';
import { Avatar, COLORS, Face, ICONS, Page, Seg, Sheet, Toggle, go, stamp } from './bits';

async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const s = Math.min(img.width, img.height);
  c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
  return c.toDataURL('image/jpeg', 0.85);
}

function removeProfile(p: Profile) {
  // In einer Gruppe kann ein anderes Gerät Matches mit diesem Profil haben, die hier noch fehlen
  if (db.group || db.matches.some((m) => m.players.includes(p.id)) || db.tours.some((t) => t.players.includes(p.id)) || db.trainings.some((t) => t.players.includes(p.id))) save('profiles', { ...p, gone: true, wish: undefined });
  else remove('profiles', p.id);
}

/** Neue Profile: In einer Gruppe hat jedes Gerät eins, weitere gibt es nur im Admin-Mode. */
export function NewProfile({ onClose }: { onClose: (saved?: string) => void }) {
  useDb();
  // Einmal erlaubt, bleibt die Eingabe offen, auch wenn der Abgleich zwischendurch etwas ändert
  const [free, setFree] = useState(isAdmin);
  const own = ownProfile();
  const others = activeProfiles();
  if (free || isAdmin() || (!own && !others.length)) return <ProfileEditor onClose={onClose} />;
  return (
    <Sheet title={own ? 'Nur ein Profil pro Gerät' : 'Welches Profil gehört dir?'} onClose={() => onClose()}>
      {own ? <p>Zu diesem Gerät gehört schon das Profil „{own.name}“. Weitere Spieler legt der Admin eurer Gruppe an.</p> : <>
        <p>In eurer Gruppe hat jedes Gerät ein eigenes Profil. Wähle deins aus oder leg ein neues an. Danach kann das nur noch der Admin ändern.</p>
        <div class="pick">{others.map((p) => <button key={p.id} onClick={() => { setDevice({ own: p.id }); onClose(); }}><Avatar id={p.id} /><span>{p.name}</span></button>)}</div>
        <button class="primary" onClick={() => setFree(true)}><Plus size={20} />Keins davon, neues Profil</button>
      </>}
      <h3>Als Admin mehrere Spieler anlegen</h3>
      <AdminAccess />
    </Sheet>
  );
}

const TITLE_GROUPS = [['Nur einer kann sie haben', 'crown'], ['Titel', undefined], ['Mittelschwer', 'medium'], ['Der Gang gewidmet', 'special'], ['Besonders schwer', 'hard']] as const;
export function ProfileEditor({ id, onClose }: { id?: string; onClose: (saved?: string) => void }) {
  const old = db.profiles.find((p) => p.id === id);
  const [p, setP] = useState<Profile>(() => old ?? {
    id: uid(), name: '', icon: Object.keys(ICONS)[db.profiles.length % 10], color: COLORS[(db.profiles.length * 3) % 10],
  });
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  const [typed, setTyped] = useState('');
  const titles = old ? wonTitles(old.id) : [];
  const submit = () => {
    const name = p.name.trim();
    if (!name) return setErr('Bitte einen Namen eingeben.');
    if (activeProfiles().some((x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) return setErr('Diesen Namen gibt es schon.');
    // Im Admin-Mode einer Gruppe entstehen Profile für andere
    if (!old && !ownProfile() && !(db.group && isAdmin())) setDevice({ own: p.id });
    save('profiles', { ...p, name });
    onClose(p.id);
  };
  // Erst nach dem Abtippen des Namens, ein Profil soll nicht aus Versehen verschwinden
  const same = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const del = () => {
    if (!old || same(typed) !== same(old.name)) return;
    if (isAdmin()) removeProfile(old);
    else save('profiles', { ...old, wish: Date.now() });
    onClose();
  };
  if (old && ask) return (
    <Sheet key="delete" title={isAdmin() ? 'Profil löschen?' : 'Löschung beantragen?'} onClose={() => setAsk(false)}>
      <div class="namerow"><Face p={old} size={64} /><p>{old.name} verschwindet {db.group ? <b>auf allen Geräten der Gruppe</b> : 'von diesem Gerät'}, samt Statistik, Titeln und Trophäen. Gespielte Matches bleiben erhalten. {isAdmin() ? 'Das lässt sich in der App nicht rückgängig machen.' : 'Vorher muss der Admin eurer Gruppe zustimmen, bis dahin ändert sich nichts.'}</p></div>
      <label class="stacked">Zum Löschen den Namen „{old.name}“ eintippen<input value={typed} autoComplete="off" autoCapitalize="none" spellcheck={false} onInput={(e) => setTyped(e.currentTarget.value)} /></label>
      <button class="danger" disabled={same(typed) !== same(old.name)} onClick={del}>{isAdmin() ? 'Endgültig löschen' : 'Löschung beantragen'}</button>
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
          <option value="">Kein Titel</option>{TITLE_GROUPS.map(([label, kind]) => { const list = titles.filter((t) => t.kind === kind); return list.length > 0 && (
            <optgroup key={label} label={label}>{list.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>); })}</select></label>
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
        <Toggle label="Zählt zur Statistik" hint="Aus: fehlt in Statistik, Vergleich, Rekorden und Titeln, etwa für Gäste. Lässt sich jederzeit ändern, auch rückwirkend." value={!p.guest} onChange={(on) => setP({ ...p, guest: on ? undefined : true })} />
        <button class="primary" onClick={submit}>Speichern</button>
        {old && (old.wish && !isAdmin() ? <>
          <p class="hint">Die Löschung ist beantragt und wartet auf den Admin.</p>
          <button class="quiet" onClick={() => { save('profiles', { ...old, wish: undefined }); onClose(); }}>Antrag zurückziehen</button>
        </> : <button class="quiet danger" onClick={() => { setTyped(''); setAsk(true); }}>Profil löschen</button>)}
      </div>
    </Sheet>
  );
}

function Double({ list }: { list: Profile[] }) {
  const [sure, setSure] = useState(false);
  const { name } = list[0];
  if (!canMerge(list)) return <p class="hint">„{name}“ gibt es mehrfach. Die Profile haben gegeneinander gespielt, gib einem davon einen anderen Namen.</p>;
  if (!isAdmin()) return <p class="hint">„{name}“ gibt es {list.length}-mal, vermutlich von verschiedenen Geräten. Der Admin kann die Profile zusammenführen.</p>;
  return (
    <div class="actions">
      <p class="hint">„{name}“ gibt es {list.length}-mal, vermutlich von verschiedenen Geräten. Zusammengeführt zählen alle Matches für ein Profil.</p>
      <button onClick={() => (sure ? mergeProfiles(list) : setSure(true))}>{sure ? 'Wirklich zusammenführen? Das lässt sich nicht trennen.' : `${name} zusammenführen`}</button>
    </div>
  );
}

/** Löschantrag, über den der Admin entscheidet */
function Wish({ p }: { p: Profile }) {
  const [sure, setSure] = useState(false);
  return (
    <div class="actions wish">
      <p>„{p.name}“ soll gelöscht werden, beantragt am {stamp(p.wish!)}. Matches bleiben erhalten.</p>
      <button class="danger" onClick={() => (sure ? removeProfile(p) : setSure(true))}>{sure ? 'Wirklich auf allen Geräten löschen?' : 'Löschen bestätigen'}</button>
      <button onClick={() => save('profiles', { ...p, wish: undefined })}>Ablehnen, Profil behalten</button>
    </div>
  );
}

const cups = (id: string) => {
  const n = awardsOf(id).trophies.length;
  return n ? `${n} ${n === 1 ? 'Trophäe' : 'Trophäen'}` : '';
};

/** Zweite Zeile in der Liste: Titel, Matches und Trophäen */
function About({ p }: { p: Profile }) {
  const title = titleOf(p.id);
  return <small>{p.wish && 'Löschung beantragt, '}{p.guest && 'zählt nicht zur Statistik, '}{title && <><TitleName t={title} />, </>}{[`${gamesOf(p.id)} ${gamesOf(p.id) === 1 ? 'Match' : 'Matches'}`, cups(p.id)].filter(Boolean).join(', ')}</small>;
}

const SORTS: [Settings['sort'], string][] = [['created', 'Erstellt'], ['name', 'Name'], ['games', 'Matches']];

export function Profiles() {
  const { settings } = useDb();
  const [edit, setEdit] = useState<string>();
  const list = sortedProfiles();
  return (
    <Page title="Spielerprofile" foot={<button class="primary" onClick={() => setEdit('')}><Plus size={20} />Neuer Spieler</button>}>
      {!list.length && <p class="empty">Noch keine Spieler. Lege für jeden aus der Gang ein Profil an, dann werden Statistiken mitgeschrieben.</p>}
      {db.group && isAdmin() && list.filter((p) => p.wish).map((p) => <Wish key={p.id} p={p} />)}
      {doubles().map((d) => <Double key={d[0].id} list={d} />)}
      {list.length > 1 && <div class="labelled"><span>Sortieren nach</span><Seg label="Sortieren nach" value={settings.sort} options={SORTS} onChange={(sort) => set({ sort })} /></div>}
      <ul class="rows">
        {list.map((p) => (
          <li key={p.id}><button onClick={() => go('player-' + p.id)}><Avatar id={p.id} size={48} /><span>{p.name}<About p={p} /></span></button>
            {!p.guest && <button class="icon" aria-label={`Statistik von ${p.name}`} onClick={() => go('stats-' + p.id)}><ChartColumn /></button>}
            <button class="icon" aria-label={`${p.name} bearbeiten`} onClick={() => setEdit(p.id)}><Pencil /></button></li>
        ))}
      </ul>
      {edit === '' ? <NewProfile onClose={() => setEdit(undefined)} /> : edit && <ProfileEditor id={edit} onClose={() => setEdit(undefined)} />}
    </Page>
  );
}
