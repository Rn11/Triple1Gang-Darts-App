import { useState } from 'preact/hooks';
import { backup, nameOf, readBackup, restore, set, useDb } from '../store';
import { Page, Sheet, Toggle, go } from './bits';
import { LayoutOptions } from './Layout';
import { GroupSection } from './Group';
import { PlacesSection } from './Places';
import { online } from '../sync';
import { ResetSection } from './Reset';
import { SinceSection } from './Since';
import { canVibrate, device, ios, shareFile } from '../native';
import { quality } from '../perf';
import { version } from '../../package.json';

const NO_BACKUP = 'Diese Datei ist keine Sicherung dieser App. Es wurde nichts verändert.';
/** Für den Dateinamen, damit Sicherungen mehrerer Gruppen unterscheidbar sind */
const slug = (t: string) => t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function Options() {
  const { settings: s, matches, group, places } = useDb();
  const [msg, setMsg] = useState('');
  const [file, setFile] = useState<ReturnType<typeof readBackup>>(); // wartet auf die Rückfrage
  const several = places.length > 1;
  const load = async (f?: File) => {
    if (!f) return;
    try {
      const d = readBackup(await f.text());
      if (several) setFile(d);
      else take(d);
    } catch { setMsg(NO_BACKUP); }
  };
  const take = (d: ReturnType<typeof readBackup>) => {
    setFile(undefined);
    try { setMsg(`Sicherung geladen: ${restore(d)} Matches.`); } catch { setMsg(NO_BACKUP); }
  };
  return (
    <Page title="Optionen">
      <LayoutOptions />
      {!window.T1G && <section><h2>Layout-Vorschau</h2>
        <p class="hint">Zeigt die Spielansicht mit deinen Einstellungen auf Handy, Tablet, Laptop und Fernseher.</p>
        <div class="actions"><button onClick={() => go('preview')}>Vorschau öffnen</button></div>
      </section>}
      <section><h2>Effekte</h2>
        <Toggle label="Effekte bei speziellen Würfen, hohen Aufnahmen und Checks" value={s.effects} onChange={(effects) => set({ effects })} />
        <Toggle label="Töne" value={s.sound} onChange={(sound) => set({ sound })} />
        {canVibrate && <Toggle label="Beim Tippen vibrieren" value={s.vibrate} onChange={(vibrate) => set({ vibrate })} />}
        <Toggle label="Würfe und Gewinner ansagen" hint="Liest besondere Aufnahmen, hohe Finishes und Restzahlen wie 222, 187 oder 257 vor und sagt an, wer das Leg oder Match gewinnt, wenn das Gerät Sprachausgabe kann" value={s.voice} onChange={(voice) => set({ voice })} />
      </section>
      <section><h2>DartPG</h2>
        <Toggle label="Special Darts frei wählen" hint="Jede Klasse darf alle Special Darts nehmen" value={s.freeSkills} onChange={(freeSkills) => set({ freeSkills })} />
      </section>
      <PlacesSection />
      {online && <GroupSection />}
      <section><h2>Datensicherung</h2>
        <p class="hint">Profile, Turniere und {matches.length} Matches liegen {group ? 'auf diesem Gerät und in deiner Gruppe' : 'nur auf diesem Gerät'}. Eine Sicherung hebt sie zusätzlich als Datei auf.{several && ` Sie enthält nur die offene Gruppe „${nameOf()}“, die anderen sicherst du nach einem Wechsel.`}</p>
        <div class="actions">
          <button onClick={async () => setMsg(await shareFile(['triple1gang-sicherung', several && slug(nameOf())].filter(Boolean).join('-') + '.json', backup()))}>Sicherung erstellen</button>
          <label class="file">Sicherung laden<input type="file" accept=".json,application/json" onChange={(e) => { void load(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>
        </div>
        {msg && <p role="status">{msg}</p>}
        {file && <Sheet title={`In „${nameOf()}“ laden?`} onClose={() => setFile(undefined)}>
          <p>Die Sicherung{file.from ? <> stammt aus <b>„{file.from}“</b> und</> : ''} enthält {file.profiles.length} Profile und {file.matches.length} Matches. Alles davon kommt in die offene Gruppe <b>„{nameOf()}“</b>{group && ' und damit auf alle ihre Geräte'}.</p>
          <button class="primary" onClick={() => take(file)}>In „{nameOf()}“ laden</button>
          <button class="quiet" onClick={() => setFile(undefined)}>Abbrechen</button>
        </Sheet>}
      </section>
      <SinceSection />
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
