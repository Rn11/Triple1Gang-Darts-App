import { useState } from 'preact/hooks';
import { backup, restore, set, useDb } from '../store';
import { Page, Seg, Sheet, Toggle } from './bits';
import { GroupSection } from './Group';
import { online, resetMatches } from '../sync';
import { Pad } from './Pad';
import { canVibrate, device, ios, shareFile } from '../native';
import { quality } from '../perf';
import { version } from '../../package.json';

function ResetSection() {
  const { matches, group } = useDb();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const count = matches.length === 1 ? 'Ein Match' : `Alle ${matches.length} Matches`;
  const reset = async () => {
    setErr('');
    setBusy(true);
    const e = await resetMatches();
    setBusy(false);
    if (e) return setErr(e);
    setAsk(false);
    setMsg(group ? 'Alle Matches sind gelöscht. Die anderen Geräte übernehmen das, sobald sie mit Internet offen sind.' : 'Alle Matches sind gelöscht.');
  };
  return (
    <section><h2>Statistik zurücksetzen</h2>
      <p class="hint">Löscht alle Matches {group ? 'für die ganze Gruppe, also auf allen Geräten' : 'auf diesem Gerät'}. Profile bleiben erhalten.</p>
      <div class="actions"><button class="danger" disabled={!matches.length} onClick={() => { setErr(''); setMsg(''); setAsk(true); }}>Statistik zurücksetzen</button></div>
      {msg ? <p role="status">{msg}</p> : !matches.length && <p class="hint">Es sind keine Matches gespeichert.</p>}
      {ask && <Sheet title="Statistik zurücksetzen?" must={busy} onClose={() => setAsk(false)}>
        <p>{count} {matches.length === 1 ? 'wird' : 'werden'} {group ? <b>auf allen Geräten der Gruppe</b> : 'auf diesem Gerät'} gelöscht, auch angefangene Spiele. Damit sind auch Rekorde, Trophäen, Titel und Turnierergebnisse weg.</p>
        <p>Profile, Turniere und Termine bleiben. Rückgängig machen geht nur mit einer Sicherung, die du vorher erstellt hast.</p>
        {err && <p class="error" role="alert">{err}</p>}
        <button class="danger" disabled={busy} onClick={() => void reset()}>{busy ? 'Gleicht ab und löscht …' : 'Ja, alle Matches löschen'}</button>
        <button class="quiet" disabled={busy} onClick={() => setAsk(false)}>Abbrechen</button>
      </Sheet>}
    </section>
  );
}

export function Options() {
  const { settings: s, matches, group } = useDb();
  const [msg, setMsg] = useState('');
  const load = async (f?: File) => {
    if (!f) return;
    try { setMsg(`Sicherung geladen: ${restore(await f.text())} Matches.`); } catch { setMsg('Diese Datei ist keine Sicherung dieser App. Es wurde nichts verändert.'); }
  };
  return (
    <Page title="Optionen">
      <section><h2>Eingabefeld</h2>
        <Seg label="Anordnung" value={s.pad} options={[['ring', 'Wie die Scheibe'], ['rows', 'Zahlenreihe'], ['board', 'Scheibe antippen']]} onChange={(pad) => set({ pad })} />
        {s.pad === 'ring' && <Toggle label="0, Spezial und Zurück unter die Zahlen" hint="Macht die Tasten in der Mitte größer" value={s.under} onChange={(under) => set({ under })} />}
        <div class="padview" aria-hidden="true" inert><Pad layout={s.pad} under={s.under} onDart={() => undefined} onSpecial={() => undefined} onUndo={() => undefined} /></div>
        <p class="hint">Mit Tastatur: D oder T, dann die Zahl und Enter. T, 0 und Enter trägt drei Fehlwürfe ein. Rücktaste nimmt zurück.</p>
      </section>
      <section><h2>Effekte</h2>
        <Toggle label="Effekte bei speziellen Würfen, hohen Aufnahmen und Checks" value={s.effects} onChange={(effects) => set({ effects })} />
        <Toggle label="Töne" value={s.sound} onChange={(sound) => set({ sound })} />
        {canVibrate && <Toggle label="Beim Tippen vibrieren" value={s.vibrate} onChange={(vibrate) => set({ vibrate })} />}
        <Toggle label="Würfe und Gewinner ansagen" hint="Liest besondere Aufnahmen, hohe Finishes und Restzahlen wie 222, 187 oder 257 vor und sagt an, wer das Leg oder Match gewinnt, wenn das Gerät Sprachausgabe kann" value={s.voice} onChange={(voice) => set({ voice })} />
      </section>
      <section><h2>DartPG</h2>
        <Toggle label="Special Darts frei wählen" hint="Jede Klasse darf alle Special Darts nehmen" value={s.freeSkills} onChange={(freeSkills) => set({ freeSkills })} />
      </section>
      {online && <GroupSection />}
      <section><h2>Datensicherung</h2>
        <p class="hint">Profile, Turniere und {matches.length} Matches liegen {group ? 'auf diesem Gerät und in deiner Gruppe' : 'nur auf diesem Gerät'}. Eine Sicherung hebt sie zusätzlich als Datei auf.</p>
        <div class="actions">
          <button onClick={async () => setMsg(await shareFile('triple1gang-sicherung.json', backup()))}>Sicherung erstellen</button>
          <label class="file">Sicherung laden<input type="file" accept=".json,application/json" onChange={(e) => { void load(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>
        </div>
        {msg && <p role="status">{msg}</p>}
      </section>
      <ResetSection />
      <section><h2>Über die App</h2>
        <p class="hint">Version {version}. {device()}. {['Die Effekte laufen gerade sparsam, weil sie auf diesem Gerät geruckelt haben.', 'Die Effekte laufen gerade etwas reduziert, weil sie auf diesem Gerät geruckelt haben.', 'Alle Effekte sind aktiv.'][quality.level]} Die App misst die Bildrate und passt das von selbst an.</p>
        {ios ? <p class="hint">Updates kommen von selbst, wenn du die App mit Internet neu startest.</p>
          : <a href="https://github.com/Rn11/Triple1Gang-Darts-App/releases/latest" target="_blank" rel="noreferrer">Neueste Version ansehen</a>}
        <p class="hint">Oktopus, Custard und Karotte stammen aus <a href="https://github.com/discord/twemoji" target="_blank" rel="noreferrer">Twemoji</a>, Lizenz <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
      </section>
    </Page>
  );
}
