import { useState } from 'preact/hooks';
import { ChartColumn, ChevronRight, Lock, Pencil, Trophy } from 'lucide-preact';
import { awards, type Awards } from '../engine/awards';
import { FORMAT_NAMES } from '../engine/tournament';
import type { Match } from '../engine/types';
import { db, profile, resultsFor, save, useDb, viewOf } from '../store';
import { Avatar, Page, day, go } from './bits';
import { ProfileEditor } from './Profiles';

// Matches und Turniere werden bei jeder Änderung als neue Liste gesetzt, darum genügt der Vergleich der Listen
let seen: [unknown, unknown] = [undefined, undefined];
let cache: Record<string, Awards> = {};
export function awardsOf(id: string): Awards {
  if (seen[0] !== db.matches || seen[1] !== db.tours) {
    seen = [db.matches, db.tours];
    cache = {};
  }
  return (cache[id] = cache[id] ?? awards(id, db.matches, db.tours, resultsFor, viewOf));
}
/** Der gewählte Titel, solange er noch verdient ist (eine Korrektur kann ihn wieder nehmen). */
export const titleOf = (id: string) => {
  const chosen = profile(id).title;
  return chosen ? awardsOf(id).titles.find((t) => t.id === chosen && t.done)?.name : undefined;
};

/** Titel, die erst durch dieses Match dazugekommen sind. */
export function newTitles(m: Match): { p: string; name: string }[] {
  const before = db.matches.filter((x) => x.id !== m.id);
  return m.players.flatMap((p) => {
    const had = awards(p, before, db.tours, resultsFor, viewOf).titles;
    return awardsOf(p).titles.filter((t, i) => t.done && !had[i].done).map((t) => ({ p, name: t.name }));
  });
}

export function Player({ id }: { id: string }) {
  useDb();
  const [edit, setEdit] = useState(false);
  const p = db.profiles.find((x) => x.id === id);
  if (!p || p.gone) return <Page title="Profil"><p class="empty">Dieses Profil gibt es nicht mehr.</p></Page>;
  const a = awardsOf(id);
  const title = titleOf(id);
  const got = a.titles.filter((t) => t.done);
  const wear = (t?: string) => save('profiles', { ...p, title: t });
  return (
    <Page title="Profil" actions={<button class="icon" aria-label="Profil bearbeiten" onClick={() => setEdit(true)}><Pencil /></button>}>
      <div class="champion"><Avatar id={id} size={72} /><p><b>{p.name}</b>{title ?? 'Noch kein Titel gewählt'}</p></div>
      <button onClick={() => go('stats-' + id)}><ChartColumn size={20} />Statistik</button>
      <section><h2>Trophäen</h2>
        {!a.trophies.length ? <p class="hint">Noch keine. Für jedes gewonnene Turnier kommt hier ein Pokal dazu.</p>
          : <ul class="rows">{a.trophies.map((t) => <li key={t.id}><button onClick={() => go('tour-' + t.id)}><Trophy class="gold" size={32} /><span>{t.name}<small>{day(t.at)}, {FORMAT_NAMES[t.format]}, {t.players.length} Spieler</small></span><ChevronRight /></button></li>)}</ul>}
      </section>
      <section><h2>Titel</h2>
        <p class="hint">{got.length} von {a.titles.length} freigeschaltet. {got.length ? 'Tippe auf einen Titel, um ihn am Profil zu zeigen.' : 'Freigeschaltete Titel kannst du am Profil zeigen.'}</p>
        {got.length > 0 && <div class="pick" role="radiogroup" aria-label="Titel am Profil">
          {got.map((t) => <button key={t.id} role="radio" aria-checked={p.title === t.id} onClick={() => wear(t.id)}><span>{t.name}<small>{t.text}</small></span></button>)}
          <button role="radio" aria-checked={!title} onClick={() => wear()}><span>Keinen Titel zeigen</span></button>
        </div>}
        <ul class="rows locked">{a.titles.filter((t) => !t.done).map((t) => (
          <li key={t.id}><Lock size={20} /><span>{t.name}<small>{t.text}</small></span>{t.goal > 1 && <b>{t.have}/{t.goal}</b>}</li>))}</ul>
      </section>
      {edit && <ProfileEditor id={id} onClose={() => setEdit(false)} />}
    </Page>
  );
}
